import { createHash } from 'node:crypto'

import { getLogger } from '../../platform/logger.js'
import {
  toTelemetryProperties,
  type TelemetryEventName,
  type TelemetryProperties,
} from './product-telemetry.catalog.js'
import { telemetryConfig } from './product-telemetry.config.js'

const log = getLogger('product-telemetry')
const SEND_TIMEOUT_MS = 1500

export type TelemetryCapture<E extends TelemetryEventName = TelemetryEventName> =
  {
    event: E
    /** Core organization id (opaque); also the `organization` group. */
    organizationId: string
    properties: TelemetryProperties<E>
    /** Stable key for the occurrence, so a retried capture is deduplicated. */
    dedupeKey: string
    /** Unix seconds when it happened; defaults to now. */
    occurredAt?: number | null
  }

/** Deterministic UUID from the event and its occurrence key (PostHog dedupes on it). */
export function telemetryEventUuid(event: string, dedupeKey: string): string {
  const hex = createHash('sha256')
    .update(event + '\u0000' + dedupeKey)
    .digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '5' + hex.slice(13, 16),
    ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16) +
      hex.slice(17, 20),
    hex.slice(20, 32),
  ].join('-')
}

/** True when a capture would be sent; callers skip their lookups otherwise. */
export function isTelemetryEnabled(): boolean {
  return telemetryConfig().enabled
}

/**
 * Sends events to PostHog in one batch. Never throws and never blocks longer
 * than the send timeout: telemetry must not fail or slow the work it observes.
 * Does nothing unless telemetry is configured (`product-telemetry.config.ts`).
 */
export async function captureTelemetry(
  captures: readonly TelemetryCapture[]
): Promise<void> {
  const config = telemetryConfig()
  if (!config.enabled || captures.length === 0) return
  const batch = captures.map((capture) => ({
    event: capture.event,
    uuid: telemetryEventUuid(capture.event, capture.dedupeKey),
    distinct_id: 'organization:' + capture.organizationId,
    timestamp: new Date(
      (capture.occurredAt ?? Date.now() / 1000) * 1000
    ).toISOString(),
    properties: {
      ...toTelemetryProperties(capture.event, capture.properties),
      app: 'projects',
      edition: config.edition,
      environment: config.environment,
      $groups: { organization: capture.organizationId },
      $process_person_profile: false,
      $lib: 'projects-api',
    },
  }))
  try {
    const response = await fetch(config.host + '/batch/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: config.apiKey, batch }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok)
      log.warn(
        { status: response.status, events: batch.length },
        'product telemetry was not accepted'
      )
  } catch (error) {
    log.warn(
      { err: error, events: batch.length },
      'product telemetry could not be sent'
    )
  }
}
