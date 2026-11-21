import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { createProjectsServiceCredential } from '@876/projects'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import {
  DEFAULT_CLIENT_ID,
  discoverConnectEndpoints,
  refreshTokens,
} from './connect-oauth.js'

export const DEFAULT_API_URL = 'https://876-projects-api.vercel.app'
export const DEFAULT_PROJECTS_API_URL = 'https://876-projects-api.vercel.app'

export interface Credentials {
  version?: 1
  apiKey: string
  apiUrl: string
  projectsApiUrl: string
  organizationId: string
  userId: string
  projectKey?: string
}

/** Access + refresh tokens for one user on one device (never platform keys). */
export interface ConnectTokens {
  accessToken: string
  refreshToken?: string
  tokenType: string
  scope?: string
  /** Unix seconds at which the access token expires. */
  expiresAt: number
}

/** Everything `eight76 connect` learned about this device's session. */
export interface ConnectSession {
  /** Authorization server origin (the web app tenancy used in --url). */
  origin: string
  clientId?: string
  userId?: string
  deviceId?: string
  organizationId?: string
  organizationName?: string
  projectId?: string
  projectKey?: string
  projectsApiUrl?: string
  /** Cached token endpoint so refreshes survive discovery outages. */
  tokenEndpoint?: string
  /** Unix seconds when the session was created. */
  issuedAt: number
  tokens: ConnectTokens
}

/**
 * Credential file discriminator. Version 1 is the legacy flat platform-key
 * shape; version 2 adds the OAuth `connect` session. Legacy fields remain
 * present (duplicated) in version-2 files so pre-2.0 readers keep working.
 */
export interface CredentialFile {
  version: 1 | 2
  legacy: Credentials | null
  connect: ConnectSession | null
}

export function credentialsPath(homeDir: string): string {
  return join(homeDir, '.config', '876', 'credentials.json')
}

export async function readCredentials(
  homeDir: string
): Promise<Credentials | null> {
  try {
    const raw: unknown = JSON.parse(
      await readFile(credentialsPath(homeDir), 'utf8')
    )
    if (typeof raw !== 'object' || raw === null) return null
    const r = raw as Record<string, unknown>
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const apiKey = str(r.apiKey)
    const organizationId = str(r.organizationId)
    if (!apiKey || !organizationId) return null
    return {
      version: 1,
      apiKey,
      organizationId,
      apiUrl: str(r.apiUrl) || DEFAULT_API_URL,
      projectsApiUrl: str(r.projectsApiUrl) || DEFAULT_PROJECTS_API_URL,
      userId: str(r.userId),
      ...(str(r.projectKey) ? { projectKey: str(r.projectKey) } : {}),
    }
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (record: Record<string, unknown>, key: string) => {
  const value = record[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function parseConnectTokens(value: unknown): ConnectTokens | null {
  if (!isRecord(value)) return null
  const accessToken = str(value, 'accessToken')
  if (!accessToken) return null
  const expiresAt = value.expiresAt
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null
  return {
    accessToken,
    ...(str(value, 'refreshToken')
      ? { refreshToken: str(value, 'refreshToken') }
      : {}),
    tokenType: str(value, 'tokenType') ?? 'Bearer',
    ...(str(value, 'scope') ? { scope: str(value, 'scope') } : {}),
    expiresAt,
  }
}

function parseConnectSession(value: unknown): ConnectSession | null {
  if (!isRecord(value)) return null
  const origin = str(value, 'origin')
  const tokens = parseConnectTokens(value.tokens)
  if (!origin || !tokens) return null
  const issuedAtValue = value.issuedAt
  return {
    origin,
    tokens,
    ...(str(value, 'clientId') ? { clientId: str(value, 'clientId') } : {}),
    ...(str(value, 'userId') ? { userId: str(value, 'userId') } : {}),
    ...(str(value, 'deviceId') ? { deviceId: str(value, 'deviceId') } : {}),
    ...(str(value, 'organizationId')
      ? { organizationId: str(value, 'organizationId') }
      : {}),
    ...(str(value, 'organizationName')
      ? { organizationName: str(value, 'organizationName') }
      : {}),
    ...(str(value, 'projectId') ? { projectId: str(value, 'projectId') } : {}),
    ...(str(value, 'projectKey')
      ? { projectKey: str(value, 'projectKey') }
      : {}),
    ...(str(value, 'projectsApiUrl')
      ? { projectsApiUrl: str(value, 'projectsApiUrl') }
      : {}),
    ...(str(value, 'tokenEndpoint')
      ? { tokenEndpoint: str(value, 'tokenEndpoint') }
      : {}),
    issuedAt:
      typeof issuedAtValue === 'number' && Number.isFinite(issuedAtValue)
        ? issuedAtValue
        : 0,
  }
}

/**
 * Version-aware read. Returns the file's legacy and/or connect parts so both
 * credential generations keep coexisting in one file.
 */
export async function readCredentialsFile(
  homeDir: string
): Promise<CredentialFile | null> {
  try {
    const raw: unknown = JSON.parse(
      await readFile(credentialsPath(homeDir), 'utf8')
    )
    if (!isRecord(raw)) return null
    const legacy = await readCredentials(homeDir)
    const version = raw.version === 2 ? 2 : 1
    const connect = version === 2 ? parseConnectSession(raw.connect) : null
    return { version, legacy, connect }
  } catch {
    return null
  }
}

export async function writeCredentials(
  homeDir: string,
  credentials: Credentials
): Promise<string> {
  const path = credentialsPath(homeDir)
  const connect = (await readCredentialsFile(homeDir))?.connect
  await mkdir(dirname(path), { recursive: true })
  await writeFile(
    path,
    `${JSON.stringify({ ...credentials, ...(connect ? { version: 2, connect } : { version: 1 }) }, null, 2)}\n`,
    {
      mode: 0o600,
    }
  )
  await chmod(path, 0o600)
  return path
}

/**
 * Writes the OAuth connect session (version 2). Any pre-existing legacy
 * platform-key fields are carried forward verbatim, so an environment that
 * still relies on `eight76 login` keeps working and both shapes coexist.
 */
export async function writeConnectCredentials(
  homeDir: string,
  session: ConnectSession
): Promise<string> {
  const path = credentialsPath(homeDir)
  await mkdir(dirname(path), { recursive: true })
  const existing: unknown = await (async () => {
    try {
      return JSON.parse(await readFile(path, 'utf8'))
    } catch {
      return null
    }
  })()
  const legacy = await readCredentials(homeDir)
  const legacyFields =
    isRecord(existing) && existing.version !== 2
      ? existing
      : legacy
        ? { ...legacy, version: 1 }
        : null
  const content: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(legacyFields ?? {}))
    content[key] = value
  content.version = 2
  content.connect = { ...session, tokens: { ...session.tokens } }
  await writeFile(path, `${JSON.stringify(content, null, 2)}\n`, {
    mode: 0o600,
  })
  await chmod(path, 0o600)
  return path
}

export interface ConnectAccessTokenOptions {
  fetch?: typeof fetch
  /** Seconds clock returning epoch seconds. */
  now?: () => number
  /** Refresh when the access token expires within this window. */
  minTtlSeconds?: number
}

export interface ConnectAccessToken {
  session: ConnectSession
  accessToken: string
}

/**
 * Token refresh helper for MCP and hook credential reads. Loads the connect
 * session, refreshes it when the access token is expired or near expiry, and
 * persists the rotated tokens (re-ensuring 0600). Returns null when there is
 * no session or a refresh fails.
 */
export async function readConnectAccessToken(
  homeDir: string,
  options: ConnectAccessTokenOptions = {}
): Promise<ConnectAccessToken | null> {
  const session = (await readCredentialsFile(homeDir))?.connect
  if (!session) return null
  const now = options.now ?? (() => Math.floor(Date.now() / 1000))
  const minTtl = options.minTtlSeconds ?? 60
  if (session.tokens.expiresAt - now() >= minTtl)
    return { session, accessToken: session.tokens.accessToken }
  if (!session.tokens.refreshToken) return null
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
  try {
    const tokenEndpoint = session.tokenEndpoint
      ? { tokenEndpoint: session.tokenEndpoint }
      : (await discoverConnectEndpoints(session.origin, fetchImpl)).endpoints
    const tokenSet = await refreshTokens(
      {
        endpoints: tokenEndpoint,
        clientId: session.clientId ?? DEFAULT_CLIENT_ID,
        refreshToken: session.tokens.refreshToken,
        ...(session.tokens.scope ? { scope: session.tokens.scope } : {}),
      },
      fetchImpl,
      () => now() * 1000
    )
    const refreshed: ConnectSession = {
      ...session,
      tokens: {
        ...session.tokens,
        accessToken: tokenSet.accessToken,
        ...(tokenSet.refreshToken
          ? { refreshToken: tokenSet.refreshToken }
          : {}),
        expiresAt: tokenSet.expiresAt,
      },
    }
    await writeConnectCredentials(homeDir, refreshed)
    return { session: refreshed, accessToken: tokenSet.accessToken }
  } catch {
    return null
  }
}

/** Validate a platform key by performing the service-token exchange. */
export async function validatePlatformKey(
  input: {
    apiKey: string
    apiUrl: string
    projectsApiUrl?: string
    organizationId: string
  },
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.apiKey.startsWith('876_sk_'))
    return { ok: false, error: 'expected a platform key starting with 876_sk_' }
  try {
    const credential = createProjectsServiceCredential({
      secretKey: input.apiKey,
      baseUrl: input.projectsApiUrl ?? input.apiUrl,
      fetch: fetchImpl,
    })
    const result = await credential.headersFor('projects', {
      organizationId: input.organizationId,
    })
    if (result.error || !result.data)
      return {
        ok: false,
        error: result.error?.message ?? 'token exchange failed',
      }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'token exchange failed',
    }
  }
}

/** Rejection shape for connect sessions whose access token cannot be read. */
const CONNECT_CREDENTIAL_ERROR = {
  code: 'service-auth/credential-rejected',
  message: '876 connect session is missing or cannot be refreshed',
}

/** Credential carrying a per-user per-device connect access token. */
export function createConnectServiceCredential(
  release: () => Promise<string | null>
): ServiceCredential {
  return {
    async headersFor() {
      const token = await release()
      if (!token) return { data: null, error: { ...CONNECT_CREDENTIAL_ERROR } }
      return { data: { [SERVICE_TOKEN_HEADER]: token }, error: null }
    },
  }
}
