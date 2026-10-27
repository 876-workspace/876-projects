import {
  runTaskAttemptSchema,
  runTaskSchema,
  type RunTask,
  type RunTaskAttempt,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { TaskAttemptRow, TaskRow } from './run-task.repository.js'

export type SerializedRunTask = RunTask
export type SerializedRunTaskAttempt = RunTaskAttempt

/** Execution lifecycle is authoritative; telemetry and worker todos are not. */
export function serializeTaskWorkers(
  rows: readonly {
    id: string
    assignedIssueId?: string | null
    status: string
    sessionStage?: string | null
    stepId: string | null
    briefId: string | null
  }[],
  issueId: string
) {
  const workerExecutions = rows.map((row) => ({
    id: row.id,
    issueId: row.assignedIssueId ?? issueId,
    status: row.status,
    stage: row.sessionStage ?? null,
    stepId: row.stepId,
    briefId: row.briefId,
  }))
  const statuses = rows.map((row) => row.status)
  const workerStatus =
    [
      'running',
      'queued',
      'failed',
      'interrupted',
      'cancelled',
      'canceled',
    ].find((status) => statuses.includes(status)) ??
    (statuses.length && statuses.every((status) => status === 'completed')
      ? 'completed'
      : (statuses[0] ?? null))
  return { workerExecutions, workerStatus }
}

export function serializeTaskAttempt(row: TaskAttemptRow): RunTaskAttempt {
  return runTaskAttemptSchema.parse({
    ...row,
    object: 'projects.run-task-attempt',
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeRunTask(row: TaskRow): RunTask {
  return runTaskSchema.parse({
    ...row,
    ...serializeTaskWorkers(row.workerExecutions ?? [], row.issueId),
    object: 'projects.run-task',
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    canceledAt: nullableFromDbUnixSeconds(row.canceledAt),
    runAttempt: row.runAttempt ? serializeTaskAttempt(row.runAttempt) : null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}
