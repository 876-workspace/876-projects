import { join } from 'node:path'

import { readTextFile } from '../../harnesses/shared.js'
import type { LaunchProjectsClient } from '../../projects.js'
import { USAGE_TELEMETRY_ENV } from '../child-env.js'
import { launchConfigDir } from '../session-artifacts.js'

/** The longest that the API gives; the end of the launch revokes it. */
const CREDENTIAL_TTL_SECONDS = 24 * 3600

const TELEMETRY_SETTING =
  /^(?:CLAUDE_CODE_ENABLE_TELEMETRY|OTEL_(?:\w+_)?EXPORTER|OTEL_EXPORTER_OTLP_(?:\w+_)?ENDPOINT)$/

const namesTelemetry = (env: object) =>
  Object.entries(env).some(
    ([name, value]) => TELEMETRY_SETTING.test(name) && value !== ''
  )

/** Whether the person sends telemetry of their own. Only names are looked at. */
async function hasOwnTelemetry(env: Record<string, string>): Promise<boolean> {
  if (namesTelemetry(env)) return true
  const configDir = launchConfigDir('claude', env)
  const text = configDir
    ? await readTextFile(join(configDir, 'settings.json'))
    : null
  if (!text) return false
  const settings: unknown = JSON.parse(text)
  const configured = (settings as { env?: unknown } | null)?.env
  return (
    typeof configured === 'object' &&
    configured !== null &&
    namesTelemetry(configured)
  )
}

/**
 * The variables that make Claude Code send its request events, which hold no
 * content, to Projects. One send per minute keeps the cost of the API low.
 * code.claude.com/docs/en/monitoring-usage, verified 2026-12-26.
 */
function telemetryEnv(endpoint: string, token: string): Record<string, string> {
  return {
    [USAGE_TELEMETRY_ENV]: '1',
    CLAUDE_CODE_ENABLE_TELEMETRY: '1',
    OTEL_LOGS_EXPORTER: 'otlp',
    OTEL_METRICS_EXPORTER: 'none',
    OTEL_EXPORTER_OTLP_LOGS_PROTOCOL: 'http/protobuf',
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: endpoint,
    OTEL_EXPORTER_OTLP_LOGS_HEADERS: `Authorization=Bearer ${token},x-876-otlp-signal=logs`,
    OTEL_LOGS_EXPORT_INTERVAL: '60000',
    OTEL_LOG_USER_PROMPTS: '0',
    OTEL_LOG_ASSISTANT_RESPONSES: '0',
    OTEL_LOG_TOOL_DETAILS: '0',
    OTEL_LOG_TOOL_CONTENT: '0',
    OTEL_LOG_RAW_API_BODIES: '0',
  }
}

export type ClaudeTelemetry = {
  env: Record<string, string>
  credentialId: string
}

/**
 * Switches request telemetry on for a launched Claude session. It stays off
 * when the person has telemetry of their own or the API cannot read the
 * events. A failure also leaves it off, and never stops the launch.
 */
export async function claudeTelemetry(input: {
  /** The environment that the worker gets. */
  env: Record<string, string>
  launch: Pick<
    LaunchProjectsClient,
    | 'mintObserverCredential'
    | 'revokeObserverCredential'
    | 'runtimeOtlpEndpoint'
  >
  trackingEnabled: () => Promise<boolean>
  registerObserver: () => Promise<{ id: string } | { refused: string } | null>
  log: (message: string) => void
}): Promise<ClaudeTelemetry | null> {
  const { launch } = input
  const off = (reason: string) => {
    input.log(`request telemetry is off: ${reason}`)
    return null
  }
  try {
    if (!(await input.trackingEnabled())) return null
    if (await hasOwnTelemetry(input.env))
      return off('Claude telemetry already configured')
    const observer = await input.registerObserver()
    if (!observer || !('id' in observer))
      return off(observer?.refused ?? 'no observer')
    const minted = await launch.mintObserverCredential(observer.id, {
      ttlSeconds: CREDENTIAL_TTL_SECONDS,
    })
    if (minted.error !== null || !minted.data)
      return off(minted.error ?? 'no credential')
    if (!minted.data.acceptsLogs) {
      await launch.revokeObserverCredential(minted.data.id)
      return off('this Projects API does not read the events')
    }
    return {
      env: telemetryEnv(launch.runtimeOtlpEndpoint(), minted.data.token),
      credentialId: minted.data.id,
    }
  } catch (error) {
    return off(error instanceof Error ? error.name : 'unknown error')
  }
}
