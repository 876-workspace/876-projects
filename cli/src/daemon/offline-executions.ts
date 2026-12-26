import { resolveAgentType } from '@876/projects/agent-types'
import { randomUUID } from 'node:crypto'
import {
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { constants } from 'node:os'

import {
  isProjectsApiUnavailable,
  type AgentSession,
  type CreateDelegationInput,
} from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import {
  parseParentSession,
  readPidEntry,
  resolveAncestorEntry,
} from '@876/projects/agent-lineage'
import {
  PROJECTS_API_DELEGATION_TIMEOUT_MS,
  projectsApiLongTimeoutMs,
} from '@876/projects/request-timeout'
import { withSessionStateLock } from '@876/projects/agent-session-state'

import { launchModel } from '../model-token.js'
import { resolveDelegationApi, type DelegationApi } from './delegations.js'
import { isProcessAlive } from './watcher.js'
import { OFFLINE_EXECUTION_ENV } from './child-env.js'
import { runExitPath } from './processes.js'

type ParentHint = {
  executionId?: string
  nativeRef?: string
  pid?: number
  startTime?: string
  offlineId?: string
}

export type OfflineExecution = {
  id: string
  organizationId: string
  request: Omit<CreateDelegationInput, 'parentExecutionId'>
  parent: ParentHint
  harness: string
  model: string
  effort: string | null
  account?: string
  cwd: string
  startedAt: number
  pid: number
  pidStartTime: string | null
  exit?: { code: number | null; signal: string | null; exitedAt?: number }
  executionId?: string
  resolvedParentId?: string
  /** When the daemon last warned that it is still pending (ms). */
  warnedAt?: number
  /** Closed in the local store after a week unsynced (ms); its files stay. */
  lostAt?: number
}

/** A pending offline execution is warned about once, then once a day. */
export const OFFLINE_WARN_INTERVAL_MS = 24 * 60 * 60_000
/** After a week unsynced, it is closed as lost. */
export const OFFLINE_LOST_AFTER_MS = 7 * 24 * 60 * 60_000

export async function readExitFile(
  path: string
): Promise<OfflineExecution['exit'] | null> {
  const file = await open(path, 'r').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (!file) return null
  let content: string
  let exitedAt: number
  try {
    content = (await file.readFile('utf8')).trim()
    exitedAt = Math.floor((await file.stat()).mtimeMs / 1000)
  } finally {
    await file.close()
  }
  if (!/^\d+$/.test(content)) return null
  const code = Number(content)
  if (!Number.isSafeInteger(code) || code > 255) return null
  if (code > 128) {
    const signal = Object.entries(constants.signals).find(
      ([, value]) => value === code - 128
    )?.[0]
    return signal ? { code: null, signal, exitedAt } : null
  }
  return { code, signal: null, exitedAt }
}

const stateDir = (homeDir: string, env: NodeJS.ProcessEnv) =>
  join(daemonPaths(homeDir, env).dir, 'offline-executions')
const isOfflineId = (id: string) => /^offline-[\da-f-]{36}$/.test(id)
export const newOfflineExecutionId = () => `offline-${randomUUID()}`
export const projectsRequestDeadline = () => ({
  signal: AbortSignal.timeout(5000),
})
/**
 * For creating a delegation, which takes longer than a read. Giving up early
 * would treat a slow API as an outage while the server still records the launch.
 */
export const projectsLaunchDeadline = () => ({
  signal: AbortSignal.timeout(
    projectsApiLongTimeoutMs(PROJECTS_API_DELEGATION_TIMEOUT_MS)
  ),
})

export async function offlineParentHint(
  homeDir: string,
  executionId: string | null
): Promise<ParentHint> {
  if (executionId) return { executionId }
  const offlineId = process.env[OFFLINE_EXECUTION_ENV]
  if (offlineId && isOfflineId(offlineId)) return { offlineId }
  const ancestor = await resolveAncestorEntry(homeDir)
  if (ancestor) {
    return {
      ...(ancestor.executionId ? { executionId: ancestor.executionId } : {}),
      nativeRef: ancestor.nativeRef,
      pid: ancestor.pid,
      startTime: ancestor.startTime,
    }
  }
  const ref = parseParentSession(process.env.PROJECTS_PARENT_SESSION)
  if (ref && 'executionId' in ref) return ref
  if (ref && 'nativeRef' in ref)
    return { nativeRef: process.env.PROJECTS_PARENT_SESSION }
  return {}
}

export async function readOfflineExecution(
  homeDir: string,
  id: string,
  env = process.env
): Promise<OfflineExecution | null> {
  if (!isOfflineId(id)) return null
  try {
    return JSON.parse(
      await readFile(join(stateDir(homeDir, env), `${id}.json`), 'utf8')
    ) as OfflineExecution
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return null
  }
}

/** Resolve an offline label after its replay has registered a Projects execution. */
export async function resolveOfflineExecutionId(
  homeDir: string,
  id: string,
  env = process.env
): Promise<string | null> {
  if (!isOfflineId(id)) return null
  const record = await readOfflineExecution(homeDir, id, env)
  if (record?.executionId) return record.executionId
  return readFile(join(stateDir(homeDir, env), `${id}.synced`), 'utf8')
    .then((value) => value.trim() || null)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
}

export async function saveOfflineExecution(
  homeDir: string,
  record: OfflineExecution,
  env = process.env
): Promise<void> {
  const dir = stateDir(homeDir, env)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `${record.id}.json`)
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(record), { mode: 0o600 })
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true })
  }
}

export async function recordOfflineExit(
  homeDir: string,
  id: string,
  exit: NonNullable<OfflineExecution['exit']>
): Promise<void> {
  await withSessionStateLock(homeDir, id, async () => {
    const record = await readOfflineExecution(homeDir, id)
    if (record)
      await saveOfflineExecution(homeDir, {
        ...record,
        exit: {
          ...exit,
          exitedAt: exit.exitedAt ?? Math.floor(Date.now() / 1000),
        },
      })
  })
}

/** A missing local parent is only an outage if a real API request confirms it. */
export async function probeDelegationOutage(api: DelegationApi) {
  const result = await api.projects.projects?.list(api.organizationId, {
    limit: 1,
    ...projectsRequestDeadline(),
  })
  return result?.error && isProjectsApiUnavailable(result.error)
    ? result.error
    : null
}

function findNativeSession(
  sessions: AgentSession[],
  nativeRef: string
): string | undefined {
  for (const session of sessions) {
    if (session.nativeRef === nativeRef) return session.id
    const found = findNativeSession(session.children ?? [], nativeRef)
    if (found) return found
  }
}

async function syncExecution(
  homeDir: string,
  env: NodeJS.ProcessEnv,
  api: DelegationApi,
  record: OfflineExecution
) {
  const org = api.organizationId
  const { projects } = api
  const { delivery } = projects
  let parentId = record.resolvedParentId ?? record.parent.executionId
  if (
    !parentId &&
    record.parent.offlineId &&
    isOfflineId(record.parent.offlineId)
  ) {
    const parent = await readOfflineExecution(
      homeDir,
      record.parent.offlineId,
      env
    )
    parentId =
      parent?.executionId ??
      (await readFile(
        join(stateDir(homeDir, env), `${record.parent.offlineId}.synced`),
        'utf8'
      ).catch(() => undefined))
  }
  if (!parentId && record.parent.pid) {
    const entry = await readPidEntry(homeDir, record.parent.pid)
    if (entry?.startTime === record.parent.startTime)
      parentId = entry?.executionId ?? undefined
  }
  if (!parentId && record.parent.nativeRef) {
    const result = await projects.agentSessions.list(org, {
      state: 'all',
      limit: 200,
      ...projectsRequestDeadline(),
    })
    if (result.error) return result.error
    parentId = findNativeSession(result.data.sessions, record.parent.nativeRef)
  }
  if (!parentId && (record.parent.nativeRef || record.parent.offlineId))
    return {
      code: 'offline/parent-unresolved',
      message: 'The calling session has not registered an execution yet.',
    }

  let executionId = record.executionId
  if (!executionId && parentId) {
    const result = await delivery.delegations.create(
      org,
      {
        ...record.request,
        parentExecutionId: parentId,
        clientRequestId: record.id,
      },
      projectsLaunchDeadline()
    )
    if (result.error) return result.error
    executionId = result.data.executionId
  }
  if (!executionId) {
    const { briefId, runId, role, title, task, allowOpenDecisions } =
      record.request
    let targetRun = runId
    if (briefId) {
      const brief = await delivery.briefs.retrieve(
        org,
        briefId,
        projectsRequestDeadline()
      )
      if (brief.error) return brief.error
      targetRun = brief.data.runId ?? undefined
    }
    if (!targetRun)
      return {
        code: 'offline/parent-unresolved',
        message: 'No parent or Run could be identified.',
      }
    const result = await delivery.executions.create(
      org,
      targetRun,
      {
        sourceRef: record.id,
        sessionTitle: (title ?? task)?.slice(0, 200),
        role: ((resolved) =>
          'type' in resolved ? resolved.type.base : 'implementer')(
          resolveAgentType(role ?? 'implementer')
        ),
        briefId,
        allowOpenDecisions,
        harnessKey: record.harness,
        rawModelIdentifier: launchModel({ model: record.model }).record,
        rawReasoningEffort: record.effort,
        startedAt: Math.floor(record.startedAt / 1000),
      },
      projectsRequestDeadline()
    )
    if (result.error) return result.error
    executionId = result.data.id
  }

  if (record.exit?.exitedAt === undefined) {
    const exit = await readExitFile(
      runExitPath(daemonPaths(homeDir, env).runs, record.id)
    )
    if (
      exit &&
      (!record.exit ||
        (record.exit.code === exit.code && record.exit.signal === exit.signal))
    ) {
      record.exit = exit
      await saveOfflineExecution(homeDir, record, env)
    }
  }
  const alive =
    !record.exit &&
    record.pidStartTime !== null &&
    (await isProcessAlive(record.pid, record.pidStartTime))
  if (alive && record.executionId) return
  const account = record.account ?? record.request.target?.account
  const recorded = launchModel({ model: record.model }).record
  const result = await delivery.delegation.runtimeUpdate(
    org,
    executionId,
    {
      ...(parentId ? { parentExecutionId: parentId } : {}),
      runtimeStatus: alive ? 'running' : record.exit ? 'exited' : 'lost',
      ...(record.exit
        ? {
            exitCode: record.exit.code,
            signal: record.exit.signal,
            ...(record.exit.exitedAt !== undefined
              ? { exitedAt: record.exit.exitedAt }
              : {}),
          }
        : {}),
      pid: record.pid,
      pidStartTime: record.pidStartTime,
      model: recorded,
      harness: record.harness,
      ...(recorded
        ? {
            launchSelection: {
              source: 'offline-replay' as const,
              harness: record.harness,
              model: recorded,
              ...(record.effort ? { effort: record.effort } : {}),
              ...(account && /^[a-z0-9][a-z0-9._@+-]{0,119}$/i.test(account)
                ? { account }
                : {}),
            },
          }
        : {}),
      metadata: {
        offlineExecutionId: record.id,
        cwd: record.cwd,
        startedAt: record.startedAt,
        effort: record.effort,
      },
    },
    projectsRequestDeadline()
  )
  if (result.error) return result.error
  if (alive)
    await saveOfflineExecution(
      homeDir,
      { ...record, executionId, resolvedParentId: parentId },
      env
    )
  else {
    const dir = stateDir(homeDir, env)
    // Keep only the server ID for any offline children still waiting to replay.
    await writeFile(join(dir, `${record.id}.synced`), executionId, {
      mode: 0o600,
    })
    await rm(join(dir, `${record.id}.json`), { force: true })
  }
}

export async function syncOfflineExecutions(
  homeDir: string,
  log: (message: string) => void,
  options: {
    env?: NodeJS.ProcessEnv
    api?: DelegationApi
    parentOverride?: { id: string; executionId: string }
    /**
     * The daemon's tick: warn once and then daily, and close a week-old
     * execution as lost. A sync someone runs always says what failed.
     */
    background?: boolean
    now?: () => number
  } = {}
): Promise<boolean> {
  const env = options.env ?? process.env
  const now = options.now ?? Date.now
  const names = await readdir(stateDir(homeDir, env)).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    }
  )
  const ids = names
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5))
    .filter(isOfflineId)
  if (options.parentOverride && !ids.includes(options.parentOverride.id)) {
    log(`No offline execution found with ID ${options.parentOverride.id}.`)
    return false
  }
  if (!ids.length) return true
  const api = options.api ?? (await resolveDelegationApi(homeDir))
  if (!api) {
    if (options.parentOverride)
      log('No Projects credentials are available to sync this execution.')
    return false
  }
  let synced = true
  for (const id of ids) {
    if (options.parentOverride && options.parentOverride.id !== id) continue
    const result = await withSessionStateLock(
      homeDir,
      id,
      async () => {
        const record = await readOfflineExecution(homeDir, id, env)
        if (!record || record.organizationId !== api.organizationId) {
          if (options.parentOverride)
            return {
              code: 'offline/organization-mismatch',
              message:
                'This execution is unavailable for the current organization.',
            }
          return
        }
        // The daemon leaves a lost execution alone; a sync someone runs retries it.
        if (record.lostAt !== undefined && options.background) return
        if (options.parentOverride && !record.executionId) {
          record.parent = { executionId: options.parentOverride.executionId }
          delete record.lostAt
          await saveOfflineExecution(homeDir, record, env)
        }
        const failure = await syncExecution(homeDir, env, api, record)
        if (
          !failure ||
          isProjectsApiUnavailable(failure) ||
          !options.background
        )
          return failure
        return { ...failure, notice: await noticeOf(record) }
      },
      250
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
      if (options.parentOverride)
        return {
          code: 'offline/sync-busy',
          message:
            'Another eight76 process is syncing this execution. Retry in a moment.',
        }
    })
    if (!result) continue
    synced = false
    if (isProjectsApiUnavailable(result)) {
      if (options.parentOverride) log(result.message)
      break
    }
    const recover = `eight76 offline sync ${id} --parent <executionId>`
    const notice = 'notice' in result ? result.notice : 'warn'
    if (notice === 'lost')
      log(
        `Warning: offline execution ${id} was not synced for 7 days and is closed as lost. Its files are kept. To recover it, run ${recover}.`
      )
    else if (notice === 'warn') {
      const hint =
        result.code === 'offline/parent-unresolved' ||
        result.code === 'projects/execution-parent-not-found'
          ? ` Use ${recover} to supply its parent.`
          : ''
      log(
        `Warning: offline execution ${id} is still pending. ${result.message}${hint}`
      )
    }
  }
  return synced

  /** Whether this failed sync is worth a line: the first, a daily one, or the last. */
  async function noticeOf(
    record: OfflineExecution
  ): Promise<'warn' | 'lost' | 'quiet'> {
    const at = now()
    if (at - record.startedAt >= OFFLINE_LOST_AFTER_MS) {
      record.lostAt = at
      await saveOfflineExecution(homeDir, record, env)
      return 'lost'
    }
    if (
      record.warnedAt !== undefined &&
      at - record.warnedAt < OFFLINE_WARN_INTERVAL_MS
    )
      return 'quiet'
    record.warnedAt = at
    await saveOfflineExecution(homeDir, record, env)
    return 'warn'
  }
}
