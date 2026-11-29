export type AuthProviderKind = 'local' | 'oidc'
type Environment = Record<string, string | undefined>

export interface OidcConfiguration {
  issuerUrl: string
  clientId: string
  clientSecret: string
  scopes: string
  label: string
  redirectUri: string
  defaultOrganizationId?: string
  defaultRole: string
  allowedEmailDomains: readonly string[]
}

/** An unset selector is `local`; there is no fallback for an invalid choice. */
export function parseAuthProvider(env: Environment): AuthProviderKind {
  const value = (env.AUTH_PROVIDER ?? 'local').trim()
  if (value !== 'local' && value !== 'oidc')
    throw new Error('AUTH_PROVIDER must be local or oidc.')
  return value
}

export function oidcConfiguration(env: Environment): OidcConfiguration {
  const problems = validateAuthentication(env)
  if (problems.length) throw new Error(problems.join(' '))
  const base = (env.PROJECTS_PUBLIC_URL ?? '').trim().replace(/\/+$/, '')
  return {
    issuerUrl: (env.OIDC_ISSUER_URL ?? '').trim().replace(/\/+$/, ''),
    clientId: (env.OIDC_CLIENT_ID ?? '').trim(),
    clientSecret: env.OIDC_CLIENT_SECRET ?? '',
    scopes: env.OIDC_SCOPES?.trim() || 'openid email profile',
    label: env.OIDC_LABEL?.trim() || 'Single sign-on',
    redirectUri: base + '/callback',
    defaultOrganizationId:
      env.OIDC_DEFAULT_ORGANIZATION_ID?.trim() || undefined,
    defaultRole: env.OIDC_DEFAULT_ROLE?.trim() || 'member',
    allowedEmailDomains: (env.OIDC_ALLOWED_EMAIL_DOMAINS ?? '')
      .split(',')
      .map((domain) => domain.trim().toLowerCase())
      .filter(Boolean),
  }
}

/** Problems that make the selected authentication provider unusable at startup. */
export function validateAuthentication(
  env: Environment,
  identity = (
    env.IDENTITY_PROVIDER ??
    (env.PROJECTS_PROVIDERS?.trim() || 'local')
  ).trim()
): string[] {
  let kind: AuthProviderKind
  try {
    kind = parseAuthProvider(env)
  } catch (error) {
    return [(error as Error).message]
  }
  if (kind === 'local') return []
  const problems: string[] = []
  if (identity !== 'local')
    problems.push('AUTH_PROVIDER=oidc requires IDENTITY_PROVIDER=local.')
  const url = (name: string) => {
    const value = env[name]?.trim()
    if (!value) return void problems.push(name + ' is required for oidc.')
    try {
      const parsed = new URL(value)
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(
        parsed.hostname
      )
      if (
        parsed.username ||
        parsed.password ||
        !(
          parsed.protocol === 'https:' ||
          (loopback && parsed.protocol === 'http:')
        )
      )
        problems.push(name + ' must be an https URL without credentials.')
    } catch {
      problems.push(name + ' must be a valid URL.')
    }
  }
  url('OIDC_ISSUER_URL')
  url('PROJECTS_PUBLIC_URL')
  for (const name of ['OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET'])
    if (!env[name]?.trim()) problems.push(name + ' is required for oidc.')
  return problems
}

export function authProviderKind(): AuthProviderKind {
  return parseAuthProvider(process.env)
}
