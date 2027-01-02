import { createHash } from 'node:crypto'
import { open, readdir, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

import { readState, type SessionState } from '@876/projects/agent-session-state'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import {
  TAP_LEVELS,
  type EndClass,
  type TapLevel,
} from '@876/projects/runtime/tap'

import type { HookHarness } from '../../integration/hook-normalize.js'
import { handleHookEvent } from '../../integration/hook-run.js'
import { prepareObserverRegistration } from '../../projects.js'
import { remoteUrl } from '../baseline.js'
import type { DelegationApi } from '../delegations.js'
import {
  protectedReason,
  type ObservedProcess,
  type ProcessTable,
  type RawProcess,
} from '../observer.js'
import { runtimeEventsKey, type Outbox } from '../outbox.js'
import { scanPidRegistry } from '../watcher.js'
import {
  agentIdFromTranscriptPath,
  createClaudeTranscriptParser,
} from './claude-transcript.js'
import { createCodexRolloutParser } from './codex-rollout.js'
import {
  createObserverRetryState,
  isStoppedObserverRefusal,
} from './observer-retry.js'
import type { ObserverTokens } from './observer-tokens.js'
import { TapRunner, type TapSink } from './runner.js'

const ATTACHABLE_HARNESSES: Record<string, HookHarness> = {
  claude: 'claude-code',
  codex: 'codex',
}

const DEFAULT_LEVEL: TapLevel = 'lifecycle'
const POLICY_CACHE_TTL_MS = 60_000
const REPO_CACHE_TTL_MS = 60_000
const DEFAULT_SUBAGENT_POLL_MS = 1_000
const MAX_ANCESTOR_HOPS = 16
const CODEX_HEAD_BYTES = 8 * 1024
const MAX_SOURCE_EVENT_ID_LENGTH = 300
const MAX_OBSERVER_FIELD_LENGTH = 300
const OBSERVER_RETRYABLE_CODE =
  /^(?:network\/|projects\/(?:service-unavailable|internal-error|rate-limited|timeout|unauthorized|forbidden)|.*(?:timeout|rate-limit))$/i
const T3_ANCESTOR_RE = /^t3(?:-resource-monitor)?$/

function extractErrorCode(message: string | null | undefined): string | null {
  if (!message) return null
  const labeled = /\bcode:\s*([a-z0-9_-]+\/[a-z0-9_-]+)/i.exec(message)
  if (labeled?.[1]) return labeled[1]
  const direct = /(?:^|\s)(projects\/[a-z0-9_-]+|network\/[a-z0-9_-]+)/i.exec(
    message
  )
  return direct?.[1] ?? null
}

function isPermanentObserverFailure(result: {
  error: string | null
  status?: number
  code?: string
}): boolean {
  // A server resumes a stopped observer; one from before that does after its release.
  if (isStoppedObserverRefusal(result.error)) return false
  if (
    typeof result.status === 'number' &&
    result.status >= 400 &&
    result.status < 500
  ) {
    // 401/403 refusals can clear after credential refresh or server policy fix; retry quietly with backoff.
    return (
      result.status !== 401 &&
      result.status !== 403 &&
      result.status !== 408 &&
      result.status !== 425 &&
      result.status !== 429
    )
  }
  const code = result.code ?? extractErrorCode(result.error)
  if (code) return !OBSERVER_RETRYABLE_CODE.test(code)
  return /\bHTTP\s+4(?:0[024-79]|1\d|2[0-46-8]|[3-9]\d)\b/i.test(
    result.error ?? ''
  )
}

export interface ProcessScan {
  table: ProcessTable
  processes: readonly ObservedProcess[]
}

export interface TranscriptAttachOptions {
  homeDir: string
  outbox: () => Pick<Outbox, 'enqueue'> | null | undefined
  api: () => Promise<DelegationApi | null> | DelegationApi | null
  observerTokens?: ObserverTokens
  isManaged?: (pid: number, startTime: string) => boolean
  handleHook?: TapSink['handleHook']
  pollMs?: number
  subagentPollMs?: number
  now?: () => number
  resolveRemoteUrl?: (cwd: string) => Promise<string | null>
  warn?: (message: string) => void
}

export interface TranscriptAttacher {
  reconcile(scan: ProcessScan): Promise<void>
  stop(): Promise<void>
  activeCount(): number
}

interface AttachedSession {
  key: string
  harness: 'claude' | 'codex'
  hookHarness: HookHarness
  cwd: string
  homeDir: string
  executionId: string | null
  organizationId: string
  projectId: string | null
  level: TapLevel
  transcriptFile: string
  mainRunner: TapRunner
  subagentRunners: Map<string, TapRunner>
  subagentTimer: ReturnType<typeof setInterval> | undefined
  subagentBusy: boolean
  stopping: boolean
  observerId: string | null
  env: Record<string, string | undefined>
  sink: TapSink
  revokeObserver: () => Promise<void>
}

interface HookContext {
  nativeSessionId?: string
  executionId: string | null
  sessionState: (SessionState & { transcriptPath?: string }) | null
}

const processKey = (proc: Pick<ObservedProcess, 'pid' | 'startTime'>) =>
  `${proc.pid}:${proc.startTime}`

function normalizeRemoteKey(remote: string): string {
  return remote
    .trim()
    .replace(/^git@([^:]+):/, '$1/')
    .replace(/^https?:\/\//, '')
    .replace(/\.git$/, '')
    .replace(/\/$/, '')
}

function parseTapLevel(raw: string | undefined): TapLevel | null {
  if (!raw) return null
  const trimmed = raw.trim()
  return (TAP_LEVELS as readonly string[]).includes(trimmed)
    ? (trimmed as TapLevel)
    : null
}

function processStartMs(
  proc: ObservedProcess,
  raw: RawProcess | undefined,
  nowMs: number
): number | null {
  if (
    raw?.elapsedSeconds !== null &&
    raw?.elapsedSeconds !== undefined &&
    Number.isFinite(raw.elapsedSeconds)
  ) {
    return nowMs - raw.elapsedSeconds * 1000
  }
  const numericStart = Number(proc.startTime)
  if (Number.isFinite(numericStart) && numericStart > 1e11) {
    return numericStart
  }
  return null
}

function hasT3Ancestor(proc: ObservedProcess, table: ProcessTable): boolean {
  if (
    proc.protectedReason === 'T3 server' ||
    proc.protectedReason === 'Codex app-server'
  ) {
    return true
  }
  if (
    proc.parents.some((parent: ObservedProcess['parents'][number]) =>
      T3_ANCESTOR_RE.test(parent.name)
    )
  ) {
    return true
  }
  const seen = new Set<number>([proc.pid])
  let cursor = table.get(proc.pid)?.ppid
  for (let hop = 0; hop < MAX_ANCESTOR_HOPS && cursor && cursor > 1; hop += 1) {
    if (seen.has(cursor)) break
    seen.add(cursor)
    const ancestor = table.get(cursor)
    if (!ancestor) break
    if (T3_ANCESTOR_RE.test(ancestor.name)) return true
    const reason = protectedReason(ancestor, [])
    if (reason === 'T3 server' || reason === 'Codex app-server') return true
    cursor = ancestor.ppid
  }
  return false
}

function cliFlagValue(
  args: readonly string[],
  flag: string
): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (arg === flag && args[i + 1]) return args[i + 1]
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1)
  }
  return undefined
}

/** The names Claude Code can give the project folder of a directory. */
export function claudeProjectDirNames(cwd: string): string[] {
  const slashEscaped = cwd.replace(/[\\/]/g, '-')
  const nonAlnumEscaped = cwd.replace(/[^a-zA-Z0-9-]/g, '-')
  return slashEscaped === nonAlnumEscaped
    ? [slashEscaped]
    : [slashEscaped, nonAlnumEscaped]
}

async function fileExists(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null)
  return Boolean(info?.isFile())
}

async function resolveClaudeTranscript(input: {
  claudeBaseDir: string
  cwd: string | null
  startedAtMs: number | null
  nativeSessionId?: string
}): Promise<{ file: string; nativeSessionId?: string } | null> {
  const projectsDir = join(input.claudeBaseDir, 'projects')

  if (input.cwd) {
    for (const dirName of claudeProjectDirNames(input.cwd)) {
      const dir = join(projectsDir, dirName)
      if (input.nativeSessionId) {
        const direct = join(dir, `${input.nativeSessionId}.jsonl`)
        if (await fileExists(direct)) {
          return { file: direct, nativeSessionId: input.nativeSessionId }
        }
        // A known identity must not inherit another session's transcript.
        continue
      }
      const entries = await readdir(dir, { withFileTypes: true }).catch(
        () => []
      )
      let best: { file: string; mtimeMs: number } | null = null
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue
        const full = join(dir, entry.name)
        const info = await stat(full).catch(() => null)
        if (!info || !info.isFile()) continue
        if (input.startedAtMs !== null && info.mtimeMs < input.startedAtMs) {
          continue
        }
        if (!best || info.mtimeMs > best.mtimeMs) {
          best = { file: full, mtimeMs: info.mtimeMs }
        }
      }
      if (best) {
        return {
          file: best.file,
          nativeSessionId: basename(best.file, '.jsonl'),
        }
      }
    }
  }

  if (input.nativeSessionId) {
    const subdirs = await readdir(projectsDir, { withFileTypes: true }).catch(
      () => []
    )
    for (const subdir of subdirs) {
      if (!subdir.isDirectory()) continue
      const candidate = join(
        projectsDir,
        subdir.name,
        `${input.nativeSessionId}.jsonl`
      )
      if (await fileExists(candidate)) {
        return { file: candidate, nativeSessionId: input.nativeSessionId }
      }
    }
  }

  return null
}

async function collectCodexRolloutFiles(
  dir: string,
  out: string[]
): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectCodexRolloutFiles(full, out)
    } else if (
      entry.isFile() &&
      entry.name.startsWith('rollout-') &&
      entry.name.endsWith('.jsonl')
    ) {
      out.push(full)
    }
  }
}

async function readCodexSessionMeta(
  file: string
): Promise<{ id?: string; cwd?: string } | null> {
  const handle = await open(file, 'r').catch(() => null)
  if (!handle) return null
  try {
    const buf = Buffer.allocUnsafe(CODEX_HEAD_BYTES)
    const { bytesRead } = await handle.read(buf, 0, CODEX_HEAD_BYTES, 0)
    const chunk = buf.subarray(0, bytesRead).toString('utf8')
    const lines = chunk.split('\n').slice(0, 8)
    for (const rawLine of lines) {
      const trimmed = rawLine.trim()
      if (!trimmed) continue
      let parsed: unknown
      try {
        parsed = JSON.parse(trimmed)
      } catch {
        continue
      }
      if (!parsed || typeof parsed !== 'object') continue
      const record = parsed as Record<string, unknown>
      if (record.type !== 'session_meta') continue
      const payload = record.payload as Record<string, unknown> | undefined
      if (!payload || typeof payload !== 'object') continue
      return {
        ...(typeof payload.id === 'string' ? { id: payload.id } : {}),
        ...(typeof payload.cwd === 'string' ? { cwd: payload.cwd } : {}),
      }
    }
    return null
  } finally {
    await handle.close().catch(() => {})
  }
}

async function resolveCodexTranscript(input: {
  codexBaseDir: string
  cwd: string | null
  startedAtMs: number | null
  nativeSessionId?: string
}): Promise<{ file: string; nativeSessionId?: string } | null> {
  const files: string[] = []
  await collectCodexRolloutFiles(join(input.codexBaseDir, 'sessions'), files)
  if (files.length === 0) return null

  const candidates: Array<{ file: string; mtimeMs: number }> = []
  for (const file of files) {
    const info = await stat(file).catch(() => null)
    if (!info || !info.isFile()) continue
    const idMatch =
      input.nativeSessionId && basename(file).includes(input.nativeSessionId)
    if (
      !idMatch &&
      input.startedAtMs !== null &&
      info.mtimeMs < input.startedAtMs
    ) {
      continue
    }
    candidates.push({ file, mtimeMs: info.mtimeMs })
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)
  const targetCwd = input.cwd ? resolve(input.cwd) : null

  for (const candidate of candidates) {
    const meta = await readCodexSessionMeta(candidate.file)
    if (!meta) continue
    if (input.nativeSessionId && meta.id && meta.id !== input.nativeSessionId) {
      continue
    }
    if (targetCwd && meta.cwd && resolve(meta.cwd) === targetCwd) {
      return {
        file: candidate.file,
        nativeSessionId: meta.id ?? input.nativeSessionId,
      }
    }
    if (
      !targetCwd &&
      input.nativeSessionId &&
      meta.id === input.nativeSessionId
    ) {
      return { file: candidate.file, nativeSessionId: meta.id }
    }
  }

  return null
}

async function readSessionStateForId(
  homes: readonly string[],
  nativeSessionId: string
): Promise<(SessionState & { transcriptPath?: string }) | null> {
  for (const home of homes) {
    const state = await readState(home, nativeSessionId).catch(() => null)
    if (state) return state as SessionState & { transcriptPath?: string }
  }
  return null
}

async function findSessionByExecutionId(
  homes: readonly string[],
  executionId: string
): Promise<{
  nativeSessionId: string
  state: SessionState & { transcriptPath?: string }
} | null> {
  for (const home of homes) {
    const dir = join(home, '.876', 'sessions')
    const names = await readdir(dir).catch(() => [])
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      const nativeId = name.slice(0, -'.json'.length)
      const state = await readState(home, nativeId).catch(() => null)
      if (state?.sessionId === executionId) {
        return {
          nativeSessionId: nativeId,
          state: state as SessionState & { transcriptPath?: string },
        }
      }
    }
  }
  return null
}

async function loadHookContext(
  homes: readonly string[],
  proc: ObservedProcess,
  raw: RawProcess | undefined
): Promise<HookContext> {
  let pidMatch: Awaited<ReturnType<typeof scanPidRegistry>>[number] | undefined
  for (const home of homes) {
    const entries = await scanPidRegistry(home).catch(() => [])
    pidMatch = entries.find(
      (entry) => entry.pid === proc.pid && entry.startTime === proc.startTime
    )
    if (pidMatch) break
  }

  const argSessionId =
    cliFlagValue(raw?.args ?? [], '--session-id') ??
    cliFlagValue(raw?.args ?? [], '--resume')
  let nativeSessionId = pidMatch?.nativeSessionId ?? argSessionId
  let sessionState: (SessionState & { transcriptPath?: string }) | null = null

  if (nativeSessionId) {
    sessionState = await readSessionStateForId(homes, nativeSessionId)
  } else if (proc.executionId) {
    const found = await findSessionByExecutionId(homes, proc.executionId)
    if (found) {
      nativeSessionId = found.nativeSessionId
      sessionState = found.state
    }
  }

  const cleanExecutionId =
    proc.executionId?.trim() ||
    pidMatch?.executionId?.trim() ||
    sessionState?.sessionId?.trim() ||
    null

  return {
    ...(nativeSessionId ? { nativeSessionId } : {}),
    executionId: cleanExecutionId,
    sessionState,
  }
}

async function listSubagentFiles(
  mainTranscriptFile: string
): Promise<string[]> {
  const sessionDir = join(
    dirname(mainTranscriptFile),
    basename(mainTranscriptFile, '.jsonl')
  )
  const candidateDirs = [
    join(sessionDir, 'subagents'),
    join(dirname(mainTranscriptFile), 'subagents'),
  ]
  const found: string[] = []
  for (const dir of candidateDirs) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const full = join(dir, entry.name)
      if (agentIdFromTranscriptPath(full)) found.push(full)
    }
  }
  return found
}

/**
 * Watches observed `claude` and `codex` processes not owned by the daemon or
 * T3, attaching `TapRunner` transcript tailers at EOF and tracking sub-agents.
 */
export function createTranscriptAttacher(
  options: TranscriptAttachOptions
): TranscriptAttacher {
  const now = options.now ?? (() => Date.now())
  const resolveRemoteUrl = options.resolveRemoteUrl ?? remoteUrl
  const subagentPollMs = options.subagentPollMs ?? DEFAULT_SUBAGENT_POLL_MS

  const active = new Map<string, AttachedSession>()
  const repoProjectCache = new Map<
    string,
    { projectId: string | null; expiresAt: number }
  >()
  const levelCache = new Map<string, { level: TapLevel; expiresAt: number }>()
  let workChain: Promise<void> = Promise.resolve()
  let stopped = false

  const enqueueWork = (fn: () => Promise<void>): Promise<void> => {
    workChain = workChain.then(fn, fn)
    return workChain
  }

  const resolveProjectAndLevel = async (
    cwd: string | null,
    envLevelRaw: string | undefined
  ): Promise<{
    organizationId: string
    projectId: string | null
    level: TapLevel
  }> => {
    const envLevel = parseTapLevel(envLevelRaw)
    const delegation = await Promise.resolve(options.api()).catch(() => null)
    const organizationId = delegation?.organizationId ?? ''
    if (!delegation || !cwd) {
      return {
        organizationId,
        projectId: null,
        level: envLevel ?? DEFAULT_LEVEL,
      }
    }

    let projectId: string | null = null
    const remote = await resolveRemoteUrl(cwd).catch(() => null)
    if (remote) {
      const key = normalizeRemoteKey(remote)
      const cacheKey = `${organizationId}:${key}`
      const cachedRepo = repoProjectCache.get(cacheKey)
      if (cachedRepo && cachedRepo.expiresAt > now()) {
        projectId = cachedRepo.projectId
      } else {
        projectId = await lookupProjectByRepoKey(delegation, key).catch(
          () => null
        )
        repoProjectCache.set(cacheKey, {
          projectId,
          expiresAt: now() + REPO_CACHE_TTL_MS,
        })
      }
    }

    if (envLevel) {
      return { organizationId, projectId, level: envLevel }
    }
    if (!projectId) {
      return { organizationId, projectId: null, level: DEFAULT_LEVEL }
    }

    const policyKey = `${organizationId}:${projectId}`
    const cachedPolicy = levelCache.get(policyKey)
    if (cachedPolicy && cachedPolicy.expiresAt > now()) {
      return { organizationId, projectId, level: cachedPolicy.level }
    }

    let level: TapLevel = DEFAULT_LEVEL
    try {
      const policy = await delegation.projects.delivery.policy?.retrieve?.(
        organizationId,
        projectId
      )
      const parsed =
        policy && !policy.error ? parseTapLevel(policy.data?.liveCapture) : null
      if (parsed) {
        level = parsed
        levelCache.set(policyKey, {
          level,
          expiresAt: now() + POLICY_CACHE_TTL_MS,
        })
      }
    } catch {
      level = DEFAULT_LEVEL
    }

    return { organizationId, projectId, level }
  }

  const lookupProjectByRepoKey = async (
    delegation: DelegationApi,
    key: string
  ): Promise<string | null> => {
    const repoList = await delegation.projects.delivery.repositories.list(
      delegation.organizationId
    )
    if (repoList.error || !repoList.data) return null
    const matchedRepo = repoList.data.data.find(
      (repo) => repo.url && normalizeRemoteKey(repo.url) === key
    )
    if (!matchedRepo) return null

    let startingAfter: string | undefined
    while (true) {
      const projects = await delegation.projects.projects.list(
        delegation.organizationId,
        { limit: 100, ...(startingAfter ? { startingAfter } : {}) }
      )
      if (projects.error || !projects.data) return null
      for (const project of projects.data.data) {
        const links =
          await delegation.projects.delivery.repositories.listByProject(
            delegation.organizationId,
            project.id
          )
        if (
          !links.error &&
          links.data?.data.some((link) => link.repositoryId === matchedRepo.id)
        ) {
          return project.id
        }
      }
      if (!projects.data.has_more || projects.data.data.length === 0) {
        return null
      }
      startingAfter = projects.data.data[projects.data.data.length - 1]!.id
    }
  }

  const scopeSubagentSourceEventId = (
    event: RuntimeEventIngest,
    nativeAgentId: string
  ): string => {
    const sessionPrefix =
      event.externalSessionId.length > 0 &&
      event.sourceEventId.startsWith(`${event.externalSessionId}:`)
        ? event.externalSessionId
        : ''
    const rawSuffix = sessionPrefix
      ? event.sourceEventId.slice(sessionPrefix.length + 1)
      : event.sourceEventId
    const candidate = sessionPrefix
      ? `${sessionPrefix}:agent:${nativeAgentId}:${rawSuffix}`
      : `agent:${nativeAgentId}:${rawSuffix}`
    if (candidate.length <= MAX_SOURCE_EVENT_ID_LENGTH) {
      return candidate
    }
    const digest = createHash('sha256')
      .update(candidate)
      .digest('hex')
      .slice(0, 16)
    const suffixTail = rawSuffix.slice(-40)
    const reserved = 1 + digest.length + 1 + suffixTail.length
    const headBudget = Math.max(0, MAX_SOURCE_EVENT_ID_LENGTH - reserved)
    const head = sessionPrefix
      ? sessionPrefix.slice(0, headBudget)
      : `agent:${nativeAgentId}`.slice(0, headBudget)
    return head.length > 0
      ? `${head}:${digest}:${suffixTail}`
      : `${digest}:${suffixTail}`.slice(0, MAX_SOURCE_EVENT_ID_LENGTH)
  }

  const createSubagentSink = (
    mainSink: TapSink,
    nativeAgentId: string
  ): TapSink => ({
    ensureObserver: (sid) => mainSink.ensureObserver(sid),
    enqueue: async (observerId, events) => {
      const scoped = events
        .filter((event) => event.kind !== 'session.ended')
        .map((event) => ({
          ...event,
          sourceEventId: scopeSubagentSourceEventId(event, nativeAgentId),
        }))
      if (scoped.length === 0) return
      await mainSink.enqueue(observerId, scoped)
    },
    handleHook: (harness, event) => mainSink.handleHook(harness, event),
  })

  const spawnSubagentRunner = (
    session: AttachedSession,
    file: string,
    initialOffset: number
  ): void => {
    if (session.stopping || session.subagentRunners.has(file)) return
    const nativeAgentId = agentIdFromTranscriptPath(file)
    if (!nativeAgentId) return

    const parser = createClaudeTranscriptParser({
      cwd: session.cwd,
      transcriptPath: file,
      nativeAgentId,
      now,
    })
    const runner = new TapRunner({
      executionId: session.executionId,
      harness: session.hookHarness,
      harnessVersion: null,
      organizationId: session.organizationId,
      projectId: session.projectId,
      file,
      cwd: session.cwd,
      level: session.level,
      provenance: 'transcript',
      parser,
      sink: createSubagentSink(session.sink, nativeAgentId),
      homeDir: session.homeDir,
      initialOffset,
      now,
      ...(options.pollMs !== undefined ? { pollMs: options.pollMs } : {}),
    })
    session.subagentRunners.set(file, runner)
    runner.start()
  }

  const scanSubagents = async (
    session: AttachedSession,
    initialPass: boolean
  ): Promise<void> => {
    if (session.stopping || session.harness !== 'claude') return
    const files = await listSubagentFiles(session.transcriptFile)
    for (const file of files) {
      if (session.subagentRunners.has(file)) continue
      const initialOffset = initialPass
        ? ((await stat(file).catch(() => null))?.size ?? 0)
        : 0
      spawnSubagentRunner(session, file, initialOffset)
    }
  }

  const attachProcess = async (
    proc: ObservedProcess,
    table: ProcessTable
  ): Promise<void> => {
    const key = processKey(proc)
    if (active.has(key)) return

    const hookHarness = ATTACHABLE_HARNESSES[proc.harness]
    if (!hookHarness) return
    if (hasT3Ancestor(proc, table)) return
    if (options.isManaged?.(proc.pid, proc.startTime)) return

    const raw = table.get(proc.pid)
    const procHome = raw?.env.HOME?.trim() || options.homeDir
    const homes =
      procHome === options.homeDir ? [procHome] : [procHome, options.homeDir]
    const hookCtx = await loadHookContext(homes, proc, raw)
    if (hookCtx.sessionState?.tapped?.by === 'stream') return

    const startedAtMs = processStartMs(proc, raw, now())
    const cwd = proc.cwd ?? procHome

    let resolved: { file: string; nativeSessionId?: string } | null = null
    const hookTranscript = hookCtx.sessionState?.transcriptPath
    if (hookTranscript && (await fileExists(hookTranscript))) {
      resolved = {
        file: hookTranscript,
        nativeSessionId: hookCtx.nativeSessionId,
      }
    } else if (proc.harness === 'claude') {
      const claudeBaseDir =
        raw?.env.CLAUDE_CONFIG_DIR?.trim() || join(procHome, '.claude')
      resolved = await resolveClaudeTranscript({
        claudeBaseDir,
        cwd: proc.cwd,
        startedAtMs,
        nativeSessionId: hookCtx.nativeSessionId,
      })
    } else if (proc.harness === 'codex') {
      const codexBaseDir =
        raw?.env.CODEX_HOME?.trim() || join(procHome, '.codex')
      resolved = await resolveCodexTranscript({
        codexBaseDir,
        cwd: proc.cwd,
        startedAtMs,
        nativeSessionId: hookCtx.nativeSessionId,
      })
    }
    if (!resolved) return

    const nativeSessionId = resolved.nativeSessionId ?? hookCtx.nativeSessionId
    let executionId = hookCtx.executionId
    if (nativeSessionId && !hookCtx.sessionState) {
      const state = await readSessionStateForId(homes, nativeSessionId)
      if (state?.tapped?.by === 'stream') return
      executionId ||= state?.sessionId?.trim() || null
    }

    const fileStat = await stat(resolved.file).catch(() => null)
    if (!fileStat || !fileStat.isFile()) return

    const { organizationId, projectId, level } = await resolveProjectAndLevel(
      proc.cwd,
      raw?.env.PROJECTS_LIVE_CAPTURE
    )

    if (stopped || active.has(key)) return

    const envForHooks: Record<string, string | undefined> = {
      ...raw?.env,
      HOME: procHome,
      PWD: cwd,
    }
    const handleHook: TapSink['handleHook'] =
      options.handleHook ??
      ((harness, event) =>
        handleHookEvent(harness, event, {
          homeDir: procHome,
          env: envForHooks,
          cwd,
        }))

    let observerPromise: Promise<{ observerId: string } | null> | null = null
    let registeredNativeId: string | null = null
    const permanentFailedSids = new Set<string>()
    const observerRetry = createObserverRetryState(now)

    const session: AttachedSession = {
      key,
      harness: proc.harness as 'claude' | 'codex',
      hookHarness,
      cwd,
      homeDir: procHome,
      executionId,
      organizationId,
      projectId,
      level,
      transcriptFile: resolved.file,
      mainRunner: undefined as unknown as TapRunner,
      subagentRunners: new Map(),
      subagentTimer: undefined,
      subagentBusy: false,
      stopping: false,
      observerId: null,
      env: envForHooks,
      sink: undefined as unknown as TapSink,
      revokeObserver: async () => {
        const obsId = session.observerId
        if (!obsId) return
        session.observerId = null
        const credId = options.observerTokens
          ? (options.observerTokens.get(obsId)?.id ?? null)
          : obsId
        options.observerTokens?.forget(obsId)
        if (!credId) return
        const delegation = await Promise.resolve(options.api()).catch(
          () => null
        )
        await delegation?.launch
          .revokeObserverCredential(credId)
          .catch(() => {})
      },
    }

    session.sink = {
      ensureObserver: async (sid) => {
        if (session.observerId) return { observerId: session.observerId }
        const cleanSid = sid.trim()
        if (!cleanSid || cleanSid.length > MAX_OBSERVER_FIELD_LENGTH) {
          if (cleanSid && !observerRetry.logged) {
            observerRetry.recordFailure('invalid externalSessionId')
            options.warn?.(
              `observer registration failed for ${key}: invalid externalSessionId`
            )
          }
          permanentFailedSids.add(cleanSid)
          return null
        }
        if (permanentFailedSids.has(cleanSid)) return null
        if (!observerRetry.canAttempt()) return null
        if (observerPromise && registeredNativeId === cleanSid) {
          return observerPromise
        }
        registeredNativeId = cleanSid
        const prepared = prepareObserverRegistration({
          ...(executionId ? { executionId } : {}),
          adapterInstanceId: executionId || key,
          externalSessionId: cleanSid,
          harnessKey: hookHarness,
          harnessVersion: null,
          ...(projectId ? { projectId } : {}),
        })
        if (prepared.error !== null) {
          permanentFailedSids.add(cleanSid)
          if (observerRetry.recordFailure(prepared.error).shouldLog)
            options.warn?.(
              `observer registration failed for ${key}: ${prepared.error}`
            )
          return null
        }
        const recordFailure = (detail: string) => {
          // Log at most once per attached worker regardless of changing error details.
          if (observerRetry.recordFailure(detail).shouldLog)
            options.warn?.(`observer registration failed for ${key}: ${detail}`)
        }
        observerPromise = (async () => {
          const delegation = await Promise.resolve(options.api()).catch(
            () => null
          )
          if (!delegation) return null
          let res: Awaited<
            ReturnType<typeof delegation.launch.registerObserver>
          >
          try {
            res = await delegation.launch.registerObserver(prepared.data)
          } catch (error) {
            const detail =
              error instanceof Error ? error.message : String(error)
            recordFailure(detail)
            return null
          }
          if (res.error || !res.data) {
            const detail = res.error ?? 'unknown'
            if (isPermanentObserverFailure(res)) {
              permanentFailedSids.add(cleanSid)
              recordFailure(detail)
              return null
            }
            recordFailure(detail)
            return null
          }
          if (observerRetry.recordSuccess().recovered)
            options.warn?.(`observer registration recovered for ${key}`)
          session.observerId = res.data.id
          return { observerId: res.data.id }
        })()
        const result = await observerPromise
        if (!result) observerPromise = null
        return result
      },
      enqueue: async (observerId, events) => {
        const queue = options.outbox()
        if (!queue) return
        await queue.enqueue(
          runtimeEventsKey(observerId, events),
          executionId ?? observerId,
          {
            kind: 'runtime-events',
            body: {
              observerId,
              events: events.map((event) => ({ ...event, credentialId: '' })),
            },
          }
        )
      },
      handleHook,
    }

    const parser =
      proc.harness === 'claude'
        ? createClaudeTranscriptParser({
            cwd,
            transcriptPath: resolved.file,
            ...(nativeSessionId ? { nativeSessionId } : {}),
            now,
          })
        : createCodexRolloutParser({
            cwd,
            transcriptPath: resolved.file,
            ...(nativeSessionId ? { nativeSessionId } : {}),
            now,
          })

    session.mainRunner = new TapRunner({
      executionId,
      harness: hookHarness,
      harnessVersion: null,
      organizationId,
      projectId,
      file: resolved.file,
      cwd,
      level,
      provenance: 'transcript',
      parser,
      sink: session.sink,
      ...(nativeSessionId ? { nativeSessionId } : {}),
      homeDir: procHome,
      initialOffset: fileStat.size,
      now,
      ...(options.pollMs !== undefined ? { pollMs: options.pollMs } : {}),
    })

    active.set(key, session)
    session.mainRunner.start()

    if (session.harness === 'claude') {
      await scanSubagents(session, true)
      session.subagentTimer = setInterval(() => {
        if (session.stopping || session.subagentBusy) return
        session.subagentBusy = true
        void scanSubagents(session, false).finally(() => {
          session.subagentBusy = false
        })
      }, subagentPollMs)
      session.subagentTimer.unref?.()
    }
  }

  const stopSession = async (
    session: AttachedSession,
    endClass: EndClass
  ): Promise<void> => {
    if (session.stopping) return
    session.stopping = true
    active.delete(session.key)
    if (session.subagentTimer) {
      clearInterval(session.subagentTimer)
      session.subagentTimer = undefined
    }
    const at = now()
    await Promise.allSettled([
      ...[...session.subagentRunners.values()].map((runner) =>
        runner.stop({ endClass, at })
      ),
      session.mainRunner.stop({ endClass, at }),
    ])
    await session.revokeObserver()
  }

  return {
    reconcile(scan: ProcessScan): Promise<void> {
      return enqueueWork(async () => {
        if (stopped) return
        const liveKeys = new Set(scan.processes.map((proc) => processKey(proc)))

        for (const [key, session] of [...active.entries()]) {
          if (!liveKeys.has(key)) {
            await stopSession(session, 'ok')
          } else {
            await scanSubagents(session, false)
          }
        }

        for (const proc of scan.processes) {
          if (stopped) break
          if (!ATTACHABLE_HARNESSES[proc.harness]) continue
          await attachProcess(proc, scan.table).catch((error) => {
            options.warn?.(
              `transcript attach error for ${processKey(proc)}: ${
                error instanceof Error ? error.message : String(error)
              }`
            )
          })
        }
      })
    },

    stop(): Promise<void> {
      stopped = true
      return enqueueWork(async () => {
        await Promise.allSettled(
          [...active.values()].map((session) => stopSession(session, 'killed'))
        )
      })
    },

    activeCount(): number {
      return active.size
    },
  }
}
