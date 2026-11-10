import { findingMentionPattern } from '@876/projects/finding-mentions'

type MarkdownNode = {
  type: string
  value?: string
  url?: string
  children?: MarkdownNode[]
}

const SKIPPED = new Set(['code', 'inlineCode', 'link', 'linkReference'])

function splitText(value: string): MarkdownNode[] | null {
  const parts: MarkdownNode[] = []
  let last = 0
  for (const match of value.matchAll(findingMentionPattern())) {
    const index = match.index ?? 0
    if (index > last)
      parts.push({ type: 'text', value: value.slice(last, index) })
    parts.push({
      type: 'link',
      url: `finding:${match[1]}`,
      children: [{ type: 'text', value: match[1] }],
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

/** Turns `[[finding:F01]]` mentions in text into `finding:<ref>` links. */
export function remarkFindingMentions() {
  return (tree: MarkdownNode) => visit(tree)
}
