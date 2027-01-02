import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { createProjectsServiceCredential } from '@876/projects'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { DEFAULT_PROJECTS_API_ORIGIN } from '@876/projects/shared/projects-origins'

import {
  DEFAULT_CLIENT_ID,
  discoverConnectEndpoints,
  refreshTokens,
} from './connect-oauth.js'

export const DEFAULT_API_URL = DEFAULT_PROJECTS_API_ORIGIN
export const DEFAULT_PROJECTS_API_URL = DEFAULT_PROJECTS_API_ORIGIN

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
  active: 'login' | 'connect' | null
}

export function credentialsPath(homeDir: string): string {
  return join(homeDir, '.config', '876', 'credentials.json')
}

export async function readCredentials(
  homeDir: string
): Promise<Credentials | null> {
  return (await readCredentialsFile(homeDir))?.legacy ?? null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (record: Record<string, unknown>, key: string) => {
  const value = record[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function parseLegacyCredentials(
  raw: Record<string, unknown>,
  configuredApiUrl: string | undefined
): Credentials | null {
  const apiKey = str(raw, 'apiKey')
  const organizationId = str(raw, 'organizationId')
  if (!apiKey || !organizationId) return null
  const projectKey = str(raw, 'projectKey')
  const apiUrl =
    str(raw, 'apiUrl') ?? (configuredApiUrl?.trim() || DEFAULT_API_URL)
  return {
    version: 1,
    apiKey,
    organizationId,
    apiUrl,
    projectsApiUrl: str(raw, 'projectsApiUrl') ?? apiUrl,
    userId: str(raw, 'userId') ?? '',
    ...(projectKey ? { projectKey } : {}),
  }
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
  homeDir: string,
  env: Record<string, string | undefined> = process.env
): Promise<CredentialFile | null> {
  const raw = await readRawCredentials(homeDir)
  if (!raw) return null
  const legacy = parseLegacyCredentials(raw, env.PROJECTS_API_URL)
  const version = raw.version === 2 ? 2 : 1
  const connect = version === 2 ? parseConnectSession(raw.connect) : null
  // Older files with both credentials used the platform key first.
  const active =
    connect && (raw.active === 'connect' || !legacy)
      ? 'connect'
      : legacy
        ? 'login'
        : null
  return { version, legacy, connect, active }
}

async function readRawCredentials(homeDir: string) {
  try {
    const raw: unknown = JSON.parse(
      await readFile(credentialsPath(homeDir), 'utf8')
    )
    return isRecord(raw) ? raw : null
  } catch {
    return null
  }
}

async function persistCredentials(path: string, content: object) {
  await mkdir(dirname(path), { recursive: true })
  const staging = await mkdtemp(join(dirname(path), '.credentials-'))
  try {
    const stagedFile = join(staging, 'credentials.json')
    await writeFile(stagedFile, `${JSON.stringify(content, null, 2)}\n`, {
      mode: 0o600,
    })
    await chmod(stagedFile, 0o600)
    await rename(stagedFile, path)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
  return path
}

export async function writeCredentials(
  homeDir: string,
  credentials: Credentials
): Promise<string> {
  const connect = (await readCredentialsFile(homeDir))?.connect
  return persistCredentials(credentialsPath(homeDir), {
    ...credentials,
    ...(connect ? { version: 2, connect, active: 'login' } : { version: 1 }),
  })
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
  const existing = await readRawCredentials(homeDir)
  return persistCredentials(credentialsPath(homeDir), {
    ...existing,
    version: 2,
    active: 'connect',
    connect: session,
  })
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
    const currentFile = await readRawCredentials(homeDir)
    const current = parseConnectSession(currentFile?.connect)
    if (
      current?.tokens.accessToken !== session.tokens.accessToken ||
      current.tokens.refreshToken !== session.tokens.refreshToken
    )
      return null
    await persistCredentials(credentialsPath(homeDir), {
      ...currentFile,
      connect: refreshed,
    })
    return { session: refreshed, accessToken: tokenSet.accessToken }
  } catch {
    return null
  }
}

/** Validate the supplied key with the configured Projects API. */
export async function validatePlatformKey(
  input: {
    apiKey: string
    apiUrl: string
    projectsApiUrl?: string
    organizationId: string
  },
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.apiKey.trim())
    return { ok: false, error: 'Projects service key required' }
  try {
    const baseUrl = input.projectsApiUrl ?? input.apiUrl
    const credential = createProjectsServiceCredential({
      secretKey: input.apiKey,
      baseUrl,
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

/**
 * Names the person of a saved login on each request that carries its service
 * token. A request with only the token of a machine is left as it is.
 */
export function withSavedPerson(
  userId: string | null | undefined,
  fetchImpl: typeof fetch
): typeof fetch {
  const person = userId?.trim()
  if (!person) return fetchImpl
  return (input, init) => {
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    )
    if (!headers.has(SERVICE_TOKEN_HEADER) || headers.has('x-actor-user-id'))
      return fetchImpl(input, init)
    headers.set('x-actor-user-id', person)
    return fetchImpl(input, { ...init, headers })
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
  let pending: Promise<string | null> | undefined
  return {
    async headersFor() {
      pending ??= release().finally(() => {
        pending = undefined
      })
      const token = await pending
      if (!token) return { data: null, error: { ...CONNECT_CREDENTIAL_ERROR } }
      return { data: { [SERVICE_TOKEN_HEADER]: token }, error: null }
    },
  }
}
