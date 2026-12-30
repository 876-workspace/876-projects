import { isAbsolute } from 'node:path'
import { validateAuthentication } from './authentication.js'

export type ProviderKind = '876' | 'local'
type ProviderKey =
  | 'identity'
  | 'entitlements'
  | 'flags'
  | 'storage'
  | 'billing'
  | 'work'
  | 'time'
  | 'runtimeFeatures'
  | 'preferencePolicy'
/** Storage also supports any S3-compatible service (`s3`). */
export type ProviderSelections = Record<
  Exclude<ProviderKey, 'storage'>,
  ProviderKind
> & { storage: ProviderKind | 's3' }
const selectors = {
  identity: 'IDENTITY_PROVIDER',
  entitlements: 'ENTITLEMENTS_PROVIDER',
  flags: 'FLAGS_PROVIDER',
  storage: 'STORAGE_PROVIDER',
  billing: 'BILLING_PROVIDER',
  work: 'WORK_PROVIDER',
  time: 'TIME_PROVIDER',
  runtimeFeatures: 'RUNTIME_FEATURES_PROVIDER',
  preferencePolicy: 'PREFERENCE_POLICY_PROVIDER',
} as const
type Environment = Record<string, string | undefined>
let selection: ProviderSelections | undefined

export function providerSelections(): ProviderSelections {
  return (selection ??= parseProviderSelections(process.env))
}

export function initializeProviderConfiguration(
  env: Environment
): ProviderSelections {
  return (selection = validateProviderConfiguration(env))
}

export function resetProviderConfigurationForTest(): void {
  selection = undefined
}

export class ProviderConfigurationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(
      'Projects provider configuration is invalid:\n' +
        problems.map((value) => '- ' + value).join('\n')
    )
    this.name = 'ProviderConfigurationError'
  }
}

/**
 * Selection is parsed by the host. An unset selector is `local` (Community
 * default); hosted deployments set `876` explicitly. There is no fallback for
 * an explicit invalid choice.
 */
export function parseProviderSelections(env: Environment): ProviderSelections {
  const problems: string[] = []
  const profile = env.PROJECTS_PROVIDERS?.trim() || 'local'
  if (profile !== 'local' && profile !== '876')
    problems.push('PROJECTS_PROVIDERS must be 876 or local.')
  const selected = {} as ProviderSelections
  for (const [key, variable] of Object.entries(selectors)) {
    const value = (
      env[variable] ??
      (key === 'entitlements' ? env.IDENTITY_PROVIDER : undefined) ??
      profile
    ).trim()
    if (
      value !== '876' &&
      value !== 'local' &&
      !(key === 'storage' && (value === 'disk' || value === 's3'))
    )
      problems.push(
        variable +
          ' must be 876 or local' +
          (key === 'storage' ? ' (disk and s3 are also supported).' : '.')
      )
    else
      (selected as Record<string, string>)[key] =
        value === 'disk' ? 'local' : value
  }
  if (problems.length) throw new ProviderConfigurationError(problems)
  return Object.freeze(selected)
}

/** Validate selected capabilities before either production entrypoint serves requests. */
export function validateProviderConfiguration(
  env: Environment,
  selected = parseProviderSelections(env)
): ProviderSelections {
  const problems = new Set<string>()
  const requireValue = (name: string) => {
    const value = env[name]?.trim()
    if (!value) problems.add(name + ' is required for the selected provider.')
    return value
  }
  const requireUrl = (name: string) => {
    const value = requireValue(name)
    if (!value) return
    try {
      const url = new URL(value)
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password
      )
        problems.add(
          name + ' must be an HTTP(S) URL without embedded credentials.'
        )
    } catch {
      problems.add(name + ' must be a valid HTTP(S) URL.')
    }
  }
  const requireSecret = (name: string) => {
    const value = requireValue(name)
    if (value && Buffer.byteLength(value) < 32)
      problems.add(name + ' must contain at least 32 bytes.')
  }
  if (
    Object.entries(selected).some(
      ([key, value]) => value === '876' && (key !== 'time' || env.WORK_API_URL)
    )
  ) {
    requireUrl('API_URL')
    requireValue('API_876_SECRET_KEY')
  }
  if (selected.identity === '876') {
    requireUrl('OAUTH_ISSUER')
    requireValue('OAUTH_AUDIENCE')
    if (env.OAUTH_JWKS_URL) requireUrl('OAUTH_JWKS_URL')
  }
  for (const problem of validateAuthentication(env, selected.identity))
    problems.add(problem)
  if (selected.identity === 'local' || selected.storage === 'local')
    requireSecret('LOCAL_AUTH_SECRET')
  if (env.LOCAL_SERVICE_KEY) requireSecret('LOCAL_SERVICE_KEY')
  if (selected.storage === '876') requireUrl('STORAGE_API_URL')
  else if (selected.storage === 's3') {
    for (const name of [
      'S3_BUCKET',
      'S3_REGION',
      'S3_ACCESS_KEY_ID',
      'S3_SECRET_ACCESS_KEY',
    ])
      requireValue(name)
    for (const name of ['S3_ENDPOINT', 'S3_PUBLIC_URL'])
      if (env[name]?.trim()) requireUrl(name)
    const style = env.S3_FORCE_PATH_STYLE?.trim()
    if (style && style !== 'true' && style !== 'false')
      problems.add('S3_FORCE_PATH_STYLE must be true or false.')
  } else {
    const directory = requireValue('LOCAL_STORAGE_DIR')
    if (directory && !isAbsolute(directory))
      problems.add(
        'LOCAL_STORAGE_DIR must be an absolute persistent directory.'
      )
    requireUrl('LOCAL_STORAGE_URL')
  }
  if (selected.billing === '876') requireUrl('BILLING_API_URL')
  if (selected.work === '876') requireUrl('WORK_API_URL')
  // Time is a part of Work. A missing Work origin intentionally leaves that
  // optional integration disabled.
  if (selected.time === '876' && env.WORK_API_URL) requireUrl('WORK_API_URL')
  if (problems.size) throw new ProviderConfigurationError([...problems])
  return selected
}
