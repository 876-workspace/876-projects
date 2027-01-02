import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/** What a report is compared with, of one session. */
export type ReportedSessionRow = {
  id: string
  status: string
  finishedAt: bigint | null
  sessionOutcome: string | null
  todosFingerprint: string | null
  runStatus: string
  machineId: string | null
  /** The machine of the session at the top of its line. */
  rootMachineId: string | null
  provider: string | null
  runtimeStatus: string | null
  heartbeatAt: bigint | null
  runtimeUpdatedAt: bigint | null
}

/** Every named session of the organization, in one statement. */
export function listReported(tenantId: string, ids: readonly string[]) {
  return prisma.$queryRaw<ReportedSessionRow[]>(Prisma.sql`
    WITH RECURSIVE line AS (
      SELECT e.id AS session, e.id, e.parent_execution_id, 0 AS depth
      FROM projects_executions e
      WHERE e.tenant_id = ${tenantId} AND e.id = ANY(${[...ids]}::text[])
      UNION ALL
      SELECT l.session, p.id, p.parent_execution_id, l.depth + 1
      FROM line l
      JOIN projects_executions p
        ON p.tenant_id = ${tenantId} AND p.id = l.parent_execution_id
      WHERE l.depth < 32
    ), root AS (
      SELECT DISTINCT ON (session) session, id FROM line
      ORDER BY session, depth DESC
    )
    SELECT e.id, e.status, e.finished_at AS "finishedAt",
      e.session_outcome AS "sessionOutcome",
      e.todos_fingerprint AS "todosFingerprint", r.status AS "runStatus",
      b.machine_id AS "machineId", top.machine_id AS "rootMachineId",
      b.provider, b.runtime_status AS "runtimeStatus",
      b.heartbeat_at AS "heartbeatAt",
      b.runtime_updated_at AS "runtimeUpdatedAt"
    FROM root
    JOIN projects_executions e
      ON e.tenant_id = ${tenantId} AND e.id = root.session
    JOIN projects_runs r ON r.tenant_id = e.tenant_id AND r.id = e.run_id
    LEFT JOIN projects_execution_runtime_bindings b
      ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
    LEFT JOIN projects_execution_runtime_bindings top
      ON top.tenant_id = e.tenant_id AND top.execution_id = root.id`)
}

/**
 * Opens sessions again that were ended only because nothing was heard of their
 * process, which this machine now sees running. An end that somebody chose, a
 * managed worker and a session with an open successor stay as they are. The
 * list is asked for again, because ending it skipped the open to-dos.
 */
export async function reopenLost(
  tenantId: string,
  machineId: string,
  ids: readonly string[],
  timestamp: bigint
): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH lost AS MATERIALIZED (
      SELECT e.id FROM projects_executions e
      JOIN projects_execution_runtime_bindings b
        ON b.tenant_id = e.tenant_id AND b.execution_id = e.id
      WHERE e.tenant_id = ${tenantId} AND e.id = ANY(${[...ids]}::text[])
        AND e.status = 'canceled' AND b.machine_id = ${machineId}
        AND b.runtime_status = 'lost' AND b.authority <> 'projects'
        AND NOT EXISTS (
          SELECT 1 FROM projects_executions other
          WHERE other.tenant_id = e.tenant_id AND other.id <> e.id
            AND other.native_ref = e.native_ref
            AND other.finished_at IS NULL AND other.session_outcome IS NULL)
      ORDER BY e.id
      FOR UPDATE OF e
    ), heard AS (
      UPDATE projects_execution_runtime_bindings SET
        runtime_status = 'running', termination_reason = NULL,
        heartbeat_at = ${timestamp}, runtime_updated_at = ${timestamp}
      WHERE tenant_id = ${tenantId}
        AND execution_id IN (SELECT id FROM lost)
    )
    UPDATE projects_executions e SET
      status = 'running', finished_at = NULL, session_outcome = NULL,
      report_summary = NULL, termination_reason = NULL,
      todos_fingerprint = NULL, last_server_activity_at = ${timestamp},
      last_session_update_at = ${timestamp}, updated_at = ${timestamp}
    FROM lost
    WHERE e.tenant_id = ${tenantId} AND e.id = lost.id
    RETURNING e.id`)
  return rows.map((row) => row.id)
}

/** What one accepted entry writes on its session. */
export type StateWrite = {
  id: string
  /** The list is the one the server holds. */
  todos: boolean
  /** The stored activity line is what the machine sees. */
  confirmActivity: boolean
  /** Replaces the activity columns, all null to clear the line. */
  setActivity: boolean
  text: string | null
  kind: string | null
  source: string | null
  at: number | null
  unreadable: string | null
  model: string | null
  effort: string | null
}

/**
 * Writes every accepted entry in one statement. A confirmation moves only its
 * own time; the clocks of activity move only when the line or the model
 * changed. Rows are locked in id order, as other writers of several sessions
 * do. A process the machine sees running is recorded as heard, on a binding of
 * this machine only: only the machine that hosts a process speaks for it.
 */
export function confirmStates(
  tenantId: string,
  machineId: string,
  writes: readonly StateWrite[],
  running: readonly string[],
  timestamp: bigint
) {
  return prisma.$executeRaw(Prisma.sql`
    WITH sent AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(writes)}::jsonb) AS v(
        id text, todos boolean, "confirmActivity" boolean,
        "setActivity" boolean, text text, kind text, source text, at bigint,
        unreadable text, model text, effort text)
    ), held AS MATERIALIZED (
      SELECT e.id,
        (v."setActivity" AND (e.session_activity_text IS DISTINCT FROM v.text
            OR e.session_activity_kind IS DISTINCT FROM v.kind))
          OR (v.model IS NOT NULL
            AND e.raw_model_identifier IS DISTINCT FROM v.model)
          OR (v.effort IS NOT NULL
            AND e.raw_reasoning_effort IS DISTINCT FROM v.effort) AS changed
      FROM sent v
      JOIN projects_executions e
        ON e.tenant_id = ${tenantId} AND e.id = v.id
      WHERE e.finished_at IS NULL AND e.session_outcome IS NULL
      ORDER BY e.id
      FOR UPDATE OF e
    ), heard AS (
      UPDATE projects_execution_runtime_bindings SET
        heartbeat_at = ${timestamp}, runtime_updated_at = ${timestamp}
      WHERE tenant_id = ${tenantId} AND machine_id = ${machineId}
        AND execution_id = ANY(${[...running]}::text[])
        AND authority <> 'projects'
        AND runtime_status IN ('starting', 'connected', 'running')
    )
    UPDATE projects_executions e SET
      todos_confirmed_at = CASE
        WHEN v.todos AND e.todos_fingerprint IS NOT NULL
        THEN ${timestamp} ELSE e.todos_confirmed_at END,
      activity_confirmed_at = CASE WHEN v."confirmActivity"
        THEN ${timestamp} ELSE e.activity_confirmed_at END,
      state_unreadable = v.unreadable,
      session_activity_text = CASE WHEN v."setActivity"
        THEN v.text ELSE e.session_activity_text END,
      session_activity_kind = CASE WHEN v."setActivity"
        THEN v.kind ELSE e.session_activity_kind END,
      session_activity_source = CASE WHEN v."setActivity"
        THEN v.source ELSE e.session_activity_source END,
      session_activity_title = CASE WHEN v."setActivity"
        THEN NULL ELSE e.session_activity_title END,
      session_activity_at = CASE WHEN v."setActivity"
        THEN v.at ELSE e.session_activity_at END,
      raw_model_identifier = COALESCE(v.model, e.raw_model_identifier),
      raw_reasoning_effort = COALESCE(v.effort, e.raw_reasoning_effort),
      identity_sources = CASE
        WHEN v.model IS NULL AND v.effort IS NULL THEN e.identity_sources
        ELSE COALESCE(e.identity_sources, '{}'::jsonb) || jsonb_strip_nulls(
          jsonb_build_object(
            'model', CASE WHEN v.model IS NOT NULL THEN 'observed' END,
            'reasoningEffort',
              CASE WHEN v.effort IS NOT NULL THEN 'observed' END))
        END,
      last_server_activity_at = CASE WHEN held.changed
        THEN ${timestamp} ELSE e.last_server_activity_at END,
      last_session_update_at = CASE WHEN held.changed
        THEN ${timestamp} ELSE e.last_session_update_at END,
      updated_at = CASE WHEN held.changed
        THEN ${timestamp} ELSE e.updated_at END
    FROM held
    JOIN sent v ON v.id = held.id
    WHERE e.tenant_id = ${tenantId} AND e.id = held.id`)
}
