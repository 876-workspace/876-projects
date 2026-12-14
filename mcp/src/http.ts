import { createMcpHandler, type McpServer } from '@modelcontextprotocol/server'

const READ = 'projects:read'
const WRITE = 'projects:write'
const SCOPES = [READ, WRITE]
const METADATA_ROOT = '/.well-known/oauth-protected-resource'
const MCP_PATH = '/mcp'
const MAX_BODY_BYTES = 256 * 1024
const DISCOVERY = new Set([
  'initialize',
  'notifications/initialized',
  'notifications/cancelled',
  'ping',
  'server/discover',
  'tools/list',
])
const READ_TOOLS = new Set(['projects_read', 'projects_describe'])

export type VerifiedMcpCaller = {
  subject: string
  organizationId: string
  issuer: string
  audience: string | readonly string[]
  expiresAt: number
  scopes: readonly string[]
}

export type RemoteMcpProvider = {
  /**
   * Hosted provider validates the JWT signature/JWKS and its issuer, audience
   * and expiration. Never return claims from a merely decoded token.
   */
  verifyBearer: (
    token: string,
    targets: { issuer: string; resource: string }
  ) => Promise<VerifiedMcpCaller | null>
  /** Applies the hosted assistant's operation and resource policy to this caller. */
  allowTool: (
    caller: VerifiedMcpCaller,
    call: { name: string; arguments: unknown }
  ) => Promise<boolean> | boolean
  /**
   * Build a fresh, caller-bound server over a scoped Projects client.
   * A stdio/operator credential must never be substituted for this identity.
   */
  createServer: (
    caller: VerifiedMcpCaller,
    bearer: string
  ) => McpServer | Promise<McpServer>
}

export type RemoteMcpOptions = {
  resourceUrl: string
  issuerUrl: string
  provider: RemoteMcpProvider
  allowedOrigins?: readonly string[]
  now?: () => number
}

function httpsIdentity(value: string, label: string) {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[\x21-\x7e]+$/.test(value)
  )
    throw new Error(
      `${label} must be an HTTPS URL without credentials, query or fragment.`
    )
  return url
}

function json(status: number, body: unknown, extra?: HeadersInit) {
  const headers = new Headers(extra)
  headers.set('Cache-Control', 'no-store')
  return Response.json(body, { status, headers })
}

function checkedCaller(
  candidate: VerifiedMcpCaller | null,
  issuer: string,
  resource: string,
  now: number
): candidate is VerifiedMcpCaller {
  return (
    !!candidate &&
    typeof candidate.subject === 'string' &&
    !!candidate.subject.trim() &&
    typeof candidate.organizationId === 'string' &&
    !!candidate.organizationId.trim() &&
    candidate.issuer === issuer &&
    (typeof candidate.audience === 'string'
      ? candidate.audience === resource
      : Array.isArray(candidate.audience) &&
        candidate.audience.includes(resource)) &&
    Number.isFinite(candidate.expiresAt) &&
    candidate.expiresAt > Math.floor(now / 1000) &&
    Array.isArray(candidate.scopes) &&
    candidate.scopes.every((scope) => typeof scope === 'string')
  )
}

type JsonMessage = { method: string; params?: unknown; id?: unknown }
function messageOf(value: unknown): JsonMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const object = value as {
    jsonrpc?: unknown
    method?: unknown
    params?: unknown
    id?: unknown
  }
  if (object.jsonrpc !== undefined && object.jsonrpc !== '2.0') return null
  return typeof object.method === 'string'
    ? { method: object.method, params: object.params, id: object.id }
    : null
}

function calledTool(params: unknown) {
  if (!params || typeof params !== 'object' || Array.isArray(params))
    return null
  const call = params as { name?: unknown; arguments?: unknown }
  return typeof call.name === 'string'
    ? { name: call.name, arguments: call.arguments }
    : null
}

async function boundedJson(
  request: Request
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const size = request.headers.get('content-length')
  if (size !== null && Number(size) > MAX_BODY_BYTES)
    return { ok: false, status: 413 }
  if (!request.body) return { ok: false, status: 400 }
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {})
        return { ok: false, status: 413 }
      }
      text += decoder.decode(value, { stream: true })
    }
    return { ok: true, value: JSON.parse(text + decoder.decode()) }
  } catch {
    return { ok: false, status: 400 }
  } finally {
    reader.releaseLock()
  }
}

export function createProjectsMcpHttpHandler(
  options: RemoteMcpOptions
): (request: Request) => Promise<Response> {
  const resource = httpsIdentity(options.resourceUrl, 'MCP resource')
  const issuer = options.issuerUrl
  httpsIdentity(issuer, 'OAuth issuer')
  if (resource.pathname !== MCP_PATH)
    throw new Error('MCP resource URL must end in /mcp.')
  const provider = options.provider
  if (
    !provider ||
    typeof provider.verifyBearer !== 'function' ||
    typeof provider.allowTool !== 'function' ||
    typeof provider.createServer !== 'function'
  )
    throw new Error(
      'MCP HTTP needs an explicit hosted verifier, tool policy and caller-bound server.'
    )
  const origins = new Set([
    resource.origin,
    ...(options.allowedOrigins ?? []).map(
      (value) => httpsIdentity(value, 'Allowed Origin').origin
    ),
  ])
  const metadata = new URL(`${METADATA_ROOT}${MCP_PATH}`, resource.origin).href
  const challenge = (
    status: 401 | 403,
    scope: string,
    error?: 'invalid_token' | 'insufficient_scope'
  ) =>
    json(
      status,
      { error: error ?? 'unauthorized' },
      {
        'WWW-Authenticate': `Bearer resource_metadata="${metadata}", scope="${scope}"${error ? `, error="${error}"` : ''}`,
      }
    )
  const invalidMessage = (status: 400 | 405, id: unknown = null) =>
    json(status, {
      jsonrpc: '2.0',
      id: typeof id === 'string' || typeof id === 'number' ? id : null,
      error: { code: -32600, message: 'Unsupported MCP request.' },
    })
  return async (request) => {
    const url = new URL(request.url)
    if (
      url.pathname === METADATA_ROOT ||
      url.pathname === `${METADATA_ROOT}${MCP_PATH}`
    ) {
      if (request.method !== 'GET' && request.method !== 'HEAD')
        return json(
          405,
          { error: 'method_not_allowed' },
          { Allow: 'GET, HEAD' }
        )
      const response = json(
        200,
        {
          resource: resource.href,
          authorization_servers: [issuer],
          scopes_supported: SCOPES,
          bearer_methods_supported: ['header'],
        },
        { 'Access-Control-Allow-Origin': '*' }
      )
      return request.method === 'HEAD'
        ? new Response(null, { headers: response.headers })
        : response
    }
    if (url.pathname !== MCP_PATH || url.search)
      return json(404, { error: 'not_found' })
    const origin = request.headers.get('origin')
    if (origin !== null && !origins.has(origin))
      return json(403, { error: 'origin_not_allowed' })
    const header = request.headers.get('authorization')
    if (!header) return challenge(401, SCOPES.join(' '))
    const match = /^Bearer ([A-Za-z0-9._~+\/=\-]{1,16384})$/i.exec(header)
    if (!match) return challenge(401, SCOPES.join(' '), 'invalid_token')
    const token = match[1]!
    let caller: VerifiedMcpCaller | null
    try {
      caller = await provider.verifyBearer(token, {
        issuer,
        resource: resource.href,
      })
    } catch {
      return json(503, { error: 'identity_unavailable' })
    }
    if (
      !checkedCaller(caller, issuer, resource.href, (options.now ?? Date.now)())
    )
      return challenge(401, SCOPES.join(' '), 'invalid_token')
    if (!caller.scopes.some((scope) => SCOPES.includes(scope)))
      return challenge(403, SCOPES.join(' '), 'insufficient_scope')
    if (request.method !== 'POST')
      return json(405, { error: 'method_not_allowed' }, { Allow: 'POST' })
    if (
      !/^application\/json(?:\s*;|$)/i.test(
        request.headers.get('content-type') ?? ''
      )
    )
      return json(415, { error: 'json_required' })
    const parsed = await boundedJson(request)
    if (!parsed.ok)
      return parsed.status === 413
        ? json(413, { error: 'request_too_large' })
        : invalidMessage(400)
    const message = messageOf(parsed.value)
    if (!message) return invalidMessage(400)
    if (message.method === 'tools/call') {
      const call = calledTool(message.params)
      if (!call) return invalidMessage(400, message.id)
      if (!(READ_TOOLS.has(call.name) || call.name === 'projects_write'))
        return json(403, { error: 'tool_not_available' })
      const requiredScope = READ_TOOLS.has(call.name) ? READ : WRITE
      if (!caller.scopes.includes(requiredScope))
        return challenge(403, requiredScope, 'insufficient_scope')
      try {
        if (!(await provider.allowTool(caller, call)))
          return json(403, { error: 'tool_not_available' })
      } catch {
        return json(503, { error: 'authorization_unavailable' })
      }
    } else if (!DISCOVERY.has(message.method)) {
      return invalidMessage(400, message.id)
    }

    // Each request gets a fresh closure and server. Only the trusted provider
    // receives the actual bearer; the request seen by MCP tools has no auth header.
    const handler = createMcpHandler(
      () => provider.createServer(caller, token),
      {
        responseMode: 'json',
        legacy: 'stateless',
        maxSubscriptions: 0,
      }
    )
    const headers = new Headers(request.headers)
    headers.delete('authorization')
    headers.delete('content-length')
    headers.delete('mcp-session-id')
    const sanitized = new Request(resource.href, {
      method: 'POST',
      headers,
      signal: request.signal,
    })
    let result: Response
    try {
      result = await handler.fetch(sanitized, { parsedBody: parsed.value })
    } catch {
      return json(503, { error: 'connector_unavailable' })
    }
    const outputHeaders = new Headers(result.headers)
    outputHeaders.delete('mcp-session-id')
    outputHeaders.set('Cache-Control', 'no-store')
    return new Response(result.body, {
      status: result.status,
      headers: outputHeaders,
    })
  }
}
