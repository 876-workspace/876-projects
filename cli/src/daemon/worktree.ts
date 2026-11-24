import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

import { OwnedWorktrees } from './cleanup.js'
import { nonInteractiveGitEnv } from './git-env.js'

const execFile = promisify(nodeExecFile)
const GIT_TIMEOUT_MS = 60_000
const DEFAULT_INSTALL_TIMEOUT_MS = 600_000

export type DependencyInstallCommand = {
  command: string
  args: string[]
}

export type IsolatedWorktreeOptions = {
  /** Repository checkout or subdirectory inside it. */
  repoCwd: string
  /** Execution id used to derive unique worktree path and branch name. */
  executionId: string
  /** Host home dir; defaults worktrees under `<homeDir>/.876/worktrees`. */
  homeDir: string
  /** Daemon runtime dir holding `owned-worktrees.json`. */
  daemonDir: string
  /** Optional base directory override for created worktrees. */
  worktreesDir?: string
  /** Optional environment passed to git and dependency install commands. */
  env?: Record<string, string | undefined>
  /** Whether to install dependencies when package.json is present without node_modules. Defaults to true. */
  installDeps?: boolean
  /** Timeout for dependency installation in ms. */
  installTimeoutMs?: number
  /** Injectable install runner (for tests). */
  runInstall?: (
    cmd: DependencyInstallCommand,
    cwd: string,
    env: NodeJS.ProcessEnv,
    timeoutMs: number
  ) => Promise<{ ok: boolean; error?: string }>
}

export type IsolatedWorktreeResult = {
  /** Root directory of the created worktree. */
  worktreePath: string
  /** Effective working directory (preserves relative subdirectory when repoCwd is nested). */
  cwd: string
  /** Main repository checkout root. */
  repoRoot: string
  /** Branch created for this worktree. */
  branch: string
  /** True when dependency installation ran and succeeded. */
  installedDeps: boolean
}

function sanitizeSegment(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'worker'
  )
}

async function execGit(
  args: string[],
  cwd: string,
  env?: Record<string, string | undefined>
): Promise<string> {
  const { stdout } = await execFile('git', args, {
    cwd,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 4 * 1024 * 1024,
    env: nonInteractiveGitEnv(env),
  })
  return stdout.trim()
}

async function packageHasDependencies(worktreePath: string): Promise<boolean> {
  try {
    const raw = await readFile(join(worktreePath, 'package.json'), 'utf8')
    const pkg = JSON.parse(raw) as Record<string, unknown>
    for (const field of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      const section = pkg[field]
      if (
        section &&
        typeof section === 'object' &&
        Object.keys(section as Record<string, unknown>).length > 0
      ) {
        return true
      }
    }
    return Boolean(pkg.workspaces) || existsSync(join(worktreePath, 'pnpm-workspace.yaml'))
  } catch {
    return true
  }
}

/**
 * Selects the package manager install command for a fresh worktree based on its
 * lockfile, or returns `null` when no dependency installation is needed.
 */
export async function detectWorktreeInstallCommand(
  worktreePath: string
): Promise<DependencyInstallCommand | null> {
  if (!existsSync(join(worktreePath, 'package.json'))) return null
  if (existsSync(join(worktreePath, 'node_modules'))) return null
  if (existsSync(join(worktreePath, 'pnpm-lock.yaml'))) {
    return {
      command: 'pnpm',
      args: ['install', '--frozen-lockfile', '--prefer-offline'],
    }
  }
  if (existsSync(join(worktreePath, 'package-lock.json'))) {
    return {
      command: 'npm',
      args: ['ci', '--prefer-offline'],
    }
  }
  if (existsSync(join(worktreePath, 'yarn.lock'))) {
    return {
      command: 'yarn',
      args: ['install', '--frozen-lockfile', '--prefer-offline'],
    }
  }
  if (
    existsSync(join(worktreePath, 'bun.lockb')) ||
    existsSync(join(worktreePath, 'bun.lock'))
  ) {
    return {
      command: 'bun',
      args: ['install', '--frozen-lockfile'],
    }
  }
  if (!(await packageHasDependencies(worktreePath))) return null
  return {
    command: 'pnpm',
    args: ['install', '--prefer-offline'],
  }
}

async function defaultRunInstall(
  cmd: DependencyInstallCommand,
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolvePromise) => {
    let child: ReturnType<typeof nodeSpawn>
    let settled = false
    let stderr = ''
    const done = (ok: boolean, error?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({ ok, ...(error ? { error } : {}) })
    }
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL')
      } catch {
        // already exited
      }
      done(false, `${cmd.command} install timed out after ${timeoutMs}ms`)
    }, timeoutMs)
    timer.unref?.()

    try {
      child = nodeSpawn(cmd.command, cmd.args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      child.stderr?.on('data', (chunk) => {
        stderr = (stderr + String(chunk)).slice(-2000)
      })
      child.on('error', (error) => {
        done(false, error.message)
      })
      child.on('exit', (code) => {
        if (code === 0) done(true)
        else
          done(
            false,
            `${cmd.command} ${cmd.args.join(' ')} failed with code ${code}${stderr.trim() ? `: ${stderr.trim()}` : ''}`
          )
      })
    } catch (error) {
      done(false, error instanceof Error ? error.message : String(error))
    }
  })
}

async function rollbackWorktree(
  repoRoot: string,
  worktreePath: string,
  branch: string,
  owned: OwnedWorktrees,
  env?: Record<string, string | undefined>
): Promise<void> {
  await execGit(['worktree', 'remove', '--force', worktreePath], repoRoot, env).catch(
    () => undefined
  )
  await rm(worktreePath, { recursive: true, force: true }).catch(() => undefined)
  await execGit(['worktree', 'prune'], repoRoot, env).catch(() => undefined)
  await execGit(['branch', '-D', branch], repoRoot, env).catch(() => undefined)
  const existing = await owned.load()
  await owned
    .set(existing.filter((entry) => entry.path !== worktreePath))
    .catch(() => undefined)
}

/**
 * Creates an isolated git worktree for a worker, registers it as daemon-owned
 * for later cleanup, and installs workspace dependencies so the worker starts
 * with a ready checkout. Rolls back the worktree if dependency setup fails.
 */
export async function prepareIsolatedWorktree(
  options: IsolatedWorktreeOptions
): Promise<IsolatedWorktreeResult> {
  const requestedCwd = resolve(options.repoCwd)
  let repoRoot: string
  try {
    repoRoot = await execGit(
      ['rev-parse', '--show-toplevel'],
      requestedCwd,
      options.env
    )
  } catch {
    throw new Error(
      `Cannot create an isolated worktree: ${requestedCwd} is not inside a git repository.`
    )
  }
  const head = await execGit(['rev-parse', '--verify', 'HEAD'], repoRoot, options.env).catch(
    () => null
  )
  if (!head) {
    throw new Error(
      `Cannot create an isolated worktree in ${repoRoot}: repository has no HEAD commit.`
    )
  }

  const relSubdir = relative(repoRoot, requestedCwd)
  const repoName = sanitizeSegment(basename(repoRoot))
  const safeExec = sanitizeSegment(options.executionId)
  const worktreesBase =
    options.worktreesDir ?? join(options.homeDir, '.876', 'worktrees')
  await mkdir(worktreesBase, { recursive: true, mode: 0o700 })

  let suffix = ''
  let worktreePath = join(worktreesBase, `${repoName}-${safeExec}`)
  let branch = `eight76/${safeExec}`
  for (let attempt = 1; existsSync(worktreePath); attempt++) {
    suffix = `-${attempt}`
    worktreePath = join(worktreesBase, `${repoName}-${safeExec}${suffix}`)
    branch = `eight76/${safeExec}${suffix}`
  }

  await execGit(
    ['worktree', 'add', '-b', branch, worktreePath, head],
    repoRoot,
    options.env
  )

  const owned = new OwnedWorktrees(join(options.daemonDir, 'owned-worktrees.json'))
  const currentOwned = await owned.load()
  if (!currentOwned.some((entry) => entry.path === worktreePath)) {
    await owned.set([
      ...currentOwned,
      { path: worktreePath, repo: repoRoot, branch },
    ])
  }

  let installedDeps = false
  if (options.installDeps !== false) {
    const installCmd = await detectWorktreeInstallCommand(worktreePath)
    if (installCmd) {
      const installEnv = nonInteractiveGitEnv(options.env)
      const runner = options.runInstall ?? defaultRunInstall
      const outcome = await runner(
        installCmd,
        worktreePath,
        installEnv,
        options.installTimeoutMs ?? DEFAULT_INSTALL_TIMEOUT_MS
      )
      if (!outcome.ok) {
        await rollbackWorktree(repoRoot, worktreePath, branch, owned, options.env)
        throw new Error(
          `Isolated worktree dependency setup failed: ${outcome.error ?? 'unknown error'}`
        )
      }
      installedDeps = true
    }
  }

  const effectiveCwd =
    relSubdir && !relSubdir.startsWith('..')
      ? join(worktreePath, relSubdir)
      : worktreePath
  return {
    worktreePath,
    cwd: effectiveCwd,
    repoRoot,
    branch,
    installedDeps,
  }
}
