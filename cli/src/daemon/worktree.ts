import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

import { liveCwds, OwnedWorktrees } from './cleanup.js'
import {
  installsInOwnGroup,
  killInstallOnAbort,
} from './launch/packages.js'
import { nonInteractiveGitEnv } from './git-env.js'
import { readProcfs } from './observer.js'

const execFile = promisify(nodeExecFile)
const GIT_TIMEOUT_MS = 60_000
const DEFAULT_INSTALL_TIMEOUT_MS = 600_000

export type DependencyInstallCommand = {
  command: string
  args: string[]
}

export type IsolatedWorktreeOptions = {
  /** Optional explicit branch for this attempt. An existing one is replaced only when it holds no work. */
  branch?: string
  /** Optional local starting ref or commit, resolved before creating the worktree. */
  base?: string
  /** Explicit root-relative folder of committed Markdown from the caller's HEAD. */
  planFolder?: string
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
  /** Stops an installation when the launch is canceled. */
  signal?: AbortSignal
  /** Injectable install runner (for tests). */
  runInstall?: (
    cmd: DependencyInstallCommand,
    cwd: string,
    env: NodeJS.ProcessEnv,
    timeoutMs: number,
    signal?: AbortSignal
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

/** Linked worktrees have different roots even though they share a Git directory. */
export async function findCheckoutRoot(
  cwd: string,
  env?: Record<string, string | undefined>
): Promise<string | null> {
  return execGit(['rev-parse', '--show-toplevel'], resolve(cwd), env).catch(() => null)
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
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolvePromise) => {
    if (signal?.aborted)
      return resolvePromise({ ok: false, error: 'the launch was canceled' })
    let child: ReturnType<typeof nodeSpawn>
    let settled = false
    let stderr = ''
    let unlisten = () => {}
    const done = (ok: boolean, error?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      unlisten()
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
      const ownGroup = installsInOwnGroup(signal)
      child = nodeSpawn(cmd.command, cmd.args, {
        cwd,
        env,
        stdio: ['ignore', 'ignore', 'pipe'],
        ...(ownGroup ? { detached: true } : {}),
      })
      unlisten = killInstallOnAbort(child, signal, ownGroup, () =>
        done(false, 'the launch was canceled')
      )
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

const GIT_REF_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,179}$/
const PLAN_FOLDER = /^plans\/[A-Za-z0-9][A-Za-z0-9_-]{0,173}$/

/** Committed plan folder entries at `ref`; empty when the ref lacks the folder. */
async function planFolderEntries(
  repoRoot: string,
  ref: string,
  folder: string,
  env?: Record<string, string | undefined>
): Promise<string[]> {
  const listing = await execGit(['ls-tree', '-r', '-z', ref, '--', folder + '/'], repoRoot, env)
  return listing.split('\0').filter(Boolean)
}

/**
 * Where the worker's plan folder comes from: the caller's committed HEAD when
 * it has the folder, else the launch base (a shared checkout is often on
 * another orchestrator's branch while the plan lives on the base).
 */
export async function resolvePlanSource(
  repoRoot: string,
  head: string,
  start: string,
  base: string | undefined,
  folder: string,
  env?: Record<string, string | undefined>
): Promise<string> {
  if (!PLAN_FOLDER.test(folder)) throw new Error('Expected a folder under plans/<name>.')
  for (const ref of base === undefined ? [head] : [head, start]) {
    const entries = await planFolderEntries(repoRoot, ref, folder, env)
    if (entries.length === 0) continue
    verifyPlanEntries(folder, entries)
    return ref
  }
  const branch = await execGit(['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot, env).catch(
    () => 'HEAD'
  )
  throw new Error(
    base === undefined
      ? `Plan folder ${folder} has no committed files on ${branch}, the branch this checkout is on. Pass --worktree with --base <branch that has the plan>.`
      : `Plan folder ${folder} has no committed files on ${branch} (this checkout) or on the launch base ${base}.`
  )
}

function verifyPlanEntries(folder: string, entries: string[]): void {
  for (const entry of entries) {
    const [metadata, path] = entry.split('\t', 2)
    if (
      !metadata?.startsWith('100644 blob ') ||
      !path?.startsWith(folder + '/') ||
      (!/\.md$/i.test(path) && path !== folder + '/manifest.json')
    ) {
      throw new Error(`Plan folder ${folder} must contain only regular, non-executable Markdown files and a root manifest.json.`)
    }
  }
}

/**
 * Frees a requested branch that an earlier worker left without any work: no
 * commits beyond the new launch's start, and, if it is checked out, only in a
 * clean worktree this daemon created that no process works in. Anything else keeps the branch, and git
 * then refuses the launch as before.
 */
export async function releaseEmptyBranch(
  repoRoot: string,
  branch: string,
  start: string,
  options: Pick<IsolatedWorktreeOptions, 'daemonDir' | 'env'>
): Promise<boolean> {
  const tip = await execGit(
    ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`],
    repoRoot,
    options.env
  ).catch(() => null)
  if (!tip) return false
  const ahead = await execGit(['rev-list', '--count', `${start}..${tip}`], repoRoot, options.env).catch(
    () => null
  )
  if (ahead !== '0') return false
  const owned = new OwnedWorktrees(join(options.daemonDir, 'owned-worktrees.json'))
  const ownedEntries = await owned.load()
  const listing = await execGit(['worktree', 'list', '--porcelain'], repoRoot, options.env)
  const holders = listing
    .split('\n\n')
    .filter((block) => block.split('\n').includes(`branch refs/heads/${branch}`))
    .map((block) => block.split('\n')[0]!.replace(/^worktree /, ''))
  // A running worker has a clean worktree until it writes, so it must be asked for.
  const live = holders.length
    ? await liveCwds(await readProcfs().catch(() => new Map()))
    : []
  for (const holder of holders) {
    if (!ownedEntries.some((entry) => entry.path === holder)) return false
    if (live.some((cwd) => cwd === holder || cwd.startsWith(`${holder}/`)))
      return false
    const status = await execGit(['status', '--porcelain'], holder, options.env).catch(() => null)
    if (status !== '') return false
  }
  for (const holder of holders) {
    await execGit(['worktree', 'remove', '--', holder], repoRoot, options.env)
    await owned.set((await owned.load()).filter((entry) => entry.path !== holder))
  }
  await execGit(['branch', '-D', branch], repoRoot, options.env)
  return true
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
  const repoRoot = await findCheckoutRoot(requestedCwd, options.env)
  if (!repoRoot) {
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

  const { branch: requestedBranch, base, planFolder } = options
  if (requestedBranch !== undefined && !GIT_REF_TOKEN.test(requestedBranch))
    throw new Error('Expected a valid worktree branch name.')
  if (requestedBranch !== undefined) {
    await execGit(['check-ref-format', '--branch', requestedBranch], repoRoot, options.env)
  }
  if (base !== undefined && !GIT_REF_TOKEN.test(base))
    throw new Error('Expected a local Git base ref or commit.')
  const start = base === undefined ? head : await execGit(
    ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`],
    repoRoot,
    options.env
  ).catch(() => {
    throw new Error(`Cannot resolve isolated worktree base ${base} on this machine. Fetch or create the ref first.`)
  })
  const planSource =
    planFolder === undefined
      ? null
      : await resolvePlanSource(repoRoot, head, start, base, planFolder, options.env)

  const relSubdir = relative(repoRoot, requestedCwd)
  const repoName = sanitizeSegment(basename(repoRoot))
  const safeExec = sanitizeSegment(options.executionId)
  const worktreesBase =
    options.worktreesDir ?? join(options.homeDir, '.876', 'worktrees')
  await mkdir(worktreesBase, { recursive: true, mode: 0o700 })

  let suffix = ''
  let worktreePath = join(worktreesBase, `${repoName}-${safeExec}`)
  let branch = requestedBranch ?? `eight76/${safeExec}`
  for (let attempt = 1; existsSync(worktreePath); attempt++) {
    suffix = `-${attempt}`
    worktreePath = join(worktreesBase, `${repoName}-${safeExec}${suffix}`)
    branch = requestedBranch ?? `eight76/${safeExec}${suffix}`
  }

  if (requestedBranch !== undefined)
    await releaseEmptyBranch(repoRoot, requestedBranch, start, options)
  await execGit(
    ['worktree', 'add', '-b', branch, '--', worktreePath, start],
    repoRoot,
    options.env
  )

  const owned = new OwnedWorktrees(join(options.daemonDir, 'owned-worktrees.json'))
  let installedDeps = false
  try {
    const currentOwned = await owned.load()
    if (!currentOwned.some((entry) => entry.path === worktreePath)) {
      await owned.set([
        ...currentOwned,
        { path: worktreePath, repo: repoRoot, branch, start },
      ])
    }
    // Take the plan from the invoking checkout's committed HEAD, not its local edits,
    // unless it came from the base the worktree already starts at. The index and
    // branch base stay untouched so the plan delta is visible to the worker.
    if (planFolder !== undefined && planSource !== null && planSource !== start) {
      await execGit(
        ['restore', '--source=' + planSource, '--worktree', '--', planFolder + '/'],
        worktreePath,
        options.env
      )
    }
    if (options.installDeps !== false) {
      const installCmd = await detectWorktreeInstallCommand(worktreePath)
      if (installCmd) {
        const runner = options.runInstall ?? defaultRunInstall
        const outcome = await runner(
          installCmd,
          worktreePath,
          nonInteractiveGitEnv(options.env),
          options.installTimeoutMs ?? DEFAULT_INSTALL_TIMEOUT_MS,
          options.signal
        )
        if (!outcome.ok)
          throw new Error(`Isolated worktree dependency setup failed: ${outcome.error ?? 'unknown error'}`)
        installedDeps = true
      }
    }
    // A canceled launch takes its checkout with it.
    options.signal?.throwIfAborted()
  } catch (error) {
    await rollbackWorktree(repoRoot, worktreePath, branch, owned, options.env)
    throw error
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
