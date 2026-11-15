import {
  createDaemonHttpApi,
  DAEMON_ENDPOINTS,
  type DaemonHttpApi,
} from '@876/projects/agent-daemon'
import {
  createProjectsServiceCredential,
  type AgentSession,
  type ExecutionReport,
  type RuntimeCapabilities,
  type EnrollMachine,
  type MachineEnrollment,
  type MachineHeartbeat,
} from '@876/projects'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import {
  createConnectServiceCredential,
  readConnectAccessToken,
  readCredentials,
} from '../integration/credentials.js'
import {
  createLaunchProjectsClient,
  type LaunchProjectsClient,
  type LaunchResult,
} from '../projects.js'
import type { Delivery, QueuedOp } from './outbox.js'
import {
  ObserverTokens,
  type ObserverCredential,
} from './taps/observer-tokens.js'

const READ_TIMEOUT_MS = 3000
const WRITE_TIMEOUT_MS = 15_000
const OBSERVER_TOKEN_TTL_SECONDS = 6 * 3600
const OBSERVER_TOKEN_REFRESH_MARGIN_SECONDS = 5 * 60

/** Errors worth retrying: no network, throttling and server faults. */
const TRANSIENT = /^(?:network\/|.*(?:internal|unavailable|timeout|rate))/

/** A command the hosted command channel sends to this daemon's host. */
export type DaemonCommand = {
  id: string
  kind: 'resume'
  executionId: string
}

export type BriefScope = {
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
}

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
  }>
  drainMachine?(machine: string, draining: boolean): Promise<boolean>
  activity?(executionId: string, text: string, running: boolean): Promise<void>
  session(executionId: string): Promise<AgentSession | null>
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
  preferences?(
    projectId: string,
    keys: string[]
  ): Promise<Array<{ key: string; value: unknown }> | null>
  /** The effective `usage.tracking` for the person running the daemon; false when unknown. */
  usageTrackingEnabled?(projectId: string): Promise<boolean>
}

export type RuntimeDeliveryClient = Pick<
  LaunchProjectsClient,
  'mintObserverCredential' | 'ingestRuntimeEvents'
>

export type CreateDaemonApiOptions = {
  launch?: RuntimeDeliveryClient
  tokens?: ObserverTokens
  /** Unix epoch seconds clock; defaults to current wall time in seconds. */
  nowSeconds?: () => number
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

function classifyMintFailure(result: {
  error: string | null
  status?: number
}): Delivery {
  const message = oneLine(
    result.error ?? 'Failed to mint observer credential.'
  )
  const status = result.status
  const permanentCode =
    /code:\s*projects\/(?:runtime-observer-not-found|runtime-credential-invalid|not-found|forbidden|unauthorized)\b/i.test(
      message
    )
  const retry =
    status !== undefined && status >= 400 && status < 500
      ? false
      : !permanentCode
  return { ok: false, retry, message }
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
    { cred: ObserverCredential; failure: null } | { cred: null; failure: Delivery }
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
  const retry = status === undefined || status === 0 || status >= 500
  return {
    ok: false,
    retry,
    message: oneLine(res.error),
  }
}

/** `userId` is the person this daemon runs for; their personal setting applies. */
export function createDaemonApi(
  http: DaemonHttpApi,
  userId: string | null = null,
  options: CreateDaemonApiOptions = {}
): DaemonApi {
  const read = () => AbortSignal.timeout(READ_TIMEOUT_MS)
  const tokens = options.tokens ?? new ObserverTokens()
  const nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000))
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
      const result = await http.post<{
        draining: boolean
        repositories: { id: string; url: string | null }[]
      }>(
        `/delivery/machines/${encodeURIComponent(machineId)}/heartbeat`,
        body,
        AbortSignal.timeout(WRITE_TIMEOUT_MS),
        { 'x-876-machine-token': credential }
      )
      if (result.error)
        throw new Error(`Machine heartbeat: ${result.error.message}`)
      return result.data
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
    async activity(executionId, text, running) {
      await http.post(`/delivery/agent-sessions/${encodeURIComponent(executionId)}/update`, {
        activity: { text, kind: running ? 'running' : 'waiting', source: 'harness', at: Math.floor(Date.now() / 1000) },
      }, AbortSignal.timeout(WRITE_TIMEOUT_MS))
    },
    async session(executionId) {
      return (await http.session(executionId, read())).data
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
      const result = await http.get<{ data: DaemonCommand[] }>(
        `/delivery/daemon/commands?machineId=${encodeURIComponent(machineId)}`,
        signal
      )
      return result.data?.data ?? null
    },
    async ackCommand(commandId) {
      const result = await http.post(
        `/delivery/daemon/commands/${encodeURIComponent(commandId)}/ack`,
        {},
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
      )
      return !result.error
    },
    async preferences(projectId, keys) {
      const query = `projectId=${encodeURIComponent(projectId)}&keys=${encodeURIComponent(keys.join(','))}`
      const result = await http.get<Array<{ key: string; value: unknown }>>(
        `/preferences?${query}`,
        read()
      )
      return result.data ?? null
    },
    async usageTrackingEnabled(projectId) {
      // Without a person the user-scope value cannot be resolved: fail closed.
      if (!userId) return false
      const query = `projectId=${encodeURIComponent(projectId)}&userId=${encodeURIComponent(userId)}&keys=usage.tracking`
      const result = await http.get<Array<{ key: string; value: unknown }>>(
        `/preferences?${query}`,
        read()
      )
      if (result.error || !result.data) return false
      const match = result.data.find((p) => p.key === 'usage.tracking')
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
      switch (op.kind) {
        case 'bind':
          path = DAEMON_ENDPOINTS.bind(op.executionId)
          break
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
        op.body,
        AbortSignal.timeout(WRITE_TIMEOUT_MS)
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
  }
}

export type DaemonCredentials = {
  baseUrl: string
  organizationId: string
  userId: string | null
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
      credential: createProjectsServiceCredential({
        secretKey: stored.apiKey,
        baseUrl: stored.projectsApiUrl,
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

export async function resolveDaemonApi(
  homeDir: string
): Promise<DaemonApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  return credentials
    ? createDaemonApi(createDaemonHttpApi(credentials), credentials.userId, {
        launch: createLaunchProjectsClient(
          {
            baseUrl: credentials.baseUrl,
            organizationId: credentials.organizationId,
          },
          { credential: credentials.credential }
        ),
      })
    : null
}
