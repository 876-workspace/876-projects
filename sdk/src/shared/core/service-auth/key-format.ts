export const API_SECRET_KEY_PREFIX = '876_sk_'
export const API_KEY_ENVIRONMENTS = ['production', 'development'] as const
export type ApiKeyEnvironment = (typeof API_KEY_ENVIRONMENTS)[number]

export function isApiKeyEnvironment(
  value: unknown
): value is ApiKeyEnvironment {
  return (
    typeof value === 'string' &&
    (API_KEY_ENVIRONMENTS as readonly string[]).includes(value)
  )
}

/** Prefix validation only; the identity provider validates the credential. */
export function isSecretKey(value: string): boolean {
  return value.startsWith(API_SECRET_KEY_PREFIX)
}

export function currentApiKeyEnvironment(
  env: Record<string, string | undefined> = process.env
): ApiKeyEnvironment {
  return env.VERCEL_ENV === 'production' ||
    env.DEPLOY_ENVIRONMENT === 'production'
    ? 'production'
    : 'development'
}
