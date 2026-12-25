type Environment = Record<string, string | undefined>

export type TelemetryEdition = 'cloud' | 'community'

export type TelemetryConfig =
  | {
      enabled: true
      edition: TelemetryEdition
      apiKey: string
      host: string
      environment: string
    }
  | {
      enabled: false
      edition: TelemetryEdition
      reason: 'no-key' | 'community-not-opted-in' | 'switched-off' | 'invalid-host'
    }

const DEFAULT_HOST = 'https://us.i.posthog.com'

/**
 * Product telemetry is off unless a PostHog key is configured.
 *
 * - Projects Cloud (`PROJECTS_PROVIDERS=876`) sends once
 *   `PROJECTS_POSTHOG_KEY` is set; `PROJECTS_TELEMETRY=off` switches it off.
 * - Community Edition (any other profile) stays off by default (D12): it
 *   sends only when the operator sets both `PROJECTS_TELEMETRY=on` and
 *   `PROJECTS_POSTHOG_KEY`.
 */
export function resolveTelemetryConfig(env: Environment): TelemetryConfig {
  const edition: TelemetryEdition =
    env.PROJECTS_PROVIDERS?.trim() === '876' ? 'cloud' : 'community'
  const choice = env.PROJECTS_TELEMETRY?.trim().toLowerCase()
  if (choice === 'off') return { enabled: false, edition, reason: 'switched-off' }
  if (edition === 'community' && choice !== 'on')
    return { enabled: false, edition, reason: 'community-not-opted-in' }
  const apiKey = env.PROJECTS_POSTHOG_KEY?.trim()
  if (!apiKey) return { enabled: false, edition, reason: 'no-key' }
  const host = (env.PROJECTS_POSTHOG_HOST?.trim() || DEFAULT_HOST).replace(
    /\/+$/,
    ''
  )
  try {
    const url = new URL(host)
    if (url.protocol !== 'https:' || url.username || url.password)
      return { enabled: false, edition, reason: 'invalid-host' }
  } catch {
    return { enabled: false, edition, reason: 'invalid-host' }
  }
  return {
    enabled: true,
    edition,
    apiKey,
    host,
    environment: env.ENVIRONMENT?.trim() || 'development',
  }
}

let cached: TelemetryConfig | undefined

export function telemetryConfig(): TelemetryConfig {
  return (cached ??= resolveTelemetryConfig(process.env))
}

export function resetTelemetryConfigForTest(): void {
  cached = undefined
}
