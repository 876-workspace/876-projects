import { AsyncLocalStorage } from 'node:async_hooks'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import { checkLiveEligibility } from '@876/projects/contracts'

const sessionScope = new AsyncLocalStorage<{
  nativeId: string
  organizationId?: string
}>()

/** Transport identity is supplied by the MCP host, never tool arguments. */
export function withWorkSession<T>(
  extra: unknown,
  callback: () => T,
  organizationId?: string
): T {
  const request =
    extra && typeof extra === 'object' && 'mcpReq' in extra
      ? extra.mcpReq
      : null
  const meta =
    request && typeof request === 'object' && '_meta' in request
      ? request._meta
      : null
  const threadId =
    meta && typeof meta === 'object' && 'threadId' in meta
      ? meta.threadId
      : null
  // Codex app-server shares MCP processes across threads. Its per-request
  // identity must take precedence over process-wide environment defaults.
  const identity =
    (typeof threadId === 'string' ? threadId.trim() || null : null) ??
    process.env.CODEX_THREAD_ID ??
    process.env.CODEX_SESSION_ID ??
    process.env.CLAUDE_SESSION_ID ??
    process.env.MUSE_SESSION_ID ??
    null
  return identity
    ? sessionScope.run({ nativeId: identity, organizationId }, callback)
    : callback()
}

export function nativeWorkSessionKey(): string | null {
  return (
    sessionScope.getStore()?.nativeId ??
    process.env.CODEX_THREAD_ID ??
    process.env.CODEX_SESSION_ID ??
    process.env.CLAUDE_SESSION_ID ??
    process.env.MUSE_SESSION_ID ??
    null
  )
}

export function guidanceSessionKey(): string | null {
  const nativeId = nativeWorkSessionKey()
  return nativeId
    ? `${sessionScope.getStore()?.organizationId ?? 'local'}:${nativeId}`
    : null
}

export async function resolveWorkSession(
  client: ProjectsOperatorClient,
  config: Config,
  projectId: string
) {
  const nativeId = nativeWorkSessionKey()
  if (!nativeId)
    return {
      data: null,
      error: {
        code: 'projects/authorization-context-unavailable',
        message:
          'The MCP host must bind a native session identity before work mutations.',
      },
    }
  const result = await client.delivery.sessions.createOrResume(
    config.organizationId,
    {
      projectId,
      sourceRef: `work-authorization:${nativeId}:${projectId}`,
      externalSessionId: nativeId,
      clientName: '876-projects-mcp',
      userId: config.defaultUserId ?? null,
    }
  )
  return result
}

export async function admitStartedSession(
  client: ProjectsOperatorClient,
  config: Config,
  sessionId: string,
  issueId: string
) {
  const session = await client.delivery.sessions.retrieve(
    config.organizationId,
    sessionId
  )
  if (session.error) return session.error
  if (
    !session.data.externalSessionId ||
    session.data.externalSessionId !== nativeWorkSessionKey() ||
    !session.data.harnessKey
  )
    return {
      code: 'projects/authorization-context-unavailable',
      message:
        'Native session identity is unavailable for immediate admission.',
    }
  const authorization = await client.delivery.sessions.currentAuthorization(
    config.organizationId,
    sessionId,
    issueId
  )
  if (authorization.error) return authorization.error
  const eligibility = checkLiveEligibility(authorization.data.permission)
  // Implementation admission is completed when its real Execution binds.
  if (!eligibility.eligible || eligibility.requiresRun) return null
  const observer = await client.runtime.registerObserver(
    config.organizationId,
    {
      projectId: session.data.projectId,
      externalSessionId: session.data.externalSessionId,
      harnessKey: session.data.harnessKey,
      harnessVersion: session.data.harnessVersion,
      adapterInstanceId: `session:${sessionId}`,
      harnessSessionId: sessionId,
      issueId,
    }
  )
  return observer.error
}
