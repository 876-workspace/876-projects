import { lstat } from 'node:fs/promises'
import { homedir } from 'node:os'

import {
  createConnectServiceCredential,
  credentialsPath,
  readConnectAccessToken,
  readCredentialsFile,
} from '@876/agent-runtime'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import { isSecretKey } from '@876/projects/shared/core/service-auth/key-format'

/**
 * Production 876 Projects API. The MCP server points here unless a caller
 * explicitly overrides PROJECTS_API_URL, so a normally-configured agent host
 * reaches real data instead of a local port that may not be running.
 */
export const DEFAULT_PROJECTS_API_URL = 'https://876-projects-api.vercel.app'

export const PROJECTS_WRITE_SCOPE = 'projects:write'

export interface Config {
  guidanceMode?: 'shadow' | 'canary'
  guidanceCacheDir?: string
  apiUrl: string
  secretKey: string
  organizationId: string
  defaultUserId?: string
  scopes?: string[]
  permissions?: string[]
  /**
   * Server-verified delegation principal, refreshed before every tool call.
   * Caps authority at worker and supersedes
   * the transitional env grant channels.
   */
  principal?: import('./principal.js').DelegationPrincipal
  delegationToken?: string
  connectCredential?: ServiceCredential
}

export function hasWriteScope(config: Config): boolean {
  if (config.scopes === undefined) return true
  return config.scopes.includes(PROJECTS_WRITE_SCOPE)
}

function parseScopes(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined
  const scopes = raw
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0)
  if (scopes.length === 0) return undefined
  return [...new Set(scopes)]
}

export class ConfigError extends Error {
  constructor(
    readonly variable: string,
    message: string
  ) {
    super(message)
    this.name = 'ConfigError'
  }
}

export function validateConfig(
  env: Record<string, string | undefined>,
  connectCredential?: ServiceCredential
): Config {
  const apiUrl = env.PROJECTS_API_URL?.trim() || DEFAULT_PROJECTS_API_URL

  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  const secretKey =
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim() || ''
  if (!secretKey && !delegationToken && !connectCredential) {
    throw new ConfigError(
      'API_876_SECRET_KEY',
      'Missing Projects credentials. Run eight76 login or eight76 connect, or set API_876_SECRET_KEY.'
    )
  }
  // Service-token exchange requires an 876_sk_ platform key. Reject anything
  // else here so a misconfigured host fails at startup instead of failing
  // every tool call with service-auth/not-configured.
  if (secretKey && !isSecretKey(secretKey)) {
    throw new ConfigError(
      'API_876_SECRET_KEY',
      'Invalid API_876_SECRET_KEY: expected a platform secret key (876_sk_...). ' +
        'An x-internal-key value cannot mint service tokens.'
    )
  }

  const organizationId = env.PROJECTS_ORGANIZATION_ID?.trim()
  if (!organizationId) {
    throw new ConfigError(
      'PROJECTS_ORGANIZATION_ID',
      'Missing required environment variable: PROJECTS_ORGANIZATION_ID'
    )
  }

  const defaultUserId = env.PROJECTS_DEFAULT_USER_ID?.trim() || undefined
  const guidanceMode = env.PROJECTS_GUIDANCE_MODE ?? 'shadow'
  if (guidanceMode !== 'shadow' && guidanceMode !== 'canary')
    throw new ConfigError(
      'PROJECTS_GUIDANCE_MODE',
      'Use shadow or canary for controlled guidance evaluation.'
    )
  const scopes = parseScopes(env.PROJECTS_SCOPES?.trim() || undefined)

  return {
    apiUrl,
    guidanceMode,
    ...(env.PROJECTS_GUIDANCE_CACHE_DIR
      ? { guidanceCacheDir: env.PROJECTS_GUIDANCE_CACHE_DIR }
      : {}),
    secretKey,
    organizationId,
    defaultUserId,
    ...(delegationToken ? { delegationToken } : {}),
    ...(connectCredential ? { connectCredential } : {}),
    ...(scopes !== undefined ? { scopes } : {}),
  }
}

/** Launchers pass environment overrides directly. Login and connect supply local defaults. */
export async function resolveConfig(
  env: Record<string, string | undefined>,
  home: string = homedir()
): Promise<Config> {
  const file = await readCredentialsFile(home)
  const connect = file?.active === 'connect' ? file.connect : null
  const legacy = file?.active === 'login' ? file.legacy : null
  const savedConnectUrl = connect && (connect.projectsApiUrl ?? connect.origin)
  const apiUrl =
    env.PROJECTS_API_URL?.trim() || savedConnectUrl || legacy?.projectsApiUrl
  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  const explicitKey = env.API_876_SECRET_KEY?.trim()
  const inheritedKey = env.PROJECTS_INTERNAL_KEY?.trim()
  let fallbackKey: string | undefined
  if (inheritedKey && !file && !delegationToken && !explicitKey) {
    // A failed parse can also return null. Use the inherited key only on ENOENT.
    const missing = await lstat(credentialsPath(home)).then(
      () => false,
      (error: NodeJS.ErrnoException) => error.code === 'ENOENT'
    )
    if (missing) fallbackKey = inheritedKey
  }
  const merged = {
    ...env,
    API_876_SECRET_KEY: delegationToken
      ? undefined
      : explicitKey || legacy?.apiKey,
    PROJECTS_INTERNAL_KEY: fallbackKey,
    PROJECTS_API_URL: apiUrl,
    PROJECTS_ORGANIZATION_ID:
      env.PROJECTS_ORGANIZATION_ID?.trim() ||
      connect?.organizationId ||
      legacy?.organizationId,
    PROJECTS_DEFAULT_USER_ID:
      env.PROJECTS_DEFAULT_USER_ID?.trim() || connect?.userId || legacy?.userId,
  }
  if (!connect || !savedConnectUrl || delegationToken || explicitKey)
    return validateConfig(merged)

  const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, '')
  const connectUrl = withoutTrailingSlash(savedConnectUrl)
  if (apiUrl && withoutTrailingSlash(apiUrl) !== connectUrl)
    throw new ConfigError(
      'PROJECTS_API_URL',
      'PROJECTS_API_URL differs from the saved connect session. Run eight76 connect for this API or supply a launcher credential.'
    )
  if (
    connect.organizationId &&
    merged.PROJECTS_ORGANIZATION_ID !== connect.organizationId
  )
    throw new ConfigError(
      'PROJECTS_ORGANIZATION_ID',
      'PROJECTS_ORGANIZATION_ID differs from the saved connect session. Run eight76 connect for this organization or supply a launcher credential.'
    )

  return validateConfig(
    merged,
    createConnectServiceCredential(async () => {
      const current = await readConnectAccessToken(home)
      if (
        !current ||
        current.session.issuedAt !== connect.issuedAt ||
        current.session.userId !== connect.userId ||
        current.session.deviceId !== connect.deviceId ||
        current.session.origin !== connect.origin ||
        current.session.organizationId !== connect.organizationId ||
        withoutTrailingSlash(
          current.session.projectsApiUrl ?? current.session.origin
        ) !== connectUrl
      )
        return null
      return current.accessToken
    })
  )
}

export async function loadConfig(
  env: Record<string, string | undefined> = process.env
): Promise<Config> {
  try {
    return await resolveConfig(env)
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message)
      process.exit(1)
    }
    throw error
  }
}

/** Capture hooks use a dedicated, narrowly scoped service key. */
export function loadCaptureConfig(
  env: Record<string, string | undefined> = process.env
): Config {
  const captureToken = env.PROJECTS_CAPTURE_TOKEN?.trim()
  if (!captureToken)
    throw new ConfigError(
      'PROJECTS_CAPTURE_TOKEN',
      'Missing required capture credential.'
    )
  if (!env.PROJECTS_PROJECT_ID?.trim())
    throw new ConfigError(
      'PROJECTS_PROJECT_ID',
      'Missing required capture Project.'
    )
  return validateConfig({ ...env, API_876_SECRET_KEY: captureToken })
}
