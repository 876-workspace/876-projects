import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

import {
  classifyKnowledgeFile,
  isSoftwareCatalogTriggerPath,
} from '@876/projects'
import { processStartTime } from '@876/projects/agent-lineage'

import { readProjectManifest } from '../project-manifest.js'
import { nonInteractiveGitEnv } from './git-env.js'
import type { HeavyQueue } from './queue.js'

const exec = promisify(execFile)

export const LOCAL_TOOLS_REFRESH_MS = 5 * 60_000
const FIRST_CHECK_MS = 60_000
const COMMAND_TIMEOUT_MS = 20 * 60_000
const LOCK_WAIT_MS = 30 * 60_000
const LOCK_POLL_MS = 1_000
const LOCK_KEY = 'local-tools-refresh'
const ERROR_CHARS = 500

/** A change to any of these paths changes what the local MCP/CLI build contains. */
export const RELEVANT_PATHS = ['mcp/', 'cli/', 'sdk/', 'scripts/agent-tools/']

export type LocalToolsRefreshRecord = {
  /** The origin/main commit the local build was last made from. */
  builtSha: string | null
  /** When the last attempt finished, epoch ms. */
  at: number | null
  result: 'ok' | 'failed' | null
  error: string | null
  /** The origin/main commit whose refresh failed; not retried until origin moves past it. */
  failedSha: string | null
  /** The origin/main commit whose Git knowledge files were last synced. */
  knowledgeSyncedSha: string | null
  /** The origin/main commit whose software catalog was last discovered and synced. */
  catalogSyncedSha: string | null
  /** When the last agent-tools build (manual or scheduled) finished, epoch ms. */
  buildCompletedAt?: number | null
  /** The installed commit the daemon last tried to restart into; each is tried once. */
  restartAttemptedSha: string | null
}

/** The heavy lock was not granted: another build holds the host. */
export class HostBusyError extends Error {
  constructor() {
    super('host busy: the heavy lock was not granted')
    this.name = 'HostBusyError'
  }
}

export const emptyRefreshRecord = (): LocalToolsRefreshRecord => ({
  builtSha: null,
  at: null,
  result: null,
  error: null,
  failedSha: null,
  knowledgeSyncedSha: null,
  catalogSyncedSha: null,
  restartAttemptedSha: null,
})

export const localToolsRefreshFile = (daemonDir: string) =>
  join(daemonDir, 'local-tools-refresh.json')

export async function readRefreshRecord(
  daemonDir: string
): Promise<LocalToolsRefreshRecord> {
  try {
    const parsed = JSON.parse(
      await readFile(localToolsRefreshFile(daemonDir), 'utf8')
    ) as Partial<LocalToolsRefreshRecord>
    return { ...emptyRefreshRecord(), ...parsed }
  } catch {
    return emptyRefreshRecord()
  }
}

async function writeRefreshRecord(
  daemonDir: string,
  record: LocalToolsRefreshRecord
) {
  const file = localToolsRefreshFile(daemonDir)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  await writeFile(`${file}.tmp`, JSON.stringify(record), { mode: 0o600 })
  await rename(`${file}.tmp`, file)
}

/** Remembers that the daemon is about to restart into `commit`. */
export async function recordRestartAttempt(
  daemonDir: string,
  commit: string
): Promise<void> {
  await writeRefreshRecord(daemonDir, {
    ...(await readRefreshRecord(daemonDir)),
    restartAttemptedSha: commit,
  })
}

export function formatRefreshRecord(record: LocalToolsRefreshRecord): string {
  if (!record.result || record.at === null) return 'not run yet'
  const when = new Date(record.at).toISOString()
  const sha = record.builtSha?.slice(0, 12) ?? 'unknown'
  return record.result === 'ok'
    ? `built ${sha} at ${when}`
    : `failed at ${when} (kept build ${sha}): ${record.error ?? 'unknown error'}`
}

/** Runs one command in the checkout and returns stdout; rejects on a non-zero exit. */
export type CommandRunner = (
  file: string,
  args: string[],
  cwd: string
) => Promise<string>

export const execCommandRunner: CommandRunner = async (file, args, cwd) =>
  (
    await exec(file, args, {
      cwd,
      timeout: COMMAND_TIMEOUT_MS,
      maxBuffer: 8 << 20,
      env: nonInteractiveGitEnv(),
    })
  ).stdout

export type RefreshDeps = {
  /** The daemon's own tools checkout; refreshed in place. */
  repo: string
  /** A shared checkout to create `repo` from as a detached worktree when it is missing. */
  source?: string
  /** A commit or ref to build instead of origin/main. */
  pin?: string
  /** The installed `eight76` launcher, checked for the checkout it runs. */
  launcher?: string
  projectRef?: string
  daemonDir: string
  run: CommandRunner
  /** Runs the refresh under the host's heavy lock. */
  withLock: <T>(work: () => Promise<T>) => Promise<T>
  log: (message: string) => void
  now?: () => number
}

export type RefreshOutcome =
  | 'no-repo'
  | 'up-to-date'
  | 'irrelevant'
  | 'skipped'
  | 'failed-before'
  | 'refreshed'
  | 'failed'

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/\s+/g, ' ')
    .slice(0, ERROR_CHARS)

/** The checkout an installed `eight76` launcher runs, or null when unreadable. */
export async function launcherRepo(launcher: string): Promise<string | null> {
  const text = await readFile(launcher, 'utf8').catch(() => null)
  const recorded = text && /^recorded='([^'\n]*)'$/m.exec(text)?.[1]
  return recorded && !recorded.startsWith('@') ? recorded : null
}

/**
 * One check: fetch origin/main and, when the target (origin/main, or the
 * pinned commit) moved past the last build with a change to the tool sources,
 * move the daemon's own tools checkout to it and rebuild. The shared working
 * checkout is only ever the source a missing tools worktree is created from.
 * A dirty tools checkout, or one switched to a named branch other than main,
 * is left alone.
 */
export function createLocalToolsRefresher(deps: RefreshDeps) {
  const now = deps.now ?? Date.now
  /** The last notice per subject, so an unchanged reason is logged once. */
  const lastNotice = new Map<string, string>()
  const notice = (subject: string, text: string) => {
    if (lastNotice.get(subject) === text) return
    lastNotice.set(subject, text)
    deps.log(`local tools refresh: ${text}`)
  }
  const git = (...args: string[]) =>
    deps.run('git', args, deps.repo).then((out) => out.trim())

  /** Creates the tools checkout as a detached worktree of the shared checkout. */
  const createCheckout = async (): Promise<boolean> => {
    if (!deps.source || !existsSync(deps.source)) return false
    try {
      await deps.run('git', ['fetch', 'origin', 'main'], deps.source)
      await deps.run(
        'git',
        ['worktree', 'add', '--detach', deps.repo, 'origin/main'],
        deps.source
      )
      deps.log(`local tools refresh: created ${deps.repo} from ${deps.source}`)
      return true
    } catch (error) {
      notice('checkout', `could not create ${deps.repo}: ${message(error)}`)
      return false
    }
  }

  return async function check(): Promise<RefreshOutcome> {
    if (!existsSync(deps.repo) && !(await createCheckout())) return 'no-repo'
    let record = await readRefreshRecord(deps.daemonDir)
    if (deps.launcher) {
      const installed = await launcherRepo(deps.launcher)
      if (installed && installed !== deps.repo)
        notice(
          'launcher',
          `${deps.launcher} runs the build in ${installed}, not ${deps.repo}; run ${join(deps.repo, 'scripts', 'agent-tools', 'install.sh')} to use the build this refresh keeps current`
        )
    }
    try {
      await git('fetch', 'origin', 'main')
    } catch (error) {
      notice('fetch', `fetch failed: ${message(error)}`)
      return 'skipped'
    }
    const head = await git('rev-parse', 'origin/main').catch(() => null)
    if (!head) return 'skipped'
    const target = deps.pin
      ? await git('rev-parse', '--verify', `${deps.pin}^{commit}`).catch(
          () => null
        )
      : head
    if (!target) {
      notice('pin', `pinned ref ${deps.pin} does not resolve; nothing built`)
      return 'skipped'
    }
    const built =
      record.builtSha ?? (await git('rev-parse', 'HEAD').catch(() => null))
    if (!built) return 'up-to-date'

    const diffFromBuilt =
      built === target
        ? []
        : await git('diff', '--name-only', `${built}..${target}`)
            .then((out) => out.split('\n').filter(Boolean))
            .catch(() => null) // an unknown base counts as relevant

    const knowledgeBase = record.knowledgeSyncedSha ?? built
    if (knowledgeBase && knowledgeBase !== head) {
      const knowledgeChanged =
        knowledgeBase === built && target === head
          ? diffFromBuilt
          : await git('diff', '--name-only', `${knowledgeBase}..${head}`)
              .then((out) => out.split('\n').filter(Boolean))
              .catch(() => null)
      const hasKnowledgeChange =
        knowledgeChanged === null ||
        knowledgeChanged.some((file) => classifyKnowledgeFile(file) !== null)
      if (hasKnowledgeChange) {
        try {
          await deps.run(
            'eight76',
            ['knowledge', 'sync', '--repo', deps.repo, '--branch', 'origin/main'],
            deps.repo
          )
          record = { ...record, knowledgeSyncedSha: head }
          await writeRefreshRecord(deps.daemonDir, record)
          deps.log(`local tools refresh: synced knowledge at ${head.slice(0, 12)}`)
        } catch (error) {
          deps.log(
            `local tools refresh: knowledge sync failed for ${head.slice(0, 12)}: ${message(error)}`
          )
        }
      }
    }

    const catalogBase = record.catalogSyncedSha ?? built
    if (catalogBase && catalogBase !== head) {
      const catalogChanged =
        catalogBase === built && target === head
          ? diffFromBuilt
          : await git('diff', '--name-only', `${catalogBase}..${head}`)
              .then((out) => out.split('\n').filter(Boolean))
              .catch(() => null)
      const hasCatalogChange =
        catalogChanged === null ||
        catalogChanged.some((file) => isSoftwareCatalogTriggerPath(file))
      if (hasCatalogChange) {
        const configuredProject = deps.projectRef?.trim() || undefined
        const manifest = configuredProject ? null : readProjectManifest(deps.repo)
        const projectRef =
          configuredProject ??
          (manifest?.status === 'ok' ? manifest.manifest.project : undefined)
        if (!projectRef || projectRef.startsWith('-')) {
          notice(
            'catalog',
            'software catalog sync needs EIGHT76_LOCAL_TOOLS_PROJECT or a valid .876/project.json'
          )
        } else {
          try {
            await deps.run(
              'eight76',
              ['software', 'sync', '--repo', deps.repo, '--branch', 'origin/main', '--project', projectRef],
              deps.repo
            )
            record = { ...record, catalogSyncedSha: head }
            await writeRefreshRecord(deps.daemonDir, record)
            deps.log(
              `local tools refresh: synced software catalog at ${head.slice(0, 12)}`
            )
          } catch (error) {
            deps.log(
              `local tools refresh: software catalog sync failed for ${head.slice(0, 12)}: ${message(error)}`
            )
          }
        }
      }
    }

    const label = target.slice(0, 12)
    if (built === target) return 'up-to-date'
    if (record.failedSha === target) return 'failed-before'

    const changed = diffFromBuilt
    if (
      changed &&
      !changed.some((file) =>
        RELEVANT_PATHS.some((path) => file.startsWith(path))
      )
    ) {
      notice(
        'tools',
        `${deps.pin ? `pin ${deps.pin}` : 'origin/main'} ${label} changes nothing in the tool sources`
      )
      return 'irrelevant'
    }

    // The tools checkout is detached (the daemon's own) or on main; a named
    // branch means someone works in it, so it is left alone.
    const branch = await git('rev-parse', '--abbrev-ref', 'HEAD').catch(
      () => ''
    )
    if (branch !== 'main' && branch !== 'HEAD') {
      notice(
        'tools',
        `skipped ${label}: ${deps.repo} is on ${branch || 'an unknown branch'}, not main or a detached checkout`
      )
      return 'skipped'
    }
    const dirty = await git(
      'status',
      '--porcelain',
      '--untracked-files=no'
    ).catch(() => 'unknown')
    if (dirty) {
      notice('tools', `skipped ${label}: working tree has uncommitted changes`)
      return 'skipped'
    }

    try {
      await deps.withLock(async () => {
        if (branch === 'main' && !deps.pin)
          await deps.run('git', ['merge', '--ff-only', target], deps.repo)
        else
          await deps.run('git', ['checkout', '--detach', target], deps.repo)
        await deps.run('pnpm', ['install', '--frozen-lockfile'], deps.repo)
        await deps.run('pnpm', ['agent-tools:build'], deps.repo)
        await deps.run('eight76', ['mcp', 'sync'], deps.repo)
      })
      const next: LocalToolsRefreshRecord = {
        builtSha: await git('rev-parse', 'HEAD').catch(() => target),
        at: now(),
        result: 'ok',
        error: null,
        failedSha: null,
        knowledgeSyncedSha: record.knowledgeSyncedSha,
        catalogSyncedSha: record.catalogSyncedSha,
        restartAttemptedSha: record.restartAttemptedSha,
      }
      await writeRefreshRecord(deps.daemonDir, next)
      lastNotice.delete('tools')
      deps.log(`local tools refresh: built ${label}`)
      return 'refreshed'
    } catch (error) {
      if (error instanceof HostBusyError) {
        // An agent-tools build holds the lock: not a failure, retried next tick.
        notice('tools', `skipped ${label}: build in progress`)
        return 'skipped'
      }
      // A build may have recorded itself while this refresh waited.
      record = {
        ...(await readRefreshRecord(deps.daemonDir)),
        knowledgeSyncedSha: record.knowledgeSyncedSha,
        catalogSyncedSha: record.catalogSyncedSha,
      }
      await writeRefreshRecord(deps.daemonDir, {
        ...record,
        builtSha: built,
        at: now(),
        result: 'failed',
        error: message(error),
        failedSha: target,
      })
      deps.log(`local tools refresh failed for ${label}: ${message(error)}`)
      return 'failed'
    }
  }
}

/** Holds the host's heavy lock (a build slot) while `work` runs. */
export function heavyQueueLock(queue: HeavyQueue) {
  return async <T>(work: () => Promise<T>): Promise<T> => {
    const startTime = await processStartTime(process.pid).catch(() => null)
    let status = await queue.enqueue({
      jobClass: 'build',
      key: LOCK_KEY,
      ownerPid: process.pid,
      ownerStartTime: startTime ?? '',
      provenance: 'queued',
      command: 'refresh local 876 tools',
    })
    const id = status.id
    try {
      const deadline = Date.now() + LOCK_WAIT_MS
      while (status.state === 'queued' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS))
        status = await queue.status(id)
      }
      if (status.state !== 'admitted')
        throw new HostBusyError()
      return await work()
    } finally {
      await queue.finish(id).catch(() => undefined)
    }
  }
}

/**
 * Starts the periodic check; returns a stop function. `afterCheck` runs at the
 * end of every tick, whatever the check returned, so it also sees a build made
 * by hand. It never runs once the daemon is stopping.
 */
export function startLocalToolsRefresh(
  check: () => Promise<RefreshOutcome>,
  log: (message: string) => void,
  afterCheck?: () => Promise<unknown>
) {
  let running = false
  let stopped = false
  const tick = () => {
    if (running) return
    running = true
    check()
      .catch((error) => log(`local tools refresh error: ${message(error)}`))
      .then(() => (stopped ? undefined : afterCheck?.()))
      .catch((error) => log(`daemon restart error: ${message(error)}`))
      .finally(() => {
        running = false
      })
  }
  const first = setTimeout(tick, FIRST_CHECK_MS)
  const timer = setInterval(tick, LOCAL_TOOLS_REFRESH_MS)
  first.unref?.()
  timer.unref?.()
  return () => {
    stopped = true
    clearTimeout(first)
    clearInterval(timer)
  }
}

