import { describe, expect, it } from 'vitest'

import {
  buildOtlpEnv,
  describeHarnessTelemetry,
  HARNESS_TELEMETRY,
} from './telemetry.js'

describe('describeHarnessTelemetry', () => {
  it('declares a telemetry method for every harness', () => {
    expect(Object.keys(HARNESS_TELEMETRY).sort()).toEqual([
      'agy',
      'claude',
      'cline',
      'codex',
      'gemini',
      'opencode',
    ])
    for (const declaration of Object.values(HARNESS_TELEMETRY)) {
      expect(declaration.notes.length).toBeGreaterThan(0)
    }
  })

  it('routes only env-capable harnesses through OTLP env injection', () => {
    expect(describeHarnessTelemetry('claude').method).toBe('otlp-env')
    expect(describeHarnessTelemetry('codex').method).toBe('config-file')
    expect(describeHarnessTelemetry('opencode').method).toBe('unsupported')
  })
})

describe('buildOtlpEnv', () => {
  it('points per-signal endpoints at the receiver with a bearer header', () => {
    expect(
      buildOtlpEnv('https://projects.example/v1/otlp', 'pjrt_secret')
    ).toEqual({
      OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects.example/v1/otlp',
      OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://projects.example/v1/otlp',
      OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Bearer pjrt_secret',
    })
  })
})
