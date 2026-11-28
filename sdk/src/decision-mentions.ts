export type DecisionMention = { planKey: string | null; number: number; projectNumber?: true }

export function formatProjectDecisionNumber(number: number): string {
  return `#${String(number).padStart(4, '0')}`
}

export function parseProjectDecisionNumber(value: string): number | null {
  if (!/^#?\d+$/.test(value)) return null
  const number = Number(value.replace(/^#/, ''))
  return Number.isInteger(number) && number > 0 && number <= 2_147_483_647
    ? number
    : null
}

const MENTION =
  /\[\[decision:(?:([A-Za-z0-9][A-Za-z0-9_-]*)\/)?[D#]?0*(\d{1,10})\]\]/gi

/** A fresh global copy of the mention pattern: group 1 is the plan key, group 2 the number. */
export function decisionMentionPattern(): RegExp {
  return new RegExp(MENTION.source, MENTION.flags)
}

/** `[[decision:D08]]`, `[[decision:8]]`, `[[decision:PLAN-KEY/D08]]`; deduplicated, in order. */
export function parseDecisionMentions(markdown: string): DecisionMention[] {
  const seen = new Set<string>()
  const out: DecisionMention[] = []
  for (const match of markdown.matchAll(MENTION)) {
    const number = parseProjectDecisionNumber(match[2])
    if (number === null) continue
    const projectNumber = /^\[\[decision:#/i.test(match[0])
    const mention: DecisionMention = {
      planKey: match[1] ?? null,
      number,
      ...(projectNumber ? { projectNumber: true } : {}),
    }
    const key = `${projectNumber ? '#' : mention.planKey ?? ''}/${number}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(mention)
  }
  return out
}
