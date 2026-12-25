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
import { DEFAULT_PROJECTS_API_ORIGIN } from '@876/projects/shared/projects-origins'

export const DEFAULT_PROJECTS_API_URL = DEFAULT_PROJECTS_API_ORIGIN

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
  /** `<clientId>.<secret>` of an integration client, for the webhook routes. */
  integrationToken?: string
}

/**
 * A platform-key login with no user: 876 attributes every call to a service
 * with no person behind it, so it shows no projects and answers sessions and
 * issues with "not found". Names the missing piece and the fix.
 */
export const MISSING_USER_NOTE =
  'This MCP has no user: PROJECTS_DEFAULT_USER_ID is unset and the saved login has no userId, so 876 shows it no projects or sessions. Run `eight76 login --user <your user id>` once on this machine (it covers every account) and restart the session.'

export function missingUserNote(config: Config): string | undefined {
  return isSecretKey(config.secretKey) &&
    !config.defaultUserId &&
    !config.delegationToken &&
    !config.connectCredential &&
    !config.principal
    ? MISSING_USER_NOTE
    : undefined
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

const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, '')

function isProjectsApiUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return (
    ['http:', 'https:'].includes(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash
  )
}

export function validateConfig(
  env: Record<string, string | undefined>,
  connectCredential?: ServiceCredential
): Config {
  const apiUrl = env.PROJECTS_API_URL?.trim() || DEFAULT_PROJECTS_API_URL
  if (!isProjectsApiUrl(apiUrl))
    throw new ConfigError(
      'PROJECTS_API_URL',
      'Projects API URL must be an HTTP(S) URL without credentials, a query or a fragment.'
    )

  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  const platformKey = env.API_876_SECRET_KEY?.trim()
  const localKey = platformKey ? undefined : env.LOCAL_SERVICE_KEY?.trim()
  const secretKey =
    platformKey || localKey || env.PROJECTS_INTERNAL_KEY?.trim() || ''
  if (!secretKey && !delegationToken && !connectCredential) {
    throw new ConfigError(
      'API_876_SECRET_KEY',
      'Missing Projects credentials. Run eight76 login or eight76 connect, or set LOCAL_SERVICE_KEY for standalone Projects or API_876_SECRET_KEY for hosted Projects.'
    )
  }
  // The configured key source determines how to validate it. The API
  // authenticates the key through its selected identity provider.
  if (localKey) {
    if (Buffer.byteLength(localKey) < 32)
      throw new ConfigError(
        'LOCAL_SERVICE_KEY',
        'LOCAL_SERVICE_KEY must contain at least 32 bytes.'
      )
  } else if (secretKey && !isSecretKey(secretKey)) {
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
  const integrationToken = env.PROJECTS_INTEGRATION_TOKEN?.trim()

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
    ...(integrationToken ? { integrationToken } : {}),
  }
}

export type CredentialSource =
  | 'delegation token'
  | 'saved Connect session'
  | 'launcher platform key'
  | 'launcher standalone key'
  | 'saved platform login'
  | 'saved standalone login'
  | 'legacy launcher key'

/** Identifies the same effective credential the server will use without disclosing its value. */
export async function resolveConfigWithSource(
  env: Record<string, string | undefined>,
  home: string = homedir()
): Promise<{ config: Config; source: CredentialSource }> {
  const file = await readCredentialsFile(home, env)
  const connect = file?.active === 'connect' ? file.connect : null
  const legacy = file?.active === 'login' ? file.legacy : null
  const savedConnectUrl = connect && (connect.projectsApiUrl ?? connect.origin)
  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  const explicitKey = env.API_876_SECRET_KEY?.trim()
  const localKey =
    !delegationToken && !explicitKey ? env.LOCAL_SERVICE_KEY?.trim() : undefined
  const apiUrl =
    env.PROJECTS_API_URL?.trim() ||
    (localKey ? undefined : savedConnectUrl || legacy?.projectsApiUrl)
  const savedKey =
    !delegationToken && !explicitKey && !localKey ? legacy?.apiKey : undefined
  if (
    legacy &&
    savedKey &&
    apiUrl &&
    withoutTrailingSlash(apiUrl) !== withoutTrailingSlash(legacy.projectsApiUrl)
  )
    throw new ConfigError(
      'PROJECTS_API_URL',
      'PROJECTS_API_URL differs from the saved login. Run eight76 login for this API or supply a launcher credential.'
    )
  const environmentOrganization = env.PROJECTS_ORGANIZATION_ID?.trim()
  if (
    savedKey &&
    legacy?.organizationId &&
    environmentOrganization &&
    environmentOrganization !== legacy.organizationId
  )
    throw new ConfigError(
      'PROJECTS_ORGANIZATION_ID',
      'PROJECTS_ORGANIZATION_ID differs from the saved login. Remove the stale override, run eight76 login for this organization, or supply a launcher credential.'
    )
  const savedPlatformKey =
    savedKey && isSecretKey(savedKey) ? savedKey : undefined
  const inheritedKey = env.PROJECTS_INTERNAL_KEY?.trim()
  let fallbackKey: string | undefined
  if (inheritedKey && !file && !delegationToken && !explicitKey && !localKey) {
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
      : explicitKey || savedPlatformKey,
    LOCAL_SERVICE_KEY: localKey || (savedPlatformKey ? undefined : savedKey),
    PROJECTS_INTERNAL_KEY: fallbackKey,
    PROJECTS_API_URL: apiUrl,
    PROJECTS_ORGANIZATION_ID:
      environmentOrganization ||
      connect?.organizationId ||
      legacy?.organizationId,
    PROJECTS_DEFAULT_USER_ID:
      env.PROJECTS_DEFAULT_USER_ID?.trim() || connect?.userId || legacy?.userId,
  }
  if (
    !connect ||
    !savedConnectUrl ||
    delegationToken ||
    explicitKey ||
    localKey
  ) {
    const config = validateConfig(merged)
    const source: CredentialSource = delegationToken
      ? 'delegation token'
      : explicitKey
        ? 'launcher platform key'
        : localKey
          ? 'launcher standalone key'
          : savedPlatformKey
            ? 'saved platform login'
            : savedKey
              ? 'saved standalone login'
              : 'legacy launcher key'
    return { config, source }
  }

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

  const config = validateConfig(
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
  return { config, source: 'saved Connect session' }
}

/** Launchers pass environment overrides directly. Login and connect supply local defaults. */
export async function resolveConfig(
  env: Record<string, string | undefined>,
  home: string = homedir()
): Promise<Config> {
  return (await resolveConfigWithSource(env, home)).config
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
