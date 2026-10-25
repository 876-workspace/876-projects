import type { RichDocInlineNode, RichDocMark, RichDocRichText } from './schema.js'
import { isAllowedRichDocUrl } from './urls.js'
import { pushLoss, type RichDocLoss } from './markdown-contracts.js'

// Inline parsing: escapes, code spans, bold/italic/strike, links, mentions.

const MENTION_PATTERN = /^@\[([^\][\n]{1,100})\]\(user:([^)\s\n]{1,200})\)/
const AUTOLINK_PATTERN = /^<(https?:\/\/[^<>\s\n]+|mailto:[^<>\s\n]+)>/

interface InlineParse {
  nodes: RichDocInlineNode[]
  consumed: number
}

function appendText(
  nodes: RichDocInlineNode[],
  text: string,
  marks: RichDocMark[]
): void {
  if (text.length === 0) return
  const last = nodes[nodes.length - 1]
  if (
    last?.type === 'text' &&
    JSON.stringify(last.marks ?? []) === JSON.stringify(marks)
  ) {
    last.text += text
    return
  }
  nodes.push(
    marks.length > 0
      ? { type: 'text', text, marks: [...marks] }
      : { type: 'text', text }
  )
}

function findClosing(text: string, start: number, delimiter: string): number {
  let index = start
  while (index < text.length) {
    if (text[index] === '\\') {
      index += 2
      continue
    }
    if (text.startsWith(delimiter, index)) return index
    index += 1
  }
  return -1
}

function parseLinkTarget(raw: string): {
  href: string
  title?: string
  consumed: number
} | null {
  // raw starts after '](' — read href with balanced parens, optional
  // "title", then ')'.
  let index = 0
  let depth = 0
  while (index < raw.length) {
    const char = raw[index] as string
    if (char === '(') depth += 1
    else if (char === ')') {
      if (depth === 0) break
      depth -= 1
    } else if (/\s/.test(char)) break
    index += 1
  }
  const href = raw.slice(0, index)
  if (href.length === 0) return null
  let rest = raw.slice(index).trimStart()
  let title: string | undefined
  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1)
    if (end === -1) return null
    title = rest.slice(1, end)
    rest = rest.slice(end + 1).trimStart()
  } else if (rest.startsWith("'")) {
    const end = rest.indexOf("'", 1)
    if (end === -1) return null
    title = rest.slice(1, end)
    rest = rest.slice(end + 1).trimStart()
  }
  if (!rest.startsWith(')')) return null
  return { href, title, consumed: raw.length - rest.length + 1 }
}

export function unescapeMarkdown(text: string): string {
  return text.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1')
}

function parseInlineInner(
  text: string,
  marks: RichDocMark[],
  losses: RichDocLoss[],
  line: number | undefined,
  definitions: ReadonlyMap<string, { href: string; title?: string }>
): RichDocInlineNode[] {
  const nodes: RichDocInlineNode[] = []
  let buffer = ''
  let index = 0

  const flush = () => {
    appendText(nodes, buffer, marks)
    buffer = ''
  }

  while (index < text.length) {
    const rest = text.slice(index)
    const char = text[index] as string

    if (char === '\\' && index + 1 < text.length) {
      buffer += unescapeMarkdown(text.slice(index, index + 2))
      index += 2
      continue
    }

    if (char === '`') {
      const run = /^`+/.exec(rest)?.[0] as string
      const close = findClosing(text, index + run.length, run)
      if (close === -1) {
        buffer += run
        index += run.length
        continue
      }
      flush()
      const code = text.slice(index + run.length, close).replace(/\n/g, ' ')
      appendText(nodes, code, [...marks, { type: 'code' }])
      index = close + run.length
      continue
    }

    const mention = MENTION_PATTERN.exec(rest)
    if (mention?.[1] && mention[2]) {
      flush()
      nodes.push({ type: 'mention', userId: mention[2], label: mention[1] })
      index += mention[0].length
      continue
    }

    const autolink = AUTOLINK_PATTERN.exec(rest)
    if (autolink?.[1]) {
      const href = autolink[1]
      flush()
      if (isAllowedRichDocUrl(href, 'link')) {
        appendText(nodes, href, [...marks, { type: 'link', href }])
      } else {
        appendText(nodes, href, marks)
        pushLoss(losses, {
          code: 'markdown/unsupported-inline',
          message: `Dropped unsafe autolink protocol; kept "${href}" as text.`,
          line,
          snippet: href.slice(0, 120),
        })
      }
      index += autolink[0].length
      continue
    }

    if (rest.startsWith('![') || char === '[') {
      const parsed = parseBracket(rest, marks, losses, line, definitions)
      if (parsed) {
        flush()
        nodes.push(...parsed.nodes)
        index += parsed.consumed + (rest.startsWith('![') ? 1 : 0)
        continue
      }
      buffer += char
      index += 1
      continue
    }

    if (rest.startsWith('~~')) {
      const close = findClosing(text, index + 2, '~~')
      if (close === -1 || close === index + 2) {
        buffer += '~~'
        index += 2
        continue
      }
      flush()
      nodes.push(
        ...parseInlineInner(
          text.slice(index + 2, close),
          [...marks, { type: 'strike' }],
          losses,
          line,
          definitions
        )
      )
      index = close + 2
      continue
    }

    if (rest.startsWith('**') || rest.startsWith('__')) {
      const delimiter = rest.slice(0, 2)
      const close = findClosing(text, index + 2, delimiter)
      if (close === -1 || close === index + 2) {
        buffer += delimiter
        index += 2
        continue
      }
      flush()
      nodes.push(
        ...parseInlineInner(
          text.slice(index + 2, close),
          [...marks, { type: 'bold' }],
          losses,
          line,
          definitions
        )
      )
      index = close + 2
      continue
    }

    if (char === '*' || char === '_') {
      const close = findClosing(text, index + 1, char)
      if (close === -1 || close === index + 1) {
        buffer += char
        index += 1
        continue
      }
      flush()
      nodes.push(
        ...parseInlineInner(
          text.slice(index + 1, close),
          [...marks, { type: 'italic' }],
          losses,
          line,
          definitions
        )
      )
      index = close + 1
      continue
    }

    if (char === '<') {
      const htmlMatch = /^<\/?[A-Za-z][^<>\n]*>/.exec(rest)
      if (htmlMatch) {
        flush()
        pushLoss(losses, {
          code: 'markdown/unsupported-inline',
          message: 'Stripped inline HTML tag; kept surrounding text.',
          line,
          snippet: htmlMatch[0].slice(0, 120),
        })
        index += htmlMatch[0].length
        continue
      }
      buffer += char
      index += 1
      continue
    }

    buffer += char
    index += 1
  }

  flush()
  return nodes
}

function parseBracket(
  rest: string,
  marks: RichDocMark[],
  losses: RichDocLoss[],
  line: number | undefined,
  definitions: ReadonlyMap<string, { href: string; title?: string }>
): InlineParse | null {
  const isImage = rest.startsWith('![')
  const inner = isImage ? rest.slice(1) : rest
  const close = findClosing(inner, 1, ']')
  if (close === -1) return null
  const label = inner.slice(1, close)
  const after = inner.slice(close + 1)

  let href: string | undefined
  let title: string | undefined
  let consumed = close + 1
  if (after.startsWith('(')) {
    const target = parseLinkTarget(after.slice(1))
    if (!target) return null
    href = target.href
    title = target.title
    consumed += target.consumed + 1
  } else {
    const refMatch = /^\[([^\][\n]*)\]/.exec(after)
    const key = (refMatch?.[1] || label).trim().toLowerCase()
    const definition = definitions.get(key)
    if (!definition) return null
    href = definition.href
    title = definition.title
    consumed += refMatch?.[0].length ?? 0
  }
  if (title !== undefined && title.length > 0) {
    pushLoss(losses, {
      code: 'markdown/degraded',
      message: 'Link title attribute dropped; kept link text and target.',
      line,
      snippet: title.slice(0, 120),
    })
  }

  if (isImage) {
    // Images are blocks in RichDoc; an inline image keeps its alt text.
    pushLoss(losses, {
      code: 'markdown/unsupported-inline',
      message: 'Inline image kept as alt text; images are blocks.',
      line,
      snippet: label.slice(0, 120),
    })
    return {
      nodes: parseInlineInner(label, marks, losses, line, definitions),
      consumed,
    }
  }

  const children = parseInlineInner(label, marks, losses, line, definitions)
  if (!isAllowedRichDocUrl(href, 'link')) {
    pushLoss(losses, {
      code: 'markdown/unsupported-inline',
      message: `Dropped unsafe link protocol; kept "${href}" as text.`,
      line,
      snippet: href.slice(0, 120),
    })
    return { nodes: children, consumed }
  }
  const linkMark: RichDocMark = { type: 'link', href }
  const linked = children.map((node): RichDocInlineNode => {
    if (node.type !== 'text') return node
    return { ...node, marks: [...(node.marks ?? []), linkMark] }
  })
  return { nodes: linked, consumed }
}

export function parseRichText(
  text: string,
  losses: RichDocLoss[],
  line: number | undefined,
  definitions: ReadonlyMap<string, { href: string; title?: string }>
): RichDocRichText {
  // No pre-unescape: the scanner consumes backslash escapes inline so an
  // escaped '\*' never becomes emphasis and '\<' never becomes a tag.
  return parseInlineInner(text, [], losses, line, definitions)
}
