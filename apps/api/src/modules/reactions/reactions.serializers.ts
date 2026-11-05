export const REACTOR_SAMPLE_LIMIT = 10

export type ReactionRow = {
  subjectId: string
  emoji: string
  userId: string
}

export type ReactionSummary = {
  emoji: string
  count: number
  reactedByMe: boolean
  /** The first reactors (oldest first), for tooltips. */
  userIds: string[]
}

/** Aggregates rows (oldest first) into per-subject, per-emoji summaries. */
export function summarizeReactions(
  rows: readonly ReactionRow[],
  viewerUserId: string | null
): Map<string, ReactionSummary[]> {
  const bySubject = new Map<string, Map<string, ReactionSummary>>()
  for (const row of rows) {
    let emojis = bySubject.get(row.subjectId)
    if (!emojis) {
      emojis = new Map()
      bySubject.set(row.subjectId, emojis)
    }
    let summary = emojis.get(row.emoji)
    if (!summary) {
      summary = {
        emoji: row.emoji,
        count: 0,
        reactedByMe: false,
        userIds: [],
      }
      emojis.set(row.emoji, summary)
    }
    summary.count += 1
    if (viewerUserId !== null && row.userId === viewerUserId)
      summary.reactedByMe = true
    if (summary.userIds.length < REACTOR_SAMPLE_LIMIT)
      summary.userIds.push(row.userId)
  }
  return new Map(
    [...bySubject].map(([subjectId, emojis]) => [subjectId, [...emojis.values()]])
  )
}

export type SerializedReactionToggle = {
  object: 'projects.reaction'
  subjectType: string
  subjectId: string
  emoji: string
  active: boolean
  reactions: ReactionSummary[]
}
