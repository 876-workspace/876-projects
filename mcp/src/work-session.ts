import { AsyncLocalStorage } from 'node:async_hooks'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'

export type ClientInfo = {
  name: string
  version?: string
}

const sessionScope = new AsyncLocalStorage<{
  nativeId: string
  organizationId?: string
}>()
const requestClientInfoStorage = new AsyncLocalStorage<ClientInfo | null>()

function clientInfoFromExtra(extra: unknown): ClientInfo | null {
  if (!extra || typeof extra !== 'object' || !('mcpReq' in extra)) return null
  const request = extra.mcpReq
  if (!request || typeof request !== 'object' || !('envelope' in request))
    return null
  const envelope = request.envelope
  if (!envelope || typeof envelope !== 'object') return null
  const info = (envelope as Record<string, unknown>)[
    'io.modelcontextprotocol/clientInfo'
  ]
  if (!info || typeof info !== 'object') return null
  const name =
    'name' in info && typeof info.name === 'string' ? info.name.trim() : ''
  if (!name) return null
  const version =
    'version' in info && typeof info.version === 'string'
      ? info.version.trim() || undefined
      : undefined
  return version ? { name, version } : { name }
}

/** Per-request client info supplied by modern MCP transport envelopes. */
export function requestClientInfo(): ClientInfo | undefined {
  return requestClientInfoStorage.getStore() ?? undefined
}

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
  const clientInfo = clientInfoFromExtra(extra)
  const run = () =>
    clientInfo ? requestClientInfoStorage.run(clientInfo, callback) : callback()
  return identity
    ? sessionScope.run({ nativeId: identity, organizationId }, run)
    : run()
}

/** Claude Code exports CLAUDE_CODE_SESSION_ID to the MCP servers it spawns. */
function environmentSessionId(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return (
    env.CODEX_THREAD_ID ||
    env.CODEX_SESSION_ID ||
    env.CLAUDE_SESSION_ID ||
    env.CLAUDE_CODE_SESSION_ID ||
    env.MUSE_SESSION_ID ||
    null
  )
}

export function nativeWorkSessionKey(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return sessionScope.getStore()?.nativeId ?? environmentSessionId(env)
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
