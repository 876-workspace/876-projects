import { projectsFetch } from '@876/projects/request-timeout'
import { createHash, randomBytes } from 'node:crypto'

import { normalizeT3Url, writeT3Token } from './t3-credentials.js'

const REDIRECT_URI = 'http://127.0.0.1/t3code-peer-link'

const base64url = (buffer: Buffer) => buffer.toString('base64url')

async function postJson(
  fetchImpl: typeof fetch,
  url: string,
  body: unknown
): Promise<Record<string, unknown>> {
  const response = await projectsFetch(fetchImpl)(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok)
    throw new Error(`${url} answered ${response.status}: ${text.slice(0, 200)}`)
  return JSON.parse(text) as Record<string, unknown>
}

/**
 * Non-interactive T3 pairing (D15): dynamic client registration, a
 * pairing-code authorization decision and the PKCE code exchange. Stores the
 * bearer token; T3 issues no refresh token, so expiry needs a new pairing.
 */
export async function connectT3(options: {
  homeDir: string
  environmentUrl: string
  pairingCode: string
  fetchImpl?: typeof fetch
  now?: () => number
}): Promise<{ expiresAt: number }> {
  const fetchImpl = options.fetchImpl ?? fetch
  const url = normalizeT3Url(options.environmentUrl)
  const resource = `${url}/mcp`
  const registered = await postJson(fetchImpl, `${url}/oauth/mcp/register`, {
    client_name: '876 Projects',
    redirect_uris: [REDIRECT_URI],
  })
  const clientId = String(registered.client_id ?? '')
  if (!clientId) throw new Error('T3 did not return a client_id.')

  const verifier = base64url(randomBytes(32))
  const state = base64url(randomBytes(16))
  const decision = await postJson(fetchImpl, `${url}/oauth/mcp/decision`, {
    authorization: {
      response_type: 'code',
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      code_challenge: base64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
      state,
      resource,
    },
    decision: {
      _tag: 'pairing-code',
      code: options.pairingCode,
      access: 'approval-required',
    },
  })
  const redirect = new URL(String(decision.redirectTo ?? ''))
  const code = redirect.searchParams.get('code')
  if (!code || redirect.searchParams.get('state') !== state)
    throw new Error('T3 did not approve the pairing code.')

  const token = await postJson(fetchImpl, `${url}/oauth/mcp/token`, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
    resource,
  })
  const accessToken = String(token.access_token ?? '')
  if (!accessToken) throw new Error('T3 did not return an access token.')
  const now = Math.floor((options.now?.() ?? Date.now()) / 1000)
  const expiresAt = now + Number(token.expires_in ?? 30 * 24 * 3600)
  await writeT3Token(options.homeDir, url, {
    accessToken,
    expiresAt,
    ...(typeof token.scope === 'string' ? { scope: token.scope } : {}),
  })
  return { expiresAt }
}
