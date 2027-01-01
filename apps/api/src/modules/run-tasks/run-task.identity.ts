/** One canonical entry per task, carrying its most recent attempt status. */
export function canonicalTaskAttempts(
  attempts: readonly {
    taskId: string
    status: string
    updatedAt: bigint | number
    task?: { taskClass?: string | null }
  }[]
) {
  const groups = new Map<
    string,
    {
      id: string
      status: string
      aliases: string[]
      taskClass?: string | null
    }
  >()
  for (const attempt of [...attempts].sort(
    (a, b) =>
      Number(b.updatedAt) - Number(a.updatedAt) ||
      a.taskId.localeCompare(b.taskId)
  ))
    if (!groups.has(attempt.taskId))
      groups.set(attempt.taskId, {
        id: attempt.taskId,
        status: attempt.status,
        aliases: [attempt.taskId],
        taskClass: attempt.task?.taskClass,
      })
  return [...groups.values()]
}
