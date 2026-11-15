import { afterEach, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  computeVerificationFingerprint,
  resolveVerificationToolchain,
} from './fingerprint.js'

const execFileAsync = promisify(execFile)

const createdDirs: string[] = []

async function createTempDir(prefix = 'fp-test-'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  createdDirs.push(dir)
  return dir
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test User',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test User',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  })
  return stdout.trim()
}

async function initCommittedRepo(): Promise<string> {
  const dir = await createTempDir('fp-repo-')
  await git(dir, ['init'])
  await writeFile(join(dir, '.gitignore'), 'ignored-dir/\n*.log\n', 'utf8')
  await writeFile(join(dir, 'tracked.txt'), 'hello world\n', 'utf8')
  await mkdir(join(dir, 'packages/app'), { recursive: true })
  await writeFile(join(dir, 'packages/app/index.ts'), 'export const x = 1\n', 'utf8')
  await writeFile(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8')
  await git(dir, ['add', '.'])
  await git(dir, ['commit', '-m', 'initial commit'])
  return dir
}

const fixedToolchainDeps = {
  resolvePnpmVersion: async () => '10.1.0',
  resolvePackageVersion: async (pkg: 'typescript' | 'vitest') =>
    pkg === 'typescript' ? '5.9.3' : '4.1.11',
}

afterEach(async () => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()!
    await rm(dir, { recursive: true, force: true })
  }
})

describe('computeVerificationFingerprint', () => {
  it('returns deterministic sha256 fingerprint, relCwd, repoRoot, and toolchain for clean repo', async () => {
    const repo = await initCommittedRepo()
    const first = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    const second = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })

    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(first.fingerprint).toBe(second.fingerprint)
    expect(first.relCwd).toBe('.')
    expect(first.repoRoot).toBe(repo)
    expect(first.toolchain).toEqual({
      node: process.version,
      pnpm: '10.1.0',
      tsc: '5.9.3',
      vitest: '4.1.11',
      platform: process.platform,
    })
  })

  it('changes fingerprint on a one-character change to a tracked file and restores when reverted', async () => {
    const repo = await initCommittedRepo()
    const baseline = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })

    await writeFile(join(repo, 'tracked.txt'), 'hello worlD\n', 'utf8')
    const modified = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(modified.fingerprint).not.toBe(baseline.fingerprint)

    await writeFile(join(repo, 'tracked.txt'), 'hello world\n', 'utf8')
    const reverted = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(reverted.fingerprint).toBe(baseline.fingerprint)
  })

  it('changes fingerprint when adding or modifying an untracked non-ignored file', async () => {
    const repo = await initCommittedRepo()
    const baseline = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })

    await writeFile(join(repo, 'new-helper.ts'), 'export const a = 1\n', 'utf8')
    const withUntracked = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(withUntracked.fingerprint).not.toBe(baseline.fingerprint)

    await writeFile(join(repo, 'new-helper.ts'), 'export const a = 2\n', 'utf8')
    const updatedUntracked = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(updatedUntracked.fingerprint).not.toBe(withUntracked.fingerprint)
  })

  it('does not change fingerprint when adding or modifying files under .gitignore paths', async () => {
    const repo = await initCommittedRepo()
    const baseline = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })

    await mkdir(join(repo, 'ignored-dir'), { recursive: true })
    await writeFile(join(repo, 'ignored-dir/cache.bin'), 'initial ignored\n', 'utf8')
    await writeFile(join(repo, 'debug.log'), 'ignored log line 1\n', 'utf8')
    const afterIgnoredAdd = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(afterIgnoredAdd.fingerprint).toBe(baseline.fingerprint)

    await writeFile(join(repo, 'ignored-dir/cache.bin'), 'mutated ignored bytes\n', 'utf8')
    await writeFile(join(repo, 'debug.log'), 'ignored log line 2\n', 'utf8')
    const afterIgnoredEdit = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(afterIgnoredEdit.fingerprint).toBe(baseline.fingerprint)
  })

  it('changes fingerprint when command argv or relative cwd changes without boundary collisions', async () => {
    const repo = await initCommittedRepo()
    const rootCmd = await computeVerificationFingerprint({
      command: ['vitest', 'run', 'a b'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    const splitArgCmd = await computeVerificationFingerprint({
      command: ['vitest', 'run', 'a', 'b'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    const subCwdCmd = await computeVerificationFingerprint({
      command: ['vitest', 'run', 'a b'],
      cwd: join(repo, 'packages/app'),
      ...fixedToolchainDeps,
    })

    expect(splitArgCmd.fingerprint).not.toBe(rootCmd.fingerprint)
    expect(subCwdCmd.fingerprint).not.toBe(rootCmd.fingerprint)
    expect(subCwdCmd.relCwd).toBe('packages/app')
  })

  it('changes fingerprint when toolchain JSON changes', async () => {
    const repo = await initCommittedRepo()
    const base = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
      toolchain: { node: 'v22.0.0', platform: 'linux' },
    })
    const differentVitest = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
      toolchain: { node: 'v22.0.0', platform: 'linux', vitest: '4.1.12' },
    })
    const differentNode = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
      toolchain: { node: 'v22.1.0', platform: 'linux' },
    })

    expect(differentVitest.fingerprint).not.toBe(base.fingerprint)
    expect(differentNode.fingerprint).not.toBe(base.fingerprint)
  })

  it('changes fingerprint when lockfile contents or lockfile type change', async () => {
    const repo = await initCommittedRepo()
    const base = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })

    await writeFile(join(repo, 'pnpm-lock.yaml'), 'lockfileVersion: 9.1\n', 'utf8')
    const mutatedLock = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(mutatedLock.fingerprint).not.toBe(base.fingerprint)
  })

  it('handles untracked symlinks and nested git directories safely', async () => {
    const repo = await initCommittedRepo()
    await symlink('tracked.txt', join(repo, 'tracked-link'))
    const nested = join(repo, 'nested-repo')
    await mkdir(nested, { recursive: true })
    await git(nested, ['init'])
    await writeFile(join(nested, 'inside.txt'), 'nested\n', 'utf8')

    const first = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/)

    await rm(join(repo, 'tracked-link'))
    await symlink('packages/app/index.ts', join(repo, 'tracked-link'))
    const updatedSymlink = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: repo,
      ...fixedToolchainDeps,
    })
    expect(updatedSymlink.fingerprint).not.toBe(first.fingerprint)
  })

  it('handles unborn HEAD repositories and rejects non-git directories', async () => {
    const unbornRepo = await createTempDir('fp-unborn-')
    await git(unbornRepo, ['init'])
    await writeFile(join(unbornRepo, 'draft.ts'), 'export const draft = true\n', 'utf8')

    const result = await computeVerificationFingerprint({
      command: ['pnpm', 'test'],
      cwd: unbornRepo,
      ...fixedToolchainDeps,
    })
    expect(result.fingerprint).toMatch(/^[a-f0-9]{64}$/)

    const nonGit = await createTempDir('fp-non-git-')
    await expect(
      computeVerificationFingerprint({
        command: ['pnpm', 'test'],
        cwd: nonGit,
        ...fixedToolchainDeps,
      })
    ).rejects.toThrow(/git repository/i)
  })

  it('resolves tsc and vitest versions from local node_modules package.json without spawning them', async () => {
    const repo = await createTempDir('fp-toolchain-')
    await mkdir(join(repo, 'node_modules/typescript'), { recursive: true })
    await mkdir(join(repo, 'node_modules/vitest'), { recursive: true })
    await writeFile(join(repo, 'node_modules/typescript/package.json'), JSON.stringify({ version: '5.9.99' }))
    await writeFile(join(repo, 'node_modules/vitest/package.json'), JSON.stringify({ version: '4.0.99' }))

    const resolved = await resolveVerificationToolchain({
      cwd: repo,
      repoRoot: repo,
      resolvePnpmVersion: async () => '10.2.0',
    })
    expect(resolved).toEqual({
      node: process.version,
      pnpm: '10.2.0',
      tsc: '5.9.99',
      vitest: '4.0.99',
      platform: process.platform,
    })

    const missing = await resolveVerificationToolchain({
      cwd: repo,
      repoRoot: repo,
      resolvePnpmVersion: async () => null,
      resolvePackageVersion: async () => null,
    })
    expect(missing).toEqual({
      node: process.version,
      pnpm: null,
      tsc: null,
      vitest: null,
      platform: process.platform,
    })
  })
})
