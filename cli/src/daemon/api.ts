import { createRetryAfterFetch } from './retry-after.js'
import {
  createDaemonHttpApi,
  DAEMON_ENDPOINTS,
  type CancelDaemonCommand,
  type CancelExecutionResult,
  type DaemonCommand as SdkDaemonCommand,
  type DaemonCommandList,
  type DaemonHttpApi,
  type DelegateStartDaemonCommand,
  type HeavyJobDaemonCommand,
  type ReportDaemonCommandResultInput,
} from '@876/projects/agent-daemon'
import type {
  Account,
  AccountInstance,
  UpsertAccountInput,
  UpsertAccountInstanceInput,
} from '@876/projects/accounts'
import {
  createProjectsServiceCredential,
  type AgentSession,
  type AgentSessionStatus,
  type CreateVerificationInput,
  type ExecutionReport,
  type RuntimeCapabilities,
  type EnrollMachine,
  type CleanupReport,
  type MachineCommand,
  type MachineCommandRequest,
  type MachineEnrollment,
  type MachineHeartbeat,
  type MachineOpenSession,
  type MachineSessionStateResult,
  type MachineSessionStates,
  type MachineSessionStatesResponse,
  type UpdateVerificationInput,
  type Verification,
} from '@876/projects'
import type {
  AcknowledgeExecutionRequest,
  ClaimExecutionRequest,
  ClaimResult,
  ExecutionBoard,
  ExecutionBoardReleaseQueues,
  ExecutionRequest,
  FinishExecutionRequest,
  PathCheckInput,
  PathCheckResult,
  PostExecutionRequest,
  ReleaseExecutionRequest,
} from '@876/projects'
import type { PreferenceList } from '@876/projects/preferences'
import type { PathIndex } from '@876/projects/path-claims'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import { createKnownStatuses } from '../session-state.js'
import { cliClientIdentity } from '../version.js'

import {
  createConnectServiceCredential,
  readConnectAccessToken,
  readCredentials,
  withSavedPerson,
} from '../integration/credentials.js'
import {
  createFileServiceTokenStore,
  retryRejectedServiceToken,
} from '../integration/service-token-store.js'
import {
  createLaunchProjectsClient,
  type LaunchProjectsClient,
  type LaunchResult,
} from '../projects.js'
import type { SendResult } from './mirror/mirror.js'
import type { Delivery, QueuedOp } from './outbox.js'
import {
  ObserverTokens,
  type ObserverCredential,
} from './taps/observer-tokens.js'

const READ_TIMEOUT_MS = 3000
/** An edit waits on this call, and the hook gives up after one second. */
const PATH_CHECK_TIMEOUT_MS = 700
const WRITE_TIMEOUT_MS = 15_000
const OBSERVER_TOKEN_TTL_SECONDS = 6 * 3600
const OBSERVER_TOKEN_REFRESH_MARGIN_SECONDS = 5 * 60

/** Errors worth retrying: no network, throttling and server faults. */
const TRANSIENT = /^(?:network\/|.*(?:internal|unavailable|timeout|rate))/

/** A command the command channel sends to this daemon's host. */
export type DaemonCommand =
  | {
      id: string
      kind: 'resume'
      executionId: string
      runId?: string
    }
  | HeavyJobDaemonCommand
  | DelegateStartDaemonCommand
  | CancelDaemonCommand

export type BriefScope = {
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
}

export type AcceptedT3Execution = {
  executionId: string
  organizationId?: string
  threadRef: string
  runRef: string | null
  environmentUrl: string | null
}

/** Structured result for reading an Execution so callers distinguish 404 from API outages. */
export type SessionLookupResult =
  | { status: 'found'; session: AgentSessionStatus }
  | { status: 'not_found'; reason: string }
  | { status: 'unreadable'; reason: string }

/** What the daemon needs from Projects. Reads fail open to null. */
export type DaemonApi = {
  enrollMachine?(
    input: EnrollMachine,
    credential: string | null
  ): Promise<MachineEnrollment>
  machineHeartbeat?(
    machineId: string,
    credential: string,
    body: MachineHeartbeat
  ): Promise<{
    draining: boolean
    repositories: { id: string; url: string | null }[]
    commands?: MachineCommand[]
    acceptedT3Executions?: AcceptedT3Execution[]
    claimsVersion?: string
    sessionStates?: MachineSessionStateResult[]
  }>
  /** Sends changed to-do lists with the machine credential; never throws. */
  sessionStates?(
    machineId: string,
    credential: string,
    body: MachineSessionStates
  ): Promise<SendResult>
  /** The server's verdict for an edit; made once per session per unclaimed path. */
  pathCheck?(
    sessionId: string,
    input: PathCheckInput
  ): Promise<PathCheckResult | null>
  /** Every claim and uncommitted checkout this user may see, redacted for them. */
  pathIndex?(): Promise<PathIndex | null>
  retireMachine?(machine: string): Promise<boolean>
  drainMachine?(machine: string, draining: boolean): Promise<boolean>
  /** Every open execution request by machine, as this user may see them; null when unreachable. */
  executionBoard?(): Promise<ExecutionBoard | null>
  /** Execution requests: the shared board's admission calls, made with the machine credential. */
  executionRequests?: {
    post(
      machineId: string,
      credential: string,
      body: PostExecutionRequest
    ): Promise<ExecutionRequest>
    claim(
      machineId: string,
      credential: string,
      body: ClaimExecutionRequest
    ): Promise<ClaimResult>
    acknowledge(
      machineId: string,
      credential: string,
      key: string,
      body: AcknowledgeExecutionRequest
    ): Promise<boolean>
    release(
      machineId: string,
      credential: string,
      key: string,
      body: ReleaseExecutionRequest
    ): Promise<boolean>
    finish(
      machineId: string,
      credential: string,
      key: string,
      body: FinishExecutionRequest
    ): Promise<boolean>
  }
  /** Sends a cleanup report with the machine credential; completes the command it answers. */
  cleanupReport?(
    machineId: string,
    credential: string,
    report: CleanupReport
  ): Promise<void>
  /** Asks a machine's daemon (through the server) to clean up or stop a process. */
  machineCommand?(
    machine: string,
    request: MachineCommandRequest
  ): Promise<MachineCommand>
  /** Asks every machine that ran the Run's Executions for a cleanup pass. */
  runCleanup?(runId: string): Promise<MachineCommand[]>
  activity?(executionId: string, text: string, running: boolean): Promise<void>
  /** Ends an execution no daemon owns, on the server. Null when it is absent or already ended. */
  endUnowned?(executionId: string, summary: string): Promise<boolean | null>
  /** Cancels an execution on the server (including pending or running remote executions). Null when absent; false on refusal/error. */
  cancelExecution?(
    executionId: string,
    reason?: string
  ): Promise<CancelExecutionResult | null | false>
  /** What an execution is doing now. An unchanged one costs an empty answer. */
  session(executionId: string): Promise<AgentSessionStatus | null>
  /** The whole session, for its report, children, activity or resume data. */
  wholeSession(executionId: string): Promise<AgentSession | null>
  /** Distinguishes an absent Execution (not_found) from transient/auth/network errors (unreadable). */
  sessionLookup?(executionId: string): Promise<SessionLookupResult>
  /** Live sessions in this organization, used to reconcile dead bindings on this machine. */
  liveSessions?(): Promise<AgentSession[] | null>
  /** Open sessions bound to this machine, for the orphan check; null when unreachable. */
  openSessionsOnMachine?(
    machineId: string,
    credential: string
  ): Promise<MachineOpenSession[] | null>
  /** Null when the reports cannot be read, which does not mean that there is none. */
  reports(executionId: string): Promise<ExecutionReport[] | null>
  briefScope(briefId: string): Promise<BriefScope | null>
  deliver(op: QueuedOp): Promise<Delivery>
  /** Edition capabilities; null when the API is unreachable or too old. */
  capabilities?(): Promise<RuntimeCapabilities | null>
  /** The organization's `transcriptCapture` feature flag. */
  transcriptCaptureEnabled?(): Promise<boolean>
  /** The project's transcript capture policy (`off`, `metadata-only`, …). */
  capturePolicy?(projectId: string): Promise<string | null>
  /** Long-polls the hosted command channel (only when `remoteContinue`). */
  commands?(
    machineId: string,
    signal: AbortSignal
  ): Promise<DaemonCommand[] | null>
  ackCommand?(commandId: string): Promise<boolean>
  reportCommandResult?(
    commandId: string,
    input: ReportDaemonCommandResultInput
  ): Promise<boolean>
  preferences?(
    projectId: string,
    keys: string[]
  ): Promise<Array<{ key: string; value: unknown }> | null>
  /** The effective `usage.tracking` for the person running the daemon; false when unknown. */
  usageTrackingEnabled?(projectId: string): Promise<boolean>
  upsertAccount?(input: UpsertAccountInput): Promise<Account | null>
  upsertAccountInstance?(
    input: UpsertAccountInstanceInput
  ): Promise<AccountInstance | null>
}

export type RuntimeDeliveryClient = Pick<
  LaunchProjectsClient,
  'mintObserverCredential' | 'ingestRuntimeEvents'
>

export type CreateDaemonApiOptions = {
  releaseQueueHttp?: DaemonHttpApi
  /**
   * The token this machine holds now. Only the daemon passes it: with it, the
   * server lets the machine handle its own commands and the sessions it runs,
   * whoever they belong to.
   */
  machineToken?: () => Promise<string | null>
  launch?: RuntimeDeliveryClient
  tokens?: ObserverTokens
  /** Unix epoch seconds clock; defaults to current wall time in seconds. */
  nowSeconds?: () => number
  /** Called when a heartbeat had to drop keys the server does not accept yet. */
  onHeartbeatDowngrade?: (dropped: string[], refusal: string) => void
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error)
}

function httpStatusOf(result: {
  error: string
  status?: number
}): number | undefined {
  if (typeof result.status === 'number' && Number.isFinite(result.status))
    return result.status
  const match = /\bHTTP\s+(\d{3})\b/i.exec(result.error)
  return match ? Number(match[1]) : undefined
}

/** Refusals that mean the observer stopped, so its credential and events are void. */
const OBSERVER_GONE =
  /code:\s*projects\/(?:runtime-observer-not-found|runtime-credential-invalid|runtime-binding-invalid)\b/i

function classifyMintFailure(result: {
  error: string | null
  status?: number
}): Delivery {
  const message = oneLine(result.error ?? 'Failed to mint observer credential.')
  const status = result.status
  const permanentCode =
    /code:\s*projects\/(?:runtime-observer-not-found|runtime-credential-invalid|not-found|forbidden|unauthorized)\b/i.test(
      message
    )
  const retry =
    status !== undefined && status >= 400 && status < 500
      ? false
      : !permanentCode
  return {
    ok: false,
    retry,
    message,
    ...(OBSERVER_GONE.test(message) ? { observerGone: true as const } : {}),
  }
}

async function deliverRuntimeEvents(
  op: Extract<QueuedOp, { kind: 'runtime-events' }>,
  deps: {
    launch: RuntimeDeliveryClient | undefined
    tokens: ObserverTokens
    nowSeconds: () => number
  }
): Promise<Delivery> {
  if (!deps.launch) {
    return {
      ok: false,
      retry: false,
      message: 'Runtime ingestion client is not configured.',
    }
  }
  const { launch, tokens, nowSeconds } = deps
  const { observerId, events } = op.body

  const mintAndCache = async (): Promise<
    | { cred: ObserverCredential; failure: null }
    | { cred: null; failure: Delivery }
  > => {
    try {
      const minted = await launch.mintObserverCredential(observerId, {
        ttlSeconds: OBSERVER_TOKEN_TTL_SECONDS,
      })
      if (minted.error !== null || !minted.data) {
        return { cred: null, failure: classifyMintFailure(minted) }
      }
      tokens.set(observerId, minted.data)
      return { cred: minted.data, failure: null }
    } catch (error) {
      return {
        cred: null,
        failure: {
          ok: false,
          retry: true,
          message: oneLine(errorMessage(error)),
        },
      }
    }
  }

  const postWith = async (
    cred: ObserverCredential
  ): Promise<LaunchResult<{ accepted: number }>> => {
    const stamped = events.map((event) => ({
      ...event,
      credentialId: cred.id,
    }))
    try {
      return await launch.ingestRuntimeEvents(cred.token, stamped)
    } catch (error) {
      return { data: null, error: errorMessage(error) }
    }
  }

  let cred = tokens.get(observerId)
  if (
    !cred ||
    cred.expiresAt - nowSeconds() <= OBSERVER_TOKEN_REFRESH_MARGIN_SECONDS
  ) {
    const minted = await mintAndCache()
    if (minted.failure) return minted.failure
    cred = minted.cred
  }

  let res = await postWith(cred)
  if (!res.error) return { ok: true }

  if (httpStatusOf(res) === 401) {
    tokens.forget(observerId)
    const reminted = await mintAndCache()
    if (reminted.failure) return reminted.failure
    res = await postWith(reminted.cred)
    if (!res.error) return { ok: true }
    if (httpStatusOf(res) === 401) tokens.forget(observerId)
  }

  const status = httpStatusOf(res)
  const message = oneLine(res.error)
  if (OBSERVER_GONE.test(message)) {
    tokens.forget(observerId)
    return { ok: false, retry: false, message, observerGone: true }
  }
  const retry = status === undefined || status === 0 || status >= 500
  return { ok: false, retry, message }
}

/** `userId` is the person this daemon runs for; their personal setting applies. */
/**
 * The heartbeat without the keys a server's "Unrecognized key" refusal names
 * (for example `Invalid facts.runtimes: Unrecognized key: "runtimes"`), or
 * null when the refusal is anything else or names nothing this body holds.
 */
export function withoutUnrecognizedKeys<T>(
  body: T,
  message: string
): { body: T; dropped: string[] } | null {
  const match = /Invalid ([\w.]+): Unrecognized keys?: ((?:"[^"]+"(?:, )?)+)/.exec(message)
  if (!match) return null
  const path = match[1]!.split('.')
  const keys = [...match[2]!.matchAll(/"([^"]+)"/g)].map((item) => item[1]!)
  const copy = structuredClone(body) as Record<string, unknown>
  const dropped: string[] = []
  for (const key of keys) {
    const parentPath = path.at(-1) === key ? path.slice(0, -1) : path
    let container: unknown = copy
    for (const segment of parentPath)
      container =
        container && typeof container === 'object'
          ? (container as Record<string, unknown>)[segment]
          : undefined
    if (container && typeof container === 'object' && key in container) {
      delete (container as Record<string, unknown>)[key]
      dropped.push([...parentPath, key].join('.'))
    }
  }
  return dropped.length ? { body: copy as T, dropped } : null
}

export function createDaemonApi(
  http: DaemonHttpApi,
  userId: string | null = null,
  options: CreateDaemonApiOptions = {}
): DaemonApi {
  const read = () => AbortSignal.timeout(READ_TIMEOUT_MS)
  const tokens = options.tokens ?? new ObserverTokens()
  const nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000))
  /** Read for each call, because an enrollment can be renewed at any time. */
  const asMachine = async (): Promise<Record<string, string>> => {
    const token = await options.machineToken?.()
    return token ? { 'x-876-machine-token': token } : {}
  }
  const statuses = createKnownStatuses()
  const readStatus = async (executionId: string) => {
    const result = await http.sessionStatus(
      executionId,
      statuses.get(executionId),
      read()
    )
    if (result.data) statuses.keep(executionId, result.data)
    return result
  }
  return {
    async enrollMachine(input, credential) {
      const result = await http.post<MachineEnrollment>(
        '/delivery/machines/enroll',
        input,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        credential ? { 'x-876-machine-token': credential } : {}
      )
      if (result.error)
        throw new Error(`Machine enrollment: ${result.error.message}`)
      return result.data
    },
    async machineHeartbeat(machineId, credential, body) {
      const send = (payload: typeof body) =>
        http.post<{
          draining: boolean
          repositories: { id: string; url: string | null }[]
          commands?: MachineCommand[]
          acceptedT3Executions?: AcceptedT3Execution[]
          claimsVersion?: string
          sessionStates?: MachineSessionStateResult[]
        }>(
          `/delivery/machines/${encodeURIComponent(machineId)}/heartbeat`,
          payload,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
      let result = await send(body)
      // A server released before this daemon rejects facts it does not know
      // yet. Dropping only those keys keeps the command channel (and every
      // launch on this machine) working until the server catches up.
      const stripped = result.error
        ? withoutUnrecognizedKeys(body, result.error.message)
        : null
      if (stripped) {
        options.onHeartbeatDowngrade?.(stripped.dropped, result.error!.message)
        result = await send(stripped.body)
      }
      if (result.error)
        throw new Error(`Machine heartbeat: ${result.error.message}`)
      return result.data
    },
    async sessionStates(machineId, credential, body) {
      const result = await http.post<MachineSessionStatesResponse>(
        `/delivery/machines/${encodeURIComponent(machineId)}/session-states`,
        body,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        { 'x-876-machine-token': credential }
      )
      return result.error
        ? { error: result.error.code }
        : { data: result.data.data }
    },
    async pathCheck(sessionId, input) {
      const result = await http.post<PathCheckResult>(
        `/delivery/agent-sessions/${encodeURIComponent(sessionId)}/path-check`,
        input,
        AbortSignal.timeout(PATH_CHECK_TIMEOUT_MS),
        await asMachine()
      )
      return result.error ? null : result.data
    },
    async pathIndex() {
      const result = await http.get<PathIndex>(
        '/delivery/issue-claims/index',
        read()
      )
      return result.error ? null : result.data
    },
    async executionBoard() {
      const result = await http.get<ExecutionBoard>(
        '/delivery/execution-requests',
        read()
      )
      if (result.error || !options.releaseQueueHttp) return result.data
      const releaseQueues =
        await options.releaseQueueHttp.get<ExecutionBoardReleaseQueues>(
          '/delivery/release-queues',
          read()
        )
      return releaseQueues.error
        ? result.data
        : { ...result.data, ...releaseQueues.data }
    },
    executionRequests: {
      async post(machineId, credential, body) {
        const result = await http.post<ExecutionRequest>(
          `/delivery/machines/${encodeURIComponent(machineId)}/execution-requests`,
          body,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
        if (result.error)
          throw new Error(`Execution request: ${result.error.message}`)
        return result.data
      },
      async claim(machineId, credential, body) {
        const result = await http.post<ClaimResult>(
          `/delivery/machines/${encodeURIComponent(machineId)}/execution-requests/claim`,
          body,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
        if (result.error)
          throw new Error(`Execution request claim: ${result.error.message}`)
        return result.data
      },
      async acknowledge(machineId, credential, key, body) {
        const result = await http.post<{ acknowledged: boolean }>(
          `/delivery/machines/${encodeURIComponent(machineId)}/execution-requests/${encodeURIComponent(key)}/acknowledge`,
          body,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
        if (result.error)
          throw new Error(
            `Execution request acknowledge: ${result.error.message}`
          )
        return result.data.acknowledged
      },
      async release(machineId, credential, key, body) {
        const result = await http.post<{ released: boolean }>(
          `/delivery/machines/${encodeURIComponent(machineId)}/execution-requests/${encodeURIComponent(key)}/release`,
          body,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
        if (result.error)
          throw new Error(`Execution request release: ${result.error.message}`)
        return result.data.released
      },
      async finish(machineId, credential, key, body) {
        const result = await http.post<{ finished: boolean }>(
          `/delivery/machines/${encodeURIComponent(machineId)}/execution-requests/${encodeURIComponent(key)}/finish`,
          body,
          AbortSignal.timeout(WRITE_TIMEOUT_MS),
          { 'x-876-machine-token': credential }
        )
        if (result.error)
          throw new Error(`Execution request finish: ${result.error.message}`)
        return result.data.finished
      },
    },
    async retireMachine(machine) {
      const result = await http.post<{ retired: boolean }>(
        `/delivery/machines/${encodeURIComponent(machine)}/retire`,
        {},
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      if (result.error) throw new Error(`Machine retirement: ${result.error.message}`)
      return result.data.retired
    },
    async drainMachine(machine, draining) {
      const result = await http.post(
        `/delivery/machines/${encodeURIComponent(machine)}/drain`,
        { draining },
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      if (result.error)
        throw new Error(`Machine drain: ${result.error.message}`)
      return true
    },
    async cleanupReport(machineId, credential, report) {
      const result = await http.post(
        `/delivery/machines/${encodeURIComponent(machineId)}/cleanup-report`,
        report,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        { 'x-876-machine-token': credential }
      )
      if (result.error)
        throw new Error(`Cleanup report: ${result.error.message}`)
    },
    async machineCommand(machine, request) {
      const result = await http.post<MachineCommand>(
        `/delivery/machines/${encodeURIComponent(machine)}/commands`,
        request,
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      if (result.error)
        throw new Error(`Machine command: ${result.error.message}`)
      return result.data
    },
    async runCleanup(runId) {
      const result = await http.post<{ data: MachineCommand[] }>(
        `/delivery/runs/${encodeURIComponent(runId)}/cleanup`,
        {},
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      if (result.error) throw new Error(`Run cleanup: ${result.error.message}`)
      return result.data.data
    },
    async activity(executionId, text, running) {
      await http.post(
        `/delivery/agent-sessions/${encodeURIComponent(executionId)}/update`,
        {
          activity: {
            text,
            kind: running ? 'running' : 'waiting',
            source: 'harness',
            at: Math.floor(Date.now() / 1000),
          },
        },
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        await asMachine()
      )
    },
    async endUnowned(executionId, summary) {
      const result = await http.post(
        DAEMON_ENDPOINTS.endSession(executionId),
        {
          outcome: 'canceled',
          endReason: 'canceled',
          summary,
          onlyUnowned: true,
        },
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        await asMachine()
      )
      if (!result.error) return true
      return ['agent-sessions/not-found', 'agent-sessions/ended'].includes(
        result.error.code ?? ''
      )
        ? null
        : false
    },
    async cancelExecution(executionId, reason) {
      const result = await http.post<CancelExecutionResult>(
        DAEMON_ENDPOINTS.cancelExecution(executionId),
        reason !== undefined ? { reason } : {},
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        await asMachine()
      )
      if (!result.error && result.data) return result.data
      return ['projects/not-found', 'agent-sessions/not-found'].includes(
        result.error?.code ?? ''
      )
        ? null
        : false
    },
    async session(executionId) {
      return (await readStatus(executionId)).data
    },
    async wholeSession(executionId) {
      return (await http.session(executionId, read())).data
    },
    async sessionLookup(executionId) {
      const result = await readStatus(executionId)
      if (!result.error && result.data)
        return { status: 'found', session: result.data }
      const code = result.error?.code ?? ''
      const message =
        result.error?.message || `Failed to read execution ${executionId}.`
      if (
        code === 'agent-sessions/not-found' ||
        code === 'projects/not-found' ||
        /\/not-found$/i.test(code)
      )
        return { status: 'not_found', reason: message }
      return {
        status: 'unreadable',
        reason: code ? `${code}: ${message}` : message,
      }
    },
    async liveSessions() {
      const result = await http.get<{ data: AgentSession[] } | AgentSession[]>(
        '/delivery/agent-sessions?state=live&limit=200',
        read()
      )
      if (!result.data) return null
      return Array.isArray(result.data) ? result.data : result.data.data
    },
    async openSessionsOnMachine(machineId, credential) {
      const result = await http.get<{ data: MachineOpenSession[] }>(
        `/delivery/machines/${encodeURIComponent(machineId)}/open-sessions`,
        read(),
        { 'x-876-machine-token': credential }
      )
      return result.data?.data ?? null
    },
    async reports(executionId) {
      return (await http.reports(executionId, read())).data?.data ?? null
    },
    async briefScope(briefId) {
      return (await http.brief(briefId, read())).data
    },
    async capabilities() {
      return (
        await http.get<RuntimeCapabilities>(
          '/delivery/runtime-capabilities',
          read()
        )
      ).data
    },
    async transcriptCaptureEnabled() {
      const result = await http.get<{
        features?: { transcriptCapture?: boolean }
      }>('/agent-configuration', read())
      return result.data?.features?.transcriptCapture === true
    },
    async capturePolicy(projectId) {
      const result = await http.get<{ transcriptCapture?: string }>(
        `/delivery/agent-artifacts/projects/${encodeURIComponent(projectId)}/policy`,
        read()
      )
      return result.data?.transcriptCapture ?? null
    },
    async commands(machineId, signal) {
      const result = await http.get<DaemonCommandList | DaemonCommand[]>(
        DAEMON_ENDPOINTS.commands(machineId),
        signal,
        await asMachine()
      )
      if (!result.data) return null
      return Array.isArray(result.data) ? result.data : result.data.data
    },
    async ackCommand(commandId) {
      const result = await http.post(
        DAEMON_ENDPOINTS.commandAck(commandId),
        {},
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        await asMachine()
      )
      return !result.error
    },
    async reportCommandResult(commandId, input) {
      const result = await http.post<SdkDaemonCommand>(
        DAEMON_ENDPOINTS.commandResult(commandId),
        input,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        await asMachine()
      )
      // A repeat of a report that did arrive is refused as finished: done.
      return (
        !result.error || result.error.code === 'projects/daemon-command-terminal'
      )
    },
    async preferences(projectId, keys) {
      const query = `projectId=${encodeURIComponent(projectId)}&keys=${encodeURIComponent(keys.join(','))}`
      const result = await http.get<PreferenceList>(
        `/preferences?${query}`,
        read()
      )
      return result.data?.preferences ?? null
    },
    async usageTrackingEnabled(projectId) {
      // Without a person the user-scope value cannot be resolved: fail closed.
      if (!userId) return false
      const query = `projectId=${encodeURIComponent(projectId)}&userId=${encodeURIComponent(userId)}&keys=usage.tracking`
      const result = await http.get<PreferenceList>(
        `/preferences?${query}`,
        read()
      )
      if (result.error || !result.data) return false
      const match = result.data.preferences.find(
        (p) => p.key === 'usage.tracking'
      )
      return match ? match.value === 'on' : false
    },
    async deliver(op) {
      if (op.kind === 'runtime-events') {
        return deliverRuntimeEvents(op, {
          launch: options.launch,
          tokens,
          nowSeconds,
        })
      }
      let path: string
      let payload: object = op.body
      switch (op.kind) {
        case 'bind': {
          path = DAEMON_ENDPOINTS.bind(op.executionId)
          const raw = op.body as Record<string, unknown>
          const clean: Record<string, unknown> = { ...raw }
          if (
            'pid' in clean &&
            clean.pid !== null &&
            (typeof clean.pid !== 'number' ||
              !Number.isInteger(clean.pid) ||
              clean.pid <= 0)
          ) {
            delete clean.pid
          }
          if (
            'pidStartTime' in clean &&
            clean.pidStartTime !== null &&
            (typeof clean.pidStartTime !== 'string' ||
              clean.pidStartTime.trim().length === 0)
          ) {
            delete clean.pidStartTime
          }
          if (
            'machineId' in clean &&
            clean.machineId !== null &&
            (typeof clean.machineId !== 'string' ||
              clean.machineId.trim().length === 0)
          ) {
            delete clean.machineId
          }
          if (
            'threadRef' in clean &&
            clean.threadRef !== null &&
            (typeof clean.threadRef !== 'string' ||
              clean.threadRef.length === 0)
          ) {
            delete clean.threadRef
          }
          payload = clean
          break
        }
        case 'runtime-update':
          path = DAEMON_ENDPOINTS.runtimeUpdate(op.executionId)
          break
        case 'report':
          path = DAEMON_ENDPOINTS.report(op.executionId)
          break
        case 'end-session':
          path = DAEMON_ENDPOINTS.endSession(op.executionId)
          break
        case 'changes':
          path = DAEMON_ENDPOINTS.changes(op.executionId)
          break
        case 'usage':
          path = DAEMON_ENDPOINTS.usage(op.executionId)
          break
        case 'limits':
          path = DAEMON_ENDPOINTS.limits()
          break
      }
      const result = await http.post<{ id?: string }>(
        path,
        payload,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        op.kind === 'limits' ? {} : await asMachine()
      )
      if (!result.error)
        return {
          ok: true,
          ...(op.kind === 'report' && result.data.id
            ? { reportId: result.data.id }
            : {}),
        }
      return {
        ok: false,
        retry: TRANSIENT.test(result.error.code),
        message: `${result.error.code}: ${result.error.message}`,
      }
    },
    async upsertAccount(input) {
      const result = await http.post<Account>(
        DAEMON_ENDPOINTS.accounts(),
        input,
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      return result.error ? null : result.data
    },
    async upsertAccountInstance(input) {
      const result = await http.post<AccountInstance>(
        DAEMON_ENDPOINTS.accountInstances(),
        input,
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      return result.error ? null : result.data
    },
  }
}

export type DaemonCredentials = {
  baseUrl: string
  organizationId: string
  userId: string | null
  /** The person to name on requests: set for a saved login only. */
  actorUserId?: string
  credential: ServiceCredential
}

/** Credentials as the hooks resolve them: platform key, then connect session. */
export async function resolveDaemonCredentials(
  homeDir: string
): Promise<DaemonCredentials | null> {
  const stored = await readCredentials(homeDir)
  if (stored)
    return {
      baseUrl: stored.projectsApiUrl,
      organizationId: stored.organizationId,
      userId: stored.userId || null,
      actorUserId: stored.userId,
      // Shared with hooks, the MCP server and other commands: one exchange
      // serves every process until the token expires or is rejected.
      credential: createProjectsServiceCredential({
        secretKey: stored.apiKey,
        baseUrl: stored.projectsApiUrl,
        tokenStore: createFileServiceTokenStore({
          homeDir,
          baseUrl: stored.projectsApiUrl,
          secretKey: stored.apiKey,
        }),
      }),
    }
  const connect = await readConnectAccessToken(homeDir).catch(() => null)
  const organizationId = connect?.session.organizationId
  if (!connect || !organizationId) return null
  return {
    baseUrl: connect.session.projectsApiUrl ?? connect.session.origin,
    organizationId,
    userId: connect.session.userId ?? null,
    credential: createConnectServiceCredential(() =>
      readConnectAccessToken(homeDir).then((read) => read?.accessToken ?? null)
    ),
  }
}

export type HeavyVerificationApi = {
  resolveRunId(executionId: string): Promise<string | null>
  createVerification(
    runId: string,
    input: CreateVerificationInput
  ): Promise<{ id: string } | null>
  updateVerification(
    checkId: string,
    input: UpdateVerificationInput
  ): Promise<boolean>
}

/** Verification API adapter for short-lived CLI checks; fails open to null/false. */
export function createDaemonVerificationApi(
  http: DaemonHttpApi
): HeavyVerificationApi {
  return {
    async resolveRunId(executionId) {
      try {
        const result = await http.sessionStatus(
          executionId,
          undefined,
          AbortSignal.timeout(READ_TIMEOUT_MS)
        )
        return result.error ? null : (result.data.runId ?? null)
      } catch {
        return null
      }
    },
    async createVerification(runId, input) {
      try {
        const result = await http.post<Verification>(
          DAEMON_ENDPOINTS.verificationsForRun(runId),
          input,
          AbortSignal.timeout(WRITE_TIMEOUT_MS)
        )
        if (result.error || !result.data?.id) return null
        return { id: result.data.id }
      } catch {
        return null
      }
    },
    async updateVerification(checkId, input) {
      try {
        const result = await http.patch<Verification>(
          DAEMON_ENDPOINTS.verification(checkId),
          input,
          AbortSignal.timeout(WRITE_TIMEOUT_MS)
        )
        return !result.error
      } catch {
        return false
      }
    },
  }
}

/** This bearer is optional, read only for fleet board and sent only to the configured HTTPS Projects origin. */
function releaseQueueReader(
  credentials: DaemonCredentials,
  env: NodeJS.ProcessEnv
) {
  const token = env.EIGHT76_PROJECTS_SESSION_TOKEN?.trim()
  if (!token) return undefined
  let url: URL
  try {
    url = new URL(credentials.baseUrl)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' || url.username || url.password)
    return undefined
  return createDaemonHttpApi({
    baseUrl: credentials.baseUrl,
    organizationId: credentials.organizationId,
    client: cliClientIdentity(),
    credential: {
      async headersFor() {
        return { data: { authorization: `Bearer ${token}` }, error: null }
      },
    },
    fetch: createRetryAfterFetch((input, init) =>
      globalThis.fetch(input, { ...init, redirect: 'error' })
    ),
  })
}

export async function resolveDaemonApi(
  homeDir: string
): Promise<DaemonApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  if (!credentials) return null
  const fetcher = retryRejectedServiceToken(
    credentials.credential,
    withSavedPerson(credentials.actorUserId, createRetryAfterFetch())
  )
  return credentials
    ? createDaemonApi(
        createDaemonHttpApi({
          ...credentials,
          client: cliClientIdentity(),
          fetch: fetcher,
        }),
        credentials.userId,
        {
          releaseQueueHttp: releaseQueueReader(credentials, process.env),
          launch: createLaunchProjectsClient(
            {
              baseUrl: credentials.baseUrl,
              organizationId: credentials.organizationId,
            },
            { credential: credentials.credential, fetch: fetcher }
          ),
        }
      )
    : null
}

export async function resolveVerificationApi(
  homeDir: string
): Promise<HeavyVerificationApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  return credentials
    ? createDaemonVerificationApi(
        createDaemonHttpApi({
          ...credentials,
          client: cliClientIdentity(),
          fetch: retryRejectedServiceToken(
            credentials.credential,
            withSavedPerson(credentials.actorUserId, createRetryAfterFetch())
          ),
        })
      )
    : null
}
