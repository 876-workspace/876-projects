export type DecisionMention = { planKey: string | null; number: number }

const MENTION =
  /\[\[decision:(?:([A-Za-z0-9][A-Za-z0-9_-]*)\/)?D?0*(\d{1,4})\]\]/gi

/** A fresh global copy of the mention pattern: group 1 is the plan key, group 2 the number. */
export function decisionMentionPattern(): RegExp {
  return new RegExp(MENTION.source, MENTION.flags)
}

/** `[[decision:D08]]`, `[[decision:8]]`, `[[decision:PLAN-KEY/D08]]`; deduplicated, in order. */
export function parseDecisionMentions(markdown: string): DecisionMention[] {
  const seen = new Set<string>()
  const out: DecisionMention[] = []
  for (const match of markdown.matchAll(MENTION)) {
    const mention = { planKey: match[1] ?? null, number: Number(match[2]) }
    const key = `${mention.planKey ?? ''}/${mention.number}`
    if (mention.number < 1 || seen.has(key)) continue
    seen.add(key)
    out.push(mention)
  }
  return out
}
