import 'server-only'

/** Web distribution configuration; API provider configuration is API-owned. */
export function isLocalIdentity(): boolean {
  const provider =
    process.env.IDENTITY_PROVIDER?.trim() ||
    process.env.PROJECTS_PROVIDERS?.trim() ||
    'local'
  if (provider !== 'local' && provider !== '876')
    throw new Error('IDENTITY_PROVIDER must be local or 876.')
  return provider === 'local'
}

/** Community can delegate sign-in to an OpenID Connect provider; sessions stay local. */
export function isOidcAuth(): boolean {
  const provider = process.env.AUTH_PROVIDER?.trim() || 'local'
  if (provider !== 'local' && provider !== 'oidc')
    throw new Error('AUTH_PROVIDER must be local or oidc.')
  return provider === 'oidc' && isLocalIdentity()
}

export function projectsApiUrl(): string {
  const value =
    process.env.PROJECTS_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_PROJECTS_API_URL?.trim()
  if (!value)
    throw new Error('Configure PROJECTS_API_URL for the web application.')
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error(
      'PROJECTS_API_URL must be an HTTP(S) URL without credentials.'
    )
  return value.replace(/\/+$/, '')
}

export function projectsServiceKey(): string | undefined {
  return isLocalIdentity()
    ? process.env.LOCAL_SERVICE_KEY
    : process.env.API_876_SECRET_KEY
}
