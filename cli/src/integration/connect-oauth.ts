import { projectsFetch } from '@876/projects/request-timeout'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

/**
 * Minimal OAuth 2.0 client for `eight76 connect`.
 *
 * Implements RFC 8414 metadata discovery, RFC 6749 authorization code + PKCE
 * (RFC 7636) against a localhost loopback callback (RFC 8252 §7.3), and the
 * RFC 8628 device authorization grant. This client never handles platform
 * keys: it only obtains per-user, per-device access and refresh tokens from
 * the active identity provider (Core for hosted, native for self-hosted).
 *
 * The flow needs no interactive stdin: every IO seam (browser opening,
 * waiting, polling delays, now) is injectable so tests drive it against a
 * fake authorization server.
 */

const DEFAULT_PAGE = `<!doctype html><html><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>876 Projects connected. You can close this tab.</p></body></html>`

export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

/**
 * Public native client used when the server does not advertise a specific
 * client id. Loopback redirects are exempt from exact-port matching
 * (RFC 8252 §7.3), so one static public client works on every device.
 */
export const DEFAULT_CLIENT_ID = 'projects-cli'

export interface ConnectEndpoints {
  authorizationEndpoint: string
  tokenEndpoint: string
  deviceAuthorizationEndpoint?: string
}

export interface ConnectDiscovery {
  endpoints: ConnectEndpoints
  /** Public native client id advertised by the server, if any. */
  clientId?: string
  /** Projects API origin advertised by the server, if any. */
  projectsApiUrl?: string
}

export interface ConnectContext {
  userId?: string
  organizationId?: string
  organizationName?: string
  projectId?: string
  projectKey?: string
  deviceId?: string
}

export interface TokenSet {
  accessToken: string
  refreshToken?: string
  tokenType: string
  scope?: string
  /** Unix seconds at which the access token expires. */
  expiresAt: number
  /** 876 extensions describing what the user consented to on /connect. */
  context: ConnectContext
}

export class ConnectError extends Error {
  readonly code: string
  readonly description?: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ConnectError'
    this.code = code
    this.description = message
  }
}

/** OAuth error surfaced from a token/device endpoint (codes per RFC 6749/8628). */
export class OAuthProtocolError extends ConnectError {
  constructor(code: string, description: string) {
    super(
      code,
      `authorization server rejected the request (${code}): ${description}`
    )
  }
}

export const isOAuthError = (error: unknown): error is OAuthProtocolError =>
  error instanceof OAuthProtocolError

export const isDevicePendingError = (error: unknown): boolean =>
  isOAuthError(error) &&
  (error.code === 'authorization_pending' || error.code === 'slow_down')

function normalizeOrigin(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(trimmed))
    throw new ConnectError(
      'bad-origin',
      `expected an http(s) origin (got ${origin.trim()})`
    )
  return trimmed
}

function absolute(base: string, maybeRelative: string): string {
  return new URL(maybeRelative, base).toString()
}

const isNonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

/** RFC 8414: integration endpoints live at the well-known path. */
export async function discoverConnectEndpoints(
  origin: string,
  fetchImpl: typeof fetch
): Promise<ConnectDiscovery> {
  const base = normalizeOrigin(origin)
  let response: Response
  try {
    response = await projectsFetch(fetchImpl)(`${base}/.well-known/oauth-authorization-server`)
  } catch (error) {
    throw new ConnectError(
      'discovery-failed',
      `no authorization server at ${base}: ${
        error instanceof Error ? error.message : 'network error'
      }`
    )
  }
  if (!response.ok)
    throw new ConnectError(
      'discovery-failed',
      `${base} does not advertise an authorization server (well-known responded ${response.status}); see eight76 login --org`
    )
  let metadata: unknown
  try {
    metadata = await response.json()
  } catch {
    throw new ConnectError('discovery-failed', 'metadata is not valid JSON')
  }

  const m = (metadata ?? {}) as Record<string, unknown>
  if (!isNonEmpty(m.authorization_endpoint) || !isNonEmpty(m.token_endpoint))
    throw new ConnectError(
      'discovery-failed',
      `metadata from ${base} is missing the authorization or token endpoint`
    )
  const endpoints: ConnectEndpoints = {
    authorizationEndpoint: absolute(base, m.authorization_endpoint),
    tokenEndpoint: absolute(base, m.token_endpoint),
    ...(isNonEmpty(m.device_authorization_endpoint)
      ? {
          deviceAuthorizationEndpoint: absolute(
            base,
            m.device_authorization_endpoint
          ),
        }
      : {}),
  }
  return {
    endpoints,
    ...(isNonEmpty(m.projects_api_url) ? { projectsApiUrl: m.projects_api_url } : {}),
    ...(isNonEmpty(m.client_id) ? { clientId: m.client_id } : {}),
  }
}

export function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

/** Non-guessable state the authorization callback must return (RFC 6749 §CSRF). */
export const randomState = (): string => base64url(randomBytes(24))

export interface PkcePair {
  verifier: string
  challenge: string
}

/** RFC 7636 S256 proof key: code_challenge = BASE64URL(SHA256(verifier)). */
export function createPkcePair(): PkcePair {
  const verifier = base64url(randomBytes(32))
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

export interface AuthorizationUrlInput {
  endpoints: Pick<ConnectEndpoints, 'authorizationEndpoint'>
  clientId: string
  redirectUri: string
  state: string
  /** S256 code challenge (base64url(SHA256(verifier))). */
  challenge: string
  scope?: string
}

/** RFC 8252 authorization URL with PKCE S256. */
export function authorizationUrl(input: AuthorizationUrlInput): string {
  const url = new URL(input.endpoints.authorizationEndpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  url.searchParams.set('state', input.state)
  url.searchParams.set('code_challenge', input.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (input.scope?.trim()) url.searchParams.set('scope', input.scope.trim())
  return url.toString()
}

async function postForm(
  url: string,
  body: Record<string, string>,
  fetchImpl: typeof fetch
): Promise<Record<string, unknown>> {
  let response: Response
  try {
    response = await projectsFetch(fetchImpl)(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    })
  } catch (error) {
    throw new ConnectError(
      'network',
      `token endpoint unreachable: ${
        error instanceof Error ? error.message : 'network error'
      }`
    )
  }
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ConnectError(
      'protocol',
      `token endpoint returned HTTP ${response.status} with a non-JSON body`
    )
  }
  const p = (payload ?? {}) as Record<string, unknown>
  if (!response.ok) {
    const code = isNonEmpty(p.error) ? p.error : `http_${response.status}`
    throw new OAuthProtocolError(
      code,
      isNonEmpty(p.error_description) ? p.error_description : code
    )
  }
  return p
}

function parseTokenPayload(payload: Record<string, unknown>, now: number): TokenSet {
  const accessToken = isNonEmpty(payload.access_token) ? payload.access_token : ''
  if (!accessToken)
    throw new ConnectError('protocol', 'token response has no access_token')
  const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : 0
  if (expiresIn <= 0)
    throw new ConnectError('protocol', 'token response has no usable expires_in')
  const str = (key: string) =>
    isNonEmpty(payload[key]) ? (payload[key] as string).trim() : undefined
  return {
    accessToken,
    ...(isNonEmpty(payload.refresh_token) ? { refreshToken: str('refresh_token') } : {}),
    tokenType: str('token_type') ?? 'Bearer',
    ...(isNonEmpty(payload.scope) ? { scope: str('scope') } : {}),
    expiresAt: Math.floor(now / 1000) + expiresIn,
    context: {
      ...(str('user_id') ? { userId: str('user_id') } : {}),
      ...(str('organization_id') ? { organizationId: str('organization_id') } : {}),
      ...(str('organization_name')
        ? { organizationName: str('organization_name') }
        : {}),
      ...(str('project_id') ? { projectId: str('project_id') } : {}),
      ...(str('project_key') ? { projectKey: str('project_key') } : {}),
      ...(str('device_id') ? { deviceId: str('device_id') } : {}),
    },
  }
}

export interface AuthorizationCodeExchangeInput {
  endpoints: Pick<ConnectEndpoints, 'tokenEndpoint'>
  clientId: string
  code: string
  codeVerifier: string
  redirectUri: string
}

export async function exchangeAuthorizationCode(
  input: AuthorizationCodeExchangeInput,
  fetchImpl: typeof fetch,
  now: () => number = () => Date.now()
): Promise<TokenSet> {
  const payload = await postForm(
    input.endpoints.tokenEndpoint,
    {
      grant_type: 'authorization_code',
      client_id: input.clientId,
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    },
    fetchImpl
  )
  return parseTokenPayload(payload, now())
}

export interface RefreshTokenInput {
  endpoints: Pick<ConnectEndpoints, 'tokenEndpoint'>
  clientId: string
  refreshToken: string
  scope?: string
}

export async function refreshTokens(
  input: RefreshTokenInput,
  fetchImpl: typeof fetch,
  now: () => number = () => Date.now()
): Promise<TokenSet> {
  const payload = await postForm(
    input.endpoints.tokenEndpoint,
    {
      grant_type: 'refresh_token',
      client_id: input.clientId,
      refresh_token: input.refreshToken,
      ...(input.scope?.trim() ? { scope: input.scope.trim() } : {}),
    },
    fetchImpl
  )
  return parseTokenPayload(payload, now())
}

export interface DeviceAuthorization {
  deviceCode: string
  userCode: string
  verificationUri: string
  verificationUriComplete?: string
  /** Seconds between polls (from expires_in fields in seconds; see RFC 8628). */
  intervalMs: number
  /** Unix ms after which the device grant expires outright. */
  expiresAtMs: number
}

export interface DeviceAuthorizationInput {
  endpoints: Pick<ConnectEndpoints, 'deviceAuthorizationEndpoint'>
  clientId: string
  scope?: string
}

export async function requestDeviceAuthorization(
  input: DeviceAuthorizationInput,
  fetchImpl: typeof fetch,
  now: () => number = () => Date.now()
): Promise<DeviceAuthorization> {
  if (!input.endpoints.deviceAuthorizationEndpoint)
    throw new ConnectError(
      'device-unsupported',
      'the authorization server does not offer device authorization; on a headless machine fall back to eight76 login --org'
    )
  const payload = await postForm(
    input.endpoints.deviceAuthorizationEndpoint,
    {
      response_type: 'device_code',
      client_id: input.clientId,
      ...(input.scope?.trim() ? { scope: input.scope.trim() } : {}),
    },
    fetchImpl
  )
  if (!isNonEmpty(payload.device_code) || !isNonEmpty(payload.user_code) || !isNonEmpty(payload.verification_uri))
    throw new ConnectError(
      'protocol',
      'device authorization response is missing device_code, user_code or verification_uri'
    )
  const interval =
    typeof payload.interval === 'number' && payload.interval > 0
      ? payload.interval
      : 5
  const expiresIn =
    typeof payload.expires_in === 'number' && payload.expires_in > 0
      ? payload.expires_in
      : 600
  return {
    deviceCode: payload.device_code as string,
    userCode: payload.user_code as string,
    verificationUri: payload.verification_uri as string,
    ...(isNonEmpty(payload.verification_uri_complete)
      ? {
          verificationUriComplete: payload.verification_uri_complete as string,
        }
      : {}),
    intervalMs: interval * 1000,
    expiresAtMs: now() + expiresIn * 1000,
  }
}

export const POLL_DELAY = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export interface DevicePollingInput {
  endpoints: Pick<ConnectEndpoints, 'tokenEndpoint'>
  clientId: string
  deviceCode: string
  intervalMs: number
  expiresAtMs: number
}

export interface DevicePollingOptions {
  fetchImpl: typeof fetch
  now?: () => number
  /** Awaitable delay between polls; injectable so tests never sleep. */
  delay?: (ms: number) => Promise<void>
  /** Added per slow_down per RFC 8628 §3.5; overridable for fast tests. */
  slowDownPenaltyMs?: number
}

/**
 * Polls the token endpoint until consent completes. Honors
 * authorization_pending, slow_down (interval grows by the penalty), and
 * expires its grant after expires_in.
 */
export async function pollDeviceAuthorization(
  input: DevicePollingInput,
  options: Omit<DevicePollingOptions, 'fetchImpl'> & { fetchImpl: typeof fetch }
): Promise<TokenSet> {
  const fetchImpl = options.fetchImpl
  const now = options.now ?? (() => Date.now())
  const delay = options.delay ?? POLL_DELAY
  const penalty = options.slowDownPenaltyMs ?? 5000
  let interval = input.intervalMs
  for (;;) {
    try {
      const payload = await postForm(
        input.endpoints.tokenEndpoint,
        {
          grant_type: DEVICE_GRANT,
          client_id: input.clientId,
          device_code: input.deviceCode,
        },
        fetchImpl
      )
      return parseTokenPayload(payload, now())
    } catch (error) {
      const code = error instanceof OAuthProtocolError ? error.code : undefined
      if (code === 'authorization_pending' || code === 'slow_down') {
        if (now() > input.expiresAtMs)
          throw new OAuthProtocolError(
            'expired_token',
            'device grant expired before the user approved it'
          )
        if (code === 'slow_down') interval += penalty
        await delay(interval)
        continue
      }
      if (error instanceof ConnectError && (error.code === 'protocol' || error.code === 'network')) {
        // Non-OAuth transport problems still respect expiry before giving up.
        if (now() > input.expiresAtMs)
          throw new OAuthProtocolError(
            'expired_token',
            'device grant expired before the user approved it'
          )
        await delay(interval)
        continue
      }
      throw error as OAuthProtocolError
    }
  }
}

export interface LoopbackCallbackServer {
  port: number
  redirectUri: string
  /** Resolves with the authorization response, or rejects on error/mismatch. */
  waitFor(
    expectedState: string,
    timeoutMs: number
  ): Promise<{ code: string; state: string }>
  close(): Promise<void>
}

type CallbackOutcome = { code: string; state: string } | Error

/**
 * RFC 8252 §7.3 loopback redirect receiver. Binds to 127.0.0.1 on a random
 * port and accepts exactly one callback request.
 */
export function startLoopbackCallbackServer(
  page = DEFAULT_PAGE
): Promise<LoopbackCallbackServer> {
  const http = createServer((request, response) => {
    const current = waiter
    if (!current) {
      response.statusCode = 503
      response.end('876 is waiting for authorization to start')
      return
    }
    const url = new URL(request.url ?? '/', 'http://127.0.0.1/')
    const stop = (status: number, outcome: CallbackOutcome) => {
      waiter = null
      response.statusCode = status
      response.setHeader('content-type', 'text/html; charset=utf-8')
      response.end(bodyFor(status, outcome))
      current(outcome)
      void http.close()
    }
    const error = url.searchParams.get('error')
    if (error)
      return stop(
        400,
        new OAuthProtocolError(
          error,
          url.searchParams.get('error_description') ?? error
        )
      )
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (!code || !state)
      return stop(
        400,
        new ConnectError('callback-malformed', 'callback did not carry a code')
      )
    return stop(200, { code, state })
  })
  const bodyFor = (status: number, outcome: CallbackOutcome): string => {
    if (status === 200) return page
    const description =
      outcome instanceof Error
        ? outcome.message
        : 'malformed callback request'
    return `<!doctype html><html><body style="font-family:system-ui"><h1>Authorization failed</h1><p>${description}</p></body></html>`
  }
  let waiter: ((outcome: CallbackOutcome) => void) | null = null
  return new Promise((resolve, reject) => {
    http.once('error', reject)
    http.listen({ port: 0, host: '127.0.0.1' }, () => {
      const address = http.address()
      if (!address || typeof address === 'string') {
        reject(new ConnectError('loopback', 'could not bind a loopback callback port'))
        return
      }
      const waitFor = (
        expectedState: string,
        timeoutMs: number
      ): Promise<{ code: string; state: string }> =>
        new Promise((res, rej) => {
          const timer = setTimeout(() => {
            waiter = null
            void http.close()
            rej(
              new ConnectError(
                'callback-timeout',
                'timed out waiting for the browser callback'
              )
            )
          }, timeoutMs)
          waiter = (outcome) => {
            clearTimeout(timer)
            if (outcome instanceof Error) rej(outcome)
            else if (outcome.state !== expectedState)
              rej(
                new ConnectError(
                  'state-mismatch',
                  'authorization callback state mismatch; refusing the token exchange'
                )
              )
            else res(outcome)
          }
        })
      resolve({
        port: address.port,
        redirectUri: `http://127.0.0.1:${address.port}/callback`,
        waitFor,
        close: () =>
          new Promise<void>((done) => {
            http.close(() => done())
          }),
      })
    })
  })
}

/** Deterministic loopback-URL builder for tests and callers that manage IO. */
export function loopbackRedirectUri(port: number): string {
  return `http://127.0.0.1:${port}/callback`
}
