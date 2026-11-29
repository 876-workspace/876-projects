import { execFile as nodeExecFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OwnedWorktrees } from './cleanup.js'
import { nonInteractiveGitEnv } from './git-env.js'
import {
  detectWorktreeInstallCommand,
  prepareIsolatedWorktree,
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
    expect(result.installedDeps).toBe(true)
    expect(existsSync(join(result.worktreePath, 'node_modules'))).toBe(true)
    expect(runInstall).toHaveBeenCalledTimes(1)

    const owned = new OwnedWorktrees(join(daemonDir, 'owned-worktrees.json'))
    expect(await owned.load()).toEqual([
      {
        path: result.worktreePath,
        repo,
        branch: 'eight76/agex_wt_1',
      },
    ])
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
