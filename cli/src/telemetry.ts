import type { HarnessId } from './harness.js'

/**
 * How a harness consumes OTLP exporter configuration for the ingestion
 * credential the launcher mints:
 * - otlp-env: honors OTEL_EXPORTER_OTLP_* process env (launcher injects it)
 * - config-file: OTLP exists but needs a user config file the launcher
 *   never edits (credential still minted for hook/plugin use)
 * - unsupported: no verified OTLP surface (never interpreted as idle)
 */
export type HarnessTelemetryMethod = 'otlp-env' | 'config-file' | 'unsupported'

export type HarnessTelemetry = {
  method: HarnessTelemetryMethod
  notes: string
}

export const HARNESS_TELEMETRY: Partial<Record<HarnessId, HarnessTelemetry>> = {
  claude: {
    method: 'otlp-env',
    notes: 'Claude Code honors OTEL_EXPORTER_OTLP_* process env',
  },
  codex: {
    method: 'config-file',
    notes:
      'Codex OTLP needs [otel] in config.toml; the launcher never edits it',
  },
  opencode: {
    method: 'unsupported',
    notes: 'no verified OTLP surface; plugin path unverified',
  },
  cline: {
    method: 'unsupported',
    notes: 'VS Code extension; no verified OTLP surface',
  },
  agy: {
    method: 'unsupported',
    notes: 'no verified OTLP surface',
  },
}

export function describeHarnessTelemetry(
  harnessId: HarnessId
): HarnessTelemetry {
  return (
    HARNESS_TELEMETRY[harnessId] ?? {
      method: 'unsupported',
      notes: 'no verified OTLP surface',
    }
  )
}

/**
 * Per-signal OTLP/HTTP exporter env pointing at the Projects runtime
 * receiver. The observer credential travels as the standard OTLP
 * authorization header; it grants ingestion for its binding and
 * nothing else.
 */
export function buildOtlpEnv(
  endpoint: string,
  credential: string
): Record<string, string> {
  return {
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: endpoint,
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: endpoint,
    OTEL_EXPORTER_OTLP_HEADERS: `authorization=Bearer ${credential}`,
  }
}
