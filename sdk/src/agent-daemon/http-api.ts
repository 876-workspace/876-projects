import { clientIdentityHeaders, type ClientIdentity } from '../client-compat.js'
import {
  isProjectsOutageStatus,
  projectsApiUnavailable,
} from '../api-availability.js'
import { DEFAULT_SDK_CLIENT } from '../runtime.js'
import { sendClientRequest } from '../http.js'
import {
  withProjectsDeadline,
  ProjectsApiTimeoutError,
} from '../request-timeout.js'
import type { ServiceCredential } from '../shared/core/service-auth/client.js'
import type { Brief } from '../types.js'
import type { ExecutionReport } from '../delivery-provenance-types.js'
import type {
  AgentSession,
  AgentSessionStatus,
} from '../types/agent-sessions.js'

/**
 * The few Projects calls the long-lived daemon makes. The full SDK client
 * builds every resource schema at import time and costs well over 100 MB of
 * resident memory, which an always-on process cannot afford, so the daemon
 * speaks to these endpoints directly. Responses are not schema-checked.
 */
export type DaemonHttpResult<T> =
  | { data: T; error: null }
  | { data: null; error: { code: string; message: string } }

export type DaemonHttpApi = {
  session(
    executionId: string,
    signal?: AbortSignal
  ): Promise<DaemonHttpResult<AgentSession>>
  /**
   * What a session is doing now, without its report, children or history. With
   * `known`, an unchanged session is answered with an empty 304 and `known` is
   * returned.
   */
  sessionStatus(
    executionId: string,
    known?: AgentSessionStatus,
    signal?: AbortSignal
  ): Promise<DaemonHttpResult<AgentSessionStatus>>
  reports(
    executionId: string,
    signal?: AbortSignal
  ): Promise<DaemonHttpResult<{ data: ExecutionReport[] }>>
  brief(briefId: string, signal?: AbortSignal): Promise<DaemonHttpResult<Brief>>
  get<T = unknown>(
    path: string,
    signal?: AbortSignal,
    headers?: Record<string, string>
  ): Promise<DaemonHttpResult<T>>
  post<T = unknown>(
    path: string,
    body: object,
    signal?: AbortSignal,
    headers?: Record<string, string>
  ): Promise<DaemonHttpResult<T>>
  patch<T = unknown>(
    path: string,
    body: object,
    signal?: AbortSignal,
    headers?: Record<string, string>
  ): Promise<DaemonHttpResult<T>>
}

export const DAEMON_ENDPOINTS = {
  commands: (machineId: string) =>
    `/delivery/daemon/commands?machineId=${encodeURIComponent(machineId)}`,
  submitCommand: () => '/delivery/daemon/commands',
  command: (commandId: string) =>
    `/delivery/daemon/commands/${encodeURIComponent(commandId)}`,
  commandAck: (commandId: string) =>
    `/delivery/daemon/commands/${encodeURIComponent(commandId)}/ack`,
  commandResult: (commandId: string) =>
    `/delivery/daemon/commands/${encodeURIComponent(commandId)}/result`,
  bind: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/runtime-binding`,
  runtimeUpdate: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/runtime-update`,
  report: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/reports`,
  endSession: (executionId: string) =>
    `/delivery/agent-sessions/${encodeURIComponent(executionId)}/end`,
  cancelExecution: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/cancel`,
  changes: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/changes`,
  usage: (executionId: string) =>
    `/delivery/executions/${encodeURIComponent(executionId)}/usage`,
  limits: () => `/delivery/limit-snapshots`,
  verificationsForRun: (runId: string) =>
    `/delivery/runs/${encodeURIComponent(runId)}/verifications`,
  verification: (checkId: string) =>
    `/delivery/verifications/${encodeURIComponent(checkId)}`,
  accounts: () => `/delivery/accounts`,
  account: (accountRef: string) =>
    `/delivery/accounts/${encodeURIComponent(accountRef)}`,
  accountInstances: () => `/delivery/account-instances`,
}

const OFFLINE = { code: 'network/offline', message: 'Projects is unreachable.' }

export function createDaemonHttpApi(options: {
  baseUrl: string
  organizationId: string
  credential: ServiceCredential
  fetch?: typeof fetch
  client?: ClientIdentity
}): DaemonHttpApi {
  const root = `/v1/organizations/${encodeURIComponent(options.organizationId)}`
  async function send<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body: object | undefined,
    signal: AbortSignal | undefined,
    additionalHeaders: Record<string, string> = {},
    known?: T
  ): Promise<DaemonHttpResult<T>> {
    try {
      return await withProjectsDeadline(
        method,
        `${root}${path}`,
        signal,
        (bounded) =>
          sendUnbounded<T>(
            method,
            path,
            body,
            bounded,
            additionalHeaders,
            known
          )
      )
    } catch (error) {
      const failure =
        error instanceof ProjectsApiTimeoutError
          ? { code: error.code, message: error.message }
          : OFFLINE
      return { data: null, error: failure }
    }
  }
  async function sendUnbounded<T>(
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    body: object | undefined,
    signal: AbortSignal | undefined,
    additionalHeaders: Record<string, string>,
    known: T | undefined
  ): Promise<DaemonHttpResult<T>> {
    const machineIngestion =
      method === 'POST' && /^\/delivery\/machines\/[^/]+\/heartbeat$/.test(path)
    const headers = machineIngestion
      ? { data: {}, error: null }
      : await options.credential.headersFor('projects')
    signal?.throwIfAborted()
    if (headers.error)
      return {
        data: null,
        error: { code: headers.error.code, message: headers.error.message },
      }
    const response = await sendClientRequest(
      {
        baseUrl: options.baseUrl,
        fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
      },
      {
        method,
        retry: false,
        path: `${root}${path}`,
        body,
        headers: {
          ...clientIdentityHeaders(options.client ?? DEFAULT_SDK_CLIENT),
          ...headers.data,
          ...additionalHeaders,
        },
        signal,
      }
    )
    if (response.networkError)
      return {
        data: null,
        error: response.timeout
          ? { code: response.timeout.code, message: response.timeout.message }
          : OFFLINE,
      }
    if (response.status === 304 && known !== undefined)
      return { data: known, error: null }
    const payload = response.payload as {
      data?: T
      error?: { code?: string; message?: string } | null
    } | null
    if (isProjectsOutageStatus(response.status, payload?.error?.code))
      return {
        data: null,
        error: projectsApiUnavailable(options.baseUrl, response.status),
      }
    if (payload?.error)
      return {
        data: null,
        error: {
          code: payload.error.code ?? 'projects/invalid-response',
          message: payload.error.message ?? 'Projects returned an error.',
        },
      }
    if (!response.ok || !payload || payload.data === undefined)
      return {
        data: null,
        error: {
          code: 'projects/invalid-response',
          message: 'Projects returned an unexpected response.',
        },
      }
    return { data: payload.data, error: null }
  }
  return {
    session: (id, signal) =>
      send(
        'GET',
        `/delivery/agent-sessions/${encodeURIComponent(id)}`,
        undefined,
        signal
      ),
    sessionStatus: (id, known, signal) =>
      send(
        'GET',
        `/delivery/agent-sessions/${encodeURIComponent(id)}?view=status`,
        undefined,
        signal,
        known ? { 'if-none-match': `"${known.revision}"` } : {},
        known
      ),
    reports: (id, signal) =>
      send('GET', DAEMON_ENDPOINTS.report(id), undefined, signal),
    brief: (id, signal) =>
      send(
        'GET',
        `/delivery/briefs/${encodeURIComponent(id)}`,
        undefined,
        signal
      ),
    get: (path, signal, headers) =>
      send('GET', path, undefined, signal, headers),
    post: (path, body, signal, headers) =>
      send('POST', path, body, signal, headers),
    patch: (path, body, signal, headers) =>
      send('PATCH', path, body, signal, headers),
  }
}
