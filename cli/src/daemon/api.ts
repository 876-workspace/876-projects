import {
  createDaemonHttpApi,
  DAEMON_ENDPOINTS,
  type DaemonHttpApi,
} from '@876/projects/agent-daemon'
import {
  createProjectsServiceCredential,
  type AgentSession,
  type ExecutionReport,
} from '@876/projects'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import {
  createConnectServiceCredential,
  readConnectAccessToken,
  readCredentials,
} from '../integration/credentials.js'
import type { Delivery, QueuedOp } from './outbox.js'

const READ_TIMEOUT_MS = 3000
const WRITE_TIMEOUT_MS = 15_000

/** Errors worth retrying: no network, throttling and server faults. */
const TRANSIENT = /^(?:network\/|.*(?:internal|unavailable|timeout|rate))/

export type BriefScope = {
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
}

/** What the daemon needs from Projects. Reads fail open to null. */
export type DaemonApi = {
  session(executionId: string): Promise<AgentSession | null>
  reports(executionId: string): Promise<ExecutionReport[] | null>
  briefScope(briefId: string): Promise<BriefScope | null>
  deliver(op: QueuedOp): Promise<Delivery>
}

export function createDaemonApi(http: DaemonHttpApi): DaemonApi {
  const read = () => AbortSignal.timeout(READ_TIMEOUT_MS)
  return {
    async session(executionId) {
      return (await http.session(executionId, read())).data
    },
    async reports(executionId) {
      return (await http.reports(executionId, read())).data?.data ?? null
    },
    async briefScope(briefId) {
      return (await http.brief(briefId, read())).data
    },
    async deliver(op) {
      const path =
        op.kind === 'bind'
          ? DAEMON_ENDPOINTS.bind(op.executionId)
          : op.kind === 'runtime-update'
            ? DAEMON_ENDPOINTS.runtimeUpdate(op.executionId)
            : op.kind === 'report'
              ? DAEMON_ENDPOINTS.report(op.executionId)
              : DAEMON_ENDPOINTS.endSession(op.executionId)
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
    credential: createConnectServiceCredential(() =>
      readConnectAccessToken(homeDir).then((read) => read?.accessToken ?? null)
    ),
  }
}

export async function resolveDaemonApi(
  homeDir: string
): Promise<DaemonApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  return credentials ? createDaemonApi(createDaemonHttpApi(credentials)) : null
}
