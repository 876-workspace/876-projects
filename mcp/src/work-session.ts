import { AsyncLocalStorage } from 'node:async_hooks'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'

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
    environmentSessionId()
  return identity
    ? sessionScope.run({ nativeId: identity, organizationId }, callback)
    : callback()
}

/** Claude Code exports CLAUDE_CODE_SESSION_ID to the MCP servers it spawns. */
function environmentSessionId(): string | null {
  return (
    process.env.CODEX_THREAD_ID ||
    process.env.CODEX_SESSION_ID ||
    process.env.CLAUDE_SESSION_ID ||
    process.env.CLAUDE_CODE_SESSION_ID ||
    process.env.MUSE_SESSION_ID ||
    null
  )
}

export function nativeWorkSessionKey(): string | null {
  return sessionScope.getStore()?.nativeId ?? environmentSessionId()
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
          'No native harness session identity is available for work authorization. Configure the MCP host to provide the current native session ID as CLAUDE_SESSION_ID, CLAUDE_CODE_SESSION_ID, CODEX_THREAD_ID, CODEX_SESSION_ID, or MUSE_SESSION_ID (Codex may instead supply request metadata threadId), then record explicit Issue authorization before retrying. An MCP agent session alone does not bind work authorization.',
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
