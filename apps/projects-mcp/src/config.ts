import { isSecretKey } from '@876/core/service-auth/key-format'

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
  profile?: 'agent' | 'full' | 'worker' | 'orchestrator' | 'minimal' | 'reader'
  /**
   * Server-verified delegation principal, refreshed before every tool call.
   * Caps authority at worker and supersedes
   * the transitional env grant channels.
   */
  principal?: import('./principal').DelegationPrincipal
  delegationToken?: string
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
  env: Record<string, string | undefined>
): Config {
  const apiUrl = env.PROJECTS_API_URL?.trim() || DEFAULT_PROJECTS_API_URL

  const secretKey =
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim() || ''
  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  if (!secretKey && !delegationToken) {
    throw new ConfigError(
      'API_876_SECRET_KEY',
      'Missing required environment variable: API_876_SECRET_KEY'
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
  const rawProfile = env.PROJECTS_MCP_PROFILE?.trim()
  if (
    rawProfile &&
    !['agent', 'full', 'worker', 'orchestrator', 'minimal', 'reader'].includes(
      rawProfile
    )
  )
    throw new ConfigError(
      'PROJECTS_MCP_PROFILE',
      'Use agent, full, worker, orchestrator, minimal, or reader.'
    )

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
    ...(scopes !== undefined ? { scopes } : {}),
    ...(rawProfile ? { profile: rawProfile as Config['profile'] } : {}),
  }
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env
): Config {
  try {
    return validateConfig(env)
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
