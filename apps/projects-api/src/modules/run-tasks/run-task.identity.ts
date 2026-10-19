// A named native list and its external IDs survive a session takeover. Empty
// lists and matching titles do not establish identity and must never be merged.
export function canonicalTaskAttempts(
  attempts: readonly {
    taskId: string
    status: string
    updatedAt: bigint | number
    syncLinks: readonly {
      harnessKey: string
      externalListId: string
      externalTaskId: string
    }[]
  }[]
) {
  const parents = new Map(
    attempts.map((attempt) => [attempt.taskId, attempt.taskId])
  )
  const root = (id: string): string => {
    let current = id
    while (parents.get(current) !== current) current = parents.get(current)!
    return current
  }
  const identities = new Map<string, string>()
  for (const attempt of attempts)
    for (const link of attempt.syncLinks) {
      if (!link.externalListId) continue
      const identity = JSON.stringify([
        link.harnessKey,
        link.externalListId,
        link.externalTaskId,
      ])
      const previous = identities.get(identity)
      if (previous) parents.set(root(attempt.taskId), root(previous))
      else identities.set(identity, attempt.taskId)
    }
  const groups = new Map<
    string,
    { id: string; status: string; aliases: string[] }
  >()
  for (const attempt of [...attempts].sort(
    (a, b) =>
      Number(b.updatedAt) - Number(a.updatedAt) ||
      a.taskId.localeCompare(b.taskId)
  )) {
    const id = root(attempt.taskId)
    const existing = groups.get(id)
    if (existing) existing.aliases.push(attempt.taskId)
    else
      groups.set(id, { id, status: attempt.status, aliases: [attempt.taskId] })
  }
  return [...groups.values()]
}
