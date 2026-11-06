type TaskTimes = {
  startedAt: bigint | null
  completedAt: bigint | null
  canceledAt: bigint | null
}

export function taskLifecycleTimestamps(
  status: string,
  existing: TaskTimes,
  timestamp: bigint,
  overrides: Partial<TaskTimes> = {}
): TaskTimes {
  return {
    startedAt:
      overrides.startedAt !== undefined
        ? overrides.startedAt
        : (existing.startedAt ??
          (['in-progress', 'completed'].includes(status) ? timestamp : null)),
    completedAt:
      overrides.completedAt !== undefined
        ? overrides.completedAt
        : status === 'completed'
          ? (existing.completedAt ?? timestamp)
          : null,
    canceledAt:
      overrides.canceledAt !== undefined
        ? overrides.canceledAt
        : status === 'canceled'
          ? (existing.canceledAt ?? timestamp)
          : null,
  }
}
