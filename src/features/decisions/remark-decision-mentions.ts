import { decisionMentionPattern } from '@876/projects/decision-mentions'

type MarkdownNode = {
  type: string
  value?: string
  url?: string
  children?: MarkdownNode[]
}

const SKIPPED = new Set(['code', 'inlineCode', 'link', 'linkReference'])

function splitText(value: string): MarkdownNode[] | null {
  const pattern = decisionMentionPattern()
  const parts: MarkdownNode[] = []
  let last = 0
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last)
      parts.push({ type: 'text', value: value.slice(last, index) })
    const planKey = match[1] ?? ''
    const label = match[0].slice('[[decision:'.length, -']]'.length)
    parts.push({
      type: 'link',
      url: `decision:${planKey}/${Number(match[2])}`,
      children: [{ type: 'text', value: label }],
    })
    last = index + match[0].length
  }
  if (parts.length === 0) return null
  if (last < value.length)
    parts.push({ type: 'text', value: value.slice(last) })
  return parts
}

function visit(node: MarkdownNode) {
  if (!node.children || SKIPPED.has(node.type)) return
  const next: MarkdownNode[] = []
  for (const child of node.children) {
    const replacement =
      child.type === 'text' && child.value !== undefined
        ? splitText(child.value)
        : null
    if (replacement) next.push(...replacement)
    else {
      visit(child)
      next.push(child)
    }
  }
  node.children = next
}

/** Turns `[[decision:D08]]` mentions in text into `decision:<planKey>/<number>` links. */
export function remarkDecisionMentions() {
  return (tree: MarkdownNode) => visit(tree)
}
