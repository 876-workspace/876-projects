import { execFile as nodeExecFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OwnedWorktrees } from './cleanup.js'
import { nonInteractiveGitEnv } from './git-env.js'
import {
  detectWorktreeInstallCommand,
  findCheckoutRoot,
  prepareIsolatedWorktree,
  releaseEmptyBranch,
} from './worktree.js'

const execFile = promisify(nodeExecFile)
const tempDirs: string[] = []

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFile('git', args, {
    cwd,
    env: nonInteractiveGitEnv(),
    timeout: 15_000,
  })
  return stdout.trim()
}

async function createTempRepo(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), '876-worktree-'))
  tempDirs.push(root)
  const repo = join(root, 'sample-repo')
  const homeDir = join(root, 'home')
  const daemonDir = join(homeDir, '.876', 'daemon')
  await mkdir(repo, { recursive: true })
  await mkdir(daemonDir, { recursive: true })

  await git(['init', '-b', 'main'], repo)
  for (const [rel, content] of Object.entries(files)) {
    const full = join(repo, rel)
    await mkdir(join(full, '..'), { recursive: true })
    await writeFile(full, content)
  }
  await git(['add', '-A'], repo)
  await git(
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      'commit',
      '-m',
      'initial',
    ],
    repo
  )
  return { root, repo, homeDir, daemonDir }
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('prepareIsolatedWorktree', () => {
  it('creates an isolated git worktree, installs dependencies, preserves subdir, and registers ownership', async () => {
    const { repo, homeDir, daemonDir } = await createTempRepo({
      'package.json': JSON.stringify({
        name: 'sample-repo',
        private: true,
        dependencies: { leftpad: '^1.0.0' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
      'packages/app/index.ts': 'export const ok = true\n',
    })

    const runInstall = vi.fn(async (cmd, cwd, env) => {
      expect(cmd).toEqual({
        command: 'pnpm',
        args: ['install', '--frozen-lockfile', '--prefer-offline'],
      })
      expect(env.GIT_TERMINAL_PROMPT).toBe('0')
      expect(env.GIT_SSH_COMMAND).toContain('BatchMode=yes')
      await mkdir(join(cwd, 'node_modules'), { recursive: true })
      return { ok: true }
    })

    const result = await prepareIsolatedWorktree({
      repoCwd: join(repo, 'packages/app'),
      executionId: 'agex_wt_1',
      homeDir,
      daemonDir,
      runInstall,
    })

    expect(result.repoRoot).toBe(repo)
    expect(result.branch).toBe('eight76/agex_wt_1')
    expect(result.worktreePath).not.toBe(repo)
    expect(result.cwd).toBe(join(result.worktreePath, 'packages/app'))
    expect(await findCheckoutRoot(join(repo, 'packages/app'))).toBe(repo)
    expect(await findCheckoutRoot(result.cwd)).toBe(result.worktreePath)
    expect(result.installedDeps).toBe(true)
    expect(existsSync(join(result.worktreePath, 'node_modules'))).toBe(true)
    expect(runInstall).toHaveBeenCalledTimes(1)

    const owned = new OwnedWorktrees(join(daemonDir, 'owned-worktrees.json'))
    expect(await owned.load()).toEqual([
      {
        path: result.worktreePath,
        repo,
        branch: 'eight76/agex_wt_1',
        start: await git(['rev-parse', 'HEAD'], repo),
      },
    ])
  })

  it('checks out the selected base and copies only the committed plan folder from the caller branch', async () => {
    const options = await createTempRepo({ 'app.txt': 'base only' })
    await git(['switch', '-c', 'plan/project'], options.repo)
    await mkdir(join(options.repo, 'plans', 'rollout'), { recursive: true })
    const source = join(options.repo, 'plans', 'rollout', 'plan.md')
    await writeFile(source, 'published plan')
    await writeFile(join(options.repo, 'app.txt'), 'caller-only code')
    await git(['add', '-A'], options.repo)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-m', 'plan'], options.repo)
    await writeFile(source, 'private working edit')

    const result = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'attempt1',
      base: 'main',
      branch: 'worker/phase-1',
      planFolder: 'plans/rollout',
    })
    expect(result.branch).toBe('worker/phase-1')
    expect(await git(['rev-parse', 'HEAD'], result.cwd)).toBe(
      await git(['rev-parse', 'main'], options.repo)
    )
    expect(await readFile(join(result.cwd, 'app.txt'), 'utf8')).toBe('base only')
    expect(await readFile(join(result.cwd, 'plans', 'rollout', 'plan.md'), 'utf8')).toBe('published plan')
    expect(await readFile(source, 'utf8')).toBe('private working edit')
    expect(await git(['branch', '--show-current'], options.repo)).toBe('plan/project')
  })

  it("takes the plan folder from the launch base when the caller's checkout is on another branch", async () => {
    const options = await createTempRepo({ 'app.txt': 'shared' })
    await git(['switch', '-c', 'feat/plan-base'], options.repo)
    await mkdir(join(options.repo, 'plans', 'rollout'), { recursive: true })
    await writeFile(join(options.repo, 'plans', 'rollout', 'plan.md'), 'plan on the base')
    await git(['add', '-A'], options.repo)
    await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-m', 'plan'], options.repo)
    // The shared checkout moves to another orchestrator's branch without the plan.
    await git(['switch', 'main'], options.repo)
    await git(['switch', '-c', 'fix/other-orchestrator'], options.repo)

    const result = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'from-base',
      base: 'feat/plan-base',
      branch: 'worker/from-base',
      planFolder: 'plans/rollout',
    })
    expect(await readFile(join(result.cwd, 'plans', 'rollout', 'plan.md'), 'utf8')).toBe('plan on the base')
  })

  it('names the branch it looked at and suggests --base when the plan folder is missing', async () => {
    const options = await createTempRepo({ 'app.txt': 'shared' })
    await git(['switch', '-c', 'fix/other-orchestrator'], options.repo)
    await expect(
      prepareIsolatedWorktree({
        repoCwd: options.repo,
        homeDir: options.homeDir,
        daemonDir: options.daemonDir,
        executionId: 'missing-plan',
        planFolder: 'plans/rollout',
      })
    ).rejects.toThrow(/on fix\/other-orchestrator, the branch this checkout is on\. Pass --worktree with --base/)
    await expect(
      prepareIsolatedWorktree({
        repoCwd: options.repo,
        homeDir: options.homeDir,
        daemonDir: options.daemonDir,
        executionId: 'missing-plan-base',
        base: 'main',
        planFolder: 'plans/rollout',
      })
    ).rejects.toThrow(/or on the launch base main/)
  })

  it.runIf(process.platform === 'linux')('relaunches onto a branch an earlier worker left empty, removing its clean worktree', async () => {
    const options = await createTempRepo({ 'app.txt': 'base' })
    const first = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'first-attempt',
      branch: 'feat/leftover',
      installDeps: false,
    })
    expect(existsSync(first.worktreePath)).toBe(true)
    // The worker ended (usage limit) without changing anything; relaunch.
    const second = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'second-attempt',
      branch: 'feat/leftover',
      installDeps: false,
    })
    expect(second.branch).toBe('feat/leftover')
    expect(existsSync(first.worktreePath)).toBe(false)
    expect(
      (await new OwnedWorktrees(join(options.daemonDir, 'owned-worktrees.json')).load()).map(
        (entry) => entry.path
      )
    ).toEqual([second.worktreePath])
  })

  it('keeps a requested branch that holds work or uncommitted changes', async () => {
    const options = await createTempRepo({ 'app.txt': 'base' })
    const first = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'dirty-attempt',
      branch: 'feat/in-progress',
      installDeps: false,
    })
    await writeFile(join(first.worktreePath, 'app.txt'), 'unsaved work')
    await expect(
      releaseEmptyBranch(options.repo, 'feat/in-progress', await git(['rev-parse', 'HEAD'], options.repo), {
        daemonDir: options.daemonDir,
      })
    ).resolves.toBe(false)
    expect(existsSync(first.worktreePath)).toBe(true)
  })

  it('never deletes a branch 876 did not create, even when it holds no new commits', async () => {
    const options = await createTempRepo({ 'app.txt': 'base' })
    await git(['branch', 'keep/mine'], options.repo)
    const tip = await git(['rev-parse', 'keep/mine'], options.repo)
    await expect(
      prepareIsolatedWorktree({
        repoCwd: options.repo,
        homeDir: options.homeDir,
        daemonDir: options.daemonDir,
        executionId: 'over-my-branch',
        branch: 'keep/mine',
        installDeps: false,
      })
    ).rejects.toThrow(/already exists/)
    expect(await git(['rev-parse', 'keep/mine'], options.repo)).toBe(tip)
  })

  it('keeps a worktree someone else checked the worker branch out in', async () => {
    const options = await createTempRepo({ 'app.txt': 'base' })
    const first = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'moved-attempt',
      branch: 'feat/moved',
      installDeps: false,
    })
    await git(['worktree', 'remove', first.worktreePath], options.repo)
    const manual = join(options.homeDir, 'manual')
    await git(['worktree', 'add', manual, 'feat/moved'], options.repo)
    await expect(
      releaseEmptyBranch(options.repo, 'feat/moved', await git(['rev-parse', 'HEAD'], options.repo), {
        daemonDir: options.daemonDir,
      })
    ).resolves.toBe(false)
    expect(existsSync(manual)).toBe(true)
  })

  it.runIf(process.platform === 'linux')(
    'keeps an empty worktree while a process works in it',
    async () => {
      const options = await createTempRepo({ 'app.txt': 'base' })
      const first = await prepareIsolatedWorktree({
        repoCwd: options.repo,
        homeDir: options.homeDir,
        daemonDir: options.daemonDir,
        executionId: 'live-attempt',
        branch: 'feat/live',
        installDeps: false,
      })
      const worker = spawn('sleep', ['30'], { cwd: first.worktreePath })
      await once(worker, 'spawn')
      try {
        await expect(
          releaseEmptyBranch(options.repo, 'feat/live', await git(['rev-parse', 'HEAD'], options.repo), {
            daemonDir: options.daemonDir,
          })
        ).resolves.toBe(false)
        expect(existsSync(first.worktreePath)).toBe(true)
      } finally {
        worker.kill('SIGKILL')
      }
    }
  )

  it('keeps an empty worktree whose daemon worker has not finished', async () => {
    const options = await createTempRepo({ 'app.txt': 'base' })
    const first = await prepareIsolatedWorktree({
      repoCwd: options.repo,
      homeDir: options.homeDir,
      daemonDir: options.daemonDir,
      executionId: 'queued-attempt',
      branch: 'feat/queued',
      installDeps: false,
    })
    await writeFile(
      join(options.daemonDir, 'state.json'),
      JSON.stringify({
        eventSeq: 1,
        entries: {
          queued: { cwd: first.worktreePath, phase: 'queued', exit: null },
        },
      })
    )
    await expect(
      releaseEmptyBranch(options.repo, 'feat/queued', await git(['rev-parse', 'HEAD'], options.repo), {
        daemonDir: options.daemonDir,
      })
    ).resolves.toBe(false)
    expect(existsSync(first.worktreePath)).toBe(true)
  })

  it('accepts a root import manifest and Markdown files in plan subfolders', async () => {
    const { repo, homeDir, daemonDir } = await createTempRepo({
      'plans/rollout/plan.md': 'plan',
      'plans/rollout/manifest.json': '{}',
      'plans/rollout/research/notes.md': 'research',
      'plans/rollout/reports/report.md': 'report',
      'plans/rollout/decisions/decision.md': 'decision',
      'plans/rollout/briefs/brief.md': 'brief',
    })
    const result = await prepareIsolatedWorktree({
      repoCwd: repo, homeDir, daemonDir, executionId: 'manifest', planFolder: 'plans/rollout',
    })
    expect(await readFile(join(result.cwd, 'plans/rollout/manifest.json'), 'utf8')).toBe('{}')
  })

  it.each(['executable Markdown', 'executable manifest', 'nested manifest', 'symlink'])
    ('rejects a plan containing %s', async (kind) => {
      const { repo, homeDir, daemonDir } = await createTempRepo({
        'plans/rollout/plan.md': 'plan',
      })
      const folder = join(repo, 'plans/rollout')
      if (kind === 'executable Markdown') await chmod(join(folder, 'plan.md'), 0o755)
      if (kind === 'executable manifest') {
        await writeFile(join(folder, 'manifest.json'), '{}')
        await chmod(join(folder, 'manifest.json'), 0o755)
      }
      if (kind === 'nested manifest') {
        await mkdir(join(folder, 'research'))
        await writeFile(join(folder, 'research/manifest.json'), '{}')
      }
      if (kind === 'symlink') await symlink('plan.md', join(folder, 'link.md'))
      await git(['add', '-A'], repo)
      await git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-m', 'invalid plan'], repo)
      await expect(prepareIsolatedWorktree({
        repoCwd: repo, homeDir, daemonDir, executionId: 'invalid', planFolder: 'plans/rollout',
      })).rejects.toThrow(/only regular/)
    })

  it('refuses unresolved refs, preexisting branches, and non-Markdown plan inputs without creating another checkout', async () => {
    const { repo, homeDir, daemonDir } = await createTempRepo({
      'plans/rollout/plan.md': 'plan',
      'plans/rollout/prepare.sh': 'not a plan document',
    })
    const options = { repoCwd: repo, homeDir, daemonDir, executionId: 'attempt2' }
    await expect(prepareIsolatedWorktree({ ...options, base: 'missing' })).rejects.toThrow(/Cannot resolve.*missing/)
    await expect(prepareIsolatedWorktree({ ...options, branch: 'main' })).rejects.toThrow(/already exists/)
    await expect(prepareIsolatedWorktree({ ...options, planFolder: 'plans/../other' })).rejects.toThrow(/under plans/)
    await expect(prepareIsolatedWorktree({ ...options, planFolder: 'plans/rollout' })).rejects.toThrow(/only regular/)
    expect((await git(['worktree', 'list', '--porcelain'], repo)).match(/^worktree /gm)).toHaveLength(1)
    expect(await new OwnedWorktrees(join(daemonDir, 'owned-worktrees.json')).load()).toEqual([])
  })

  it('rolls back worktree, branch, and ownership record when dependency install fails', async () => {
    const { repo, homeDir, daemonDir } = await createTempRepo({
      'package.json': JSON.stringify({
        name: 'fail-repo',
        private: true,
        dependencies: { missing: '^1.0.0' },
      }),
      'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
    })

    await expect(
      prepareIsolatedWorktree({
        repoCwd: repo,
        executionId: 'agex_wt_fail',
        homeDir,
        daemonDir,
        runInstall: async () => ({
          ok: false,
          error: 'ERR_PNPM_LOCKFILE_BROKEN',
        }),
      })
    ).rejects.toThrow(/ERR_PNPM_LOCKFILE_BROKEN/)

    const worktreeList = await git(['worktree', 'list'], repo)
    expect(worktreeList).not.toContain('agex_wt_fail')
    const branches = await git(['branch', '--list', 'eight76/*'], repo)
    expect(branches).toBe('')
    const owned = new OwnedWorktrees(join(daemonDir, 'owned-worktrees.json'))
    expect(await owned.load()).toEqual([])
  })

  it('detects package manager install commands from lockfiles', async () => {
    const dir = await mkdtemp(join(tmpdir(), '876-pm-'))
    tempDirs.push(dir)
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'a', dependencies: { x: '1.0.0' } })
    )
    await writeFile(join(dir, 'package-lock.json'), '{}')
    expect(await detectWorktreeInstallCommand(dir)).toEqual({
      command: 'npm',
      args: ['ci', '--prefer-offline'],
    })
  })
})
