import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

const SECONDS_PER_DAY = 86_400
const DEFAULT_BATCH_SIZE = 250

type Payload = {
  safeAttributesJson: Prisma.JsonValue
  omittedAttributes: Prisma.JsonValue
}

/** The tier transition must be transparent to readers and replay responses. */
export function runtimeEventPayload(
  row: Payload & { archivedPayload?: Payload | null }
): Payload {
  return {
    safeAttributesJson:
      row.safeAttributesJson ?? row.archivedPayload?.safeAttributesJson ?? null,
    omittedAttributes:
      row.omittedAttributes ?? row.archivedPayload?.omittedAttributes ?? null,
  }
}

export type RuntimePayloadArchiveResult =
  | { state: 'disabled' | 'invalid-policy'; archived: 0 }
  | { state: 'ran'; archived: number; cutoff: number }

/**
 * Moves only already scrubbed payloads on old, closed runtime bindings. A single
 * statement locks a bounded batch, copies the complete payload and clears the
 * hot columns only for rows the copy actually returned.
 */
export async function archiveRuntimeEventPayloadBatch(
  db: Pick<Prisma.TransactionClient, '$executeRaw'>,
  cutoff: bigint,
  now: bigint
): Promise<number> {
  return db.$executeRaw`
    WITH picked AS (
      SELECT event.id, event.tenant_id, event.observer_instance_id, event.source_event_id,
        event.safe_attributes_json, event.omitted_attributes
      FROM projects_runtime_events AS event
      JOIN projects_runtime_session_bindings AS binding
        ON binding.tenant_id = event.tenant_id AND binding.id = event.session_binding_id
        AND binding.observer_instance_id = event.observer_instance_id
        AND binding.binding_generation = event.binding_generation
        AND binding.execution_id = event.execution_id
      WHERE event.received_at < ${cutoff}
        AND event.payload_archived_at IS NULL
        AND (event.safe_attributes_json IS NOT NULL OR event.omitted_attributes IS NOT NULL)
        AND event.execution_id IS NOT NULL AND binding.ended_at < ${cutoff}
        AND NOT EXISTS (
          SELECT 1 FROM projects_runtime_event_payload_archive AS archive
          WHERE archive.tenant_id = event.tenant_id
            AND archive.observer_instance_id = event.observer_instance_id
            AND archive.source_event_id = event.source_event_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM projects_runtime_session_bindings AS active
          WHERE active.tenant_id = event.tenant_id AND active.execution_id = event.execution_id
            AND active.ended_at IS NULL
        )
      ORDER BY event.received_at, event.id
      LIMIT ${DEFAULT_BATCH_SIZE}
      FOR UPDATE OF event SKIP LOCKED
    ), copied AS (
      INSERT INTO projects_runtime_event_payload_archive (
        tenant_id, observer_instance_id, source_event_id, safe_attributes_json, omitted_attributes, archived_at
      )
      SELECT tenant_id, observer_instance_id, source_event_id, safe_attributes_json, omitted_attributes, ${now}
      FROM picked
      ON CONFLICT (tenant_id, observer_instance_id, source_event_id) DO NOTHING
      RETURNING tenant_id, observer_instance_id, source_event_id
    )
    UPDATE projects_runtime_events AS live
    SET payload_archived_at = ${now}, safe_attributes_json = NULL, omitted_attributes = NULL
    FROM copied
    WHERE live.tenant_id = copied.tenant_id AND live.observer_instance_id = copied.observer_instance_id
      AND live.source_event_id = copied.source_event_id AND live.payload_archived_at IS NULL
  `
}

export async function runRuntimePayloadRetention(
  env: NodeJS.ProcessEnv = process.env,
  now = nowUnixSeconds()
): Promise<RuntimePayloadArchiveResult> {
  const raw = env.PROJECTS_RUNTIME_EVENT_HOT_DAYS?.trim()
  if (!raw) return { state: 'disabled', archived: 0 }
  const days = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isInteger(days) || days < 7 || days > 3650)
    return { state: 'invalid-policy', archived: 0 }
  const cutoff = Math.max(0, now - days * SECONDS_PER_DAY)
  const archived = await archiveRuntimeEventPayloadBatch(
    prisma,
    BigInt(cutoff),
    BigInt(now)
  )
  return { state: 'ran', archived, cutoff }
}
