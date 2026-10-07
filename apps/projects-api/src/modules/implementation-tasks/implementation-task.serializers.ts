import {
  implementationTaskAttemptSchema,
  implementationTaskSchema,
  implementationTaskSyncResultSchema,
  type ImplementationTask,
  type ImplementationTaskAttempt,
  type ImplementationTaskSyncResult,
} from '@876/projects/contracts'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type {
  TaskAttemptRow,
  TaskRow,
} from './implementation-task.repository.js'

export type SerializedImplementationTask = ImplementationTask
export type SerializedImplementationTaskAttempt = ImplementationTaskAttempt
export type SerializedImplementationTaskSyncResult =
  ImplementationTaskSyncResult

export function serializeTaskAttempt(
  row: TaskAttemptRow
): ImplementationTaskAttempt {
  return implementationTaskAttemptSchema.parse({
    ...row,
    object: 'projects.implementation-task-attempt',
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

export function serializeImplementationTask(row: TaskRow): ImplementationTask {
  return implementationTaskSchema.parse({
    ...row,
    object: 'projects.implementation-task',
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
}): ImplementationTaskSyncResult {
  return implementationTaskSyncResultSchema.parse({
    object: 'projects.implementation-task-sync-result',
    ...result,
  })
}
