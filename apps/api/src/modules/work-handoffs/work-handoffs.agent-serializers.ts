import { itemIssues, type WorkHandoffRow } from './work-handoffs.repository.js'

/**
 * What the agent sees of its handoff. It holds no ids: the agent names an item
 * by its number, and has no use for anything else in Projects.
 */
export function serializeAgentItem(row: WorkHandoffRow['items'][number]) {
  return {
    item: row.position,
    brief: row.brief.key,
    title: row.brief.title,
    issue: itemIssues(row)[0]?.identifier ?? null,
    status: row.status,
    message: row.message,
    pullRequest: row.pullRequestUrl,
  }
}
export type AgentItem = ReturnType<typeof serializeAgentItem>

export function nextAgentItem(row: WorkHandoffRow): AgentItem | null {
  const next = row.items.find((item) => item.status === 'waiting')
  return next ? serializeAgentItem(next) : null
}

export function serializeAgentHandoff(row: WorkHandoffRow) {
  return {
    title: row.title,
    project: row.project.key,
    status: row.status,
    items: row.items.map(serializeAgentItem),
    next: nextAgentItem(row),
  }
}

/** A Brief as the file an agent would read, with its title when the text has none. */
export function briefMarkdown(brief: {
  title: string
  bodyMarkdown: string
}): string {
  const text = brief.bodyMarkdown.trim()
  return `${/^#\s/.test(text) ? '' : `# ${brief.title}\n\n`}${text}\n`
}

export function decisionsMarkdown(
  decisions: {
    number: number | null
    title: string
    status: string
    bodyMarkdown: string
    consequencesMarkdown: string
  }[]
): string {
  return decisions
    .map((decision) => {
      const number =
        decision.number === null
          ? ''
          : `D${String(decision.number).padStart(2, '0')}: `
      const consequences = decision.consequencesMarkdown.trim()
      return [
        `# ${number}${decision.title}`,
        `Status: ${decision.status}`,
        decision.bodyMarkdown.trim(),
        consequences && `## Consequences\n\n${consequences}`,
      ]
        .filter(Boolean)
        .join('\n\n')
    })
    .map((text) => `${text}\n`)
    .join('\n')
}
