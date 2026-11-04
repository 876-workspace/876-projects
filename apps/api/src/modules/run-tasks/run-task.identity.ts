/** One canonical entry per task, carrying its most recent attempt status. */
export function canonicalTaskAttempts(
  attempts: readonly {
    taskId: string
    status: string
    updatedAt: bigint | number
  }[]
) {
  const groups = new Map<
    string,
    { id: string; status: string; aliases: string[] }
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
      })
  return [...groups.values()]
}
