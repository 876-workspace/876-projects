export type FindingMention = {
  raw: string
  ref: string
  kind: 'label' | 'id'
}

const MENTION = /\[\[finding:([A-Za-z0-9][A-Za-z0-9_-]*)\]\]/g
const LABEL = /^F\d{1,4}$/i

/** A fresh global copy of the mention pattern: group 1 is the label or id. */
export function findingMentionPattern(): RegExp {
  return new RegExp(MENTION.source, MENTION.flags)
}

/** `F01` is a label inside one Execution; anything else is a finding id. */
export function findingMentionKind(ref: string): 'label' | 'id' {
  return LABEL.test(ref) ? 'label' : 'id'
}

/** `[[finding:F01]]` (label) and `[[finding:<id>]]`; deduplicated, in order. */
export function parseFindingMentions(markdown: string): FindingMention[] {
  const seen = new Set<string>()
  const out: FindingMention[] = []
  for (const match of markdown.matchAll(MENTION)) {
    const ref = match[1]!
    const kind = findingMentionKind(ref)
    const key = `${kind}:${kind === 'label' ? ref.toUpperCase() : ref}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ raw: match[0], ref, kind })
  }
  return out
}
