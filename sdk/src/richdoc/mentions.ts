import type { RichDoc } from './schema.js'

/**
 * Collects mentioned user ids from the validated inline nodes of a RichDoc.
 * Any object with a `mention` shape inside validated JSON is a real mention
 * node — validation has already fixed where such nodes may appear — so a
 * structural walk stays complete as blocks evolve. Script/artifact sources
 * cannot smuggle mentions: the comment profile excludes executable blocks,
 * and code content is plain text, never mention-shaped objects.
 */
export function richDocMentionedUserIds(
  doc: RichDoc,
  selfUserId?: string | null
): string[] {
  const seen = new Set<string>()
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (typeof value !== 'object' || value === null) return
    const record = value as Record<string, unknown>
    if (
      record.type === 'mention' &&
      typeof record.userId === 'string' &&
      record.userId.trim() !== '' &&
      record.userId !== selfUserId
    )
      seen.add(record.userId)
    for (const key of Object.keys(record)) visit(record[key])
  }
  visit(doc.blocks)
  return [...seen]
}
