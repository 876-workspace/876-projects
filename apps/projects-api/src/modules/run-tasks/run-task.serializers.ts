import {
  runTaskAttemptSchema,
  runTaskSchema,
  runTaskSyncResultSchema,
  type RunTask,
  type RunTaskAttempt,
  type RunTaskSyncResult,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { TaskAttemptRow, TaskRow } from './run-task.repository.js'

export type SerializedRunTask = RunTask
export type SerializedRunTaskAttempt = RunTaskAttempt
export type SerializedRunTaskSyncResult = RunTaskSyncResult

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
    object: 'projects.run-task',
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    canceledAt: nullableFromDbUnixSeconds(row.canceledAt),
    runAttempt: row.runAttempt ? serializeTaskAttempt(row.runAttempt) : null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeTaskSyncResult(result: {
  created: string[]
  updated: string[]
  unchanged: string[]
  removed: string[]
  revision: number
}): RunTaskSyncResult {
  return runTaskSyncResultSchema.parse({
    object: 'projects.run-task-sync-result',
    ...result,
  })
}
