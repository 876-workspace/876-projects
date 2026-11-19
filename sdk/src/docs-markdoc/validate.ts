import Markdoc from '@markdoc/markdoc'
import type { Node } from '@markdoc/markdoc'
import { parseMarkdoc } from './parse.js'
import {
  MARKDOC_ATTRIBUTE_MAX_DEPTH,
  MARKDOC_CONFIG,
  MARKDOC_TAG_NAMES,
  MARKDOC_TAG_REGISTRY,
  isAllowedMarkdocTag,
  isDisabledMarkdocTag,
  isForbiddenMarkdocAttribute,
  type MarkdocTagDefinition,
  type MarkdocTagName,
} from './schema.js'

export type MarkdocValidationErrorCode =
  | 'unknown-tag'
  | 'disabled-tag'
  | 'forbidden-attribute'
  | 'unknown-attribute'
  | 'missing-attribute'
  | 'invalid-attribute'
  | 'duplicate-attribute'
  | 'disallowed-child'
  | 'invalid-parent'
  | 'max-depth-exceeded'
  | 'self-closing-has-children'
  | 'raw-html'
  | 'forbidden-url'
  | 'expression-not-allowed'
  | 'syntax-error'
  | 'invalid-reference'

export type MarkdocValidationError = {
  code: MarkdocValidationErrorCode
  /** The Markdoc tag (e.g. "endpoint"), raw HTML tag (e.g. "<div>"), or Markdown node type. */
  tag: string
  /** 1-based source line number. */
  line: number
  /** One plain sentence naming the line, the tag, what is wrong, and the exact fix. */
  message: string
  /** Concise fix action matching the teaching message. */
  fixHint: string
}

export type MarkdocValidationResult = {
  valid: boolean
  errors: MarkdocValidationError[]
  ast: Node
}

const ALLOWED_TAGS_LIST = MARKDOC_TAG_NAMES.join(', ')

const INLINE_MARKDOWN_NODES = new Set<string>([
  'text',
  'code',
  'strong',
  'em',
  's',
  'link',
  'image',
  'hardbreak',
  'softbreak',
  'comment',
])

const TS_PRIMITIVE_GENERICS = new Set([
  'string',
  'number',
  'boolean',
  'unknown',
  'any',
  'void',
  'never',
  'null',
  'undefined',
  'bigint',
  'symbol',
  'object',
])

// Common HTML element names that should never be mistaken for TypeScript generics
// even if written in uppercase (e.g. `<DIV>`, `<SCRIPT>`).
const KNOWN_HTML_TAGS = new Set([
  'a',
  'abbr',
  'address',
  'area',
  'article',
  'aside',
  'audio',
  'b',
  'base',
  'bdi',
  'bdo',
  'blockquote',
  'body',
  'br',
  'button',
  'canvas',
  'caption',
  'center',
  'cite',
  'code',
  'col',
  'colgroup',
  'data',
  'datalist',
  'dd',
  'del',
  'details',
  'dfn',
  'dialog',
  'div',
  'dl',
  'dt',
  'em',
  'embed',
  'fieldset',
  'figcaption',
  'figure',
  'font',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'head',
  'header',
  'hr',
  'html',
  'i',
  'iframe',
  'img',
  'input',
  'ins',
  'kbd',
  'label',
  'legend',
  'li',
  'link',
  'main',
  'map',
  'mark',
  'marquee',
  'math',
  'menu',
  'meta',
  'meter',
  'nav',
  'noscript',
  'ol',
  'optgroup',
  'option',
  'output',
  'p',
  'param',
  'picture',
  'pre',
  'progress',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'script',
  'search',
  'section',
  'select',
  'slot',
  'small',
  'source',
  'span',
  'strong',
  'style',
  'sub',
  'summary',
  'sup',
  'svg',
  'table',
  'tbody',
  'td',
  'template',
  'textarea',
  'tfoot',
  'th',
  'thead',
  'time',
  'title',
  'tr',
  'track',
  'u',
  'ul',
  'var',
  'video',
  'wbr',
])

function stripTrailingPeriods(text: string): string {
  return text.replace(/\.+\s*$/, '').replace(/\s+/g, ' ').trim()
}

function tagLabel(name: string): string {
  return `{% ${name} %}`
}

function lineOf(node: Node, fallbackLine = 1): number {
  if (node.lines.length > 0 && typeof node.lines[0] === 'number') {
    return node.lines[0] + 1
  }
  if (typeof node.location?.start?.line === 'number') {
    return node.location.start.line + 1
  }
  return fallbackLine
}

function formatAllowedAttributes(def: MarkdocTagDefinition): string {
  return Object.keys(def.attributes).join(', ')
}

function isAstVariable(value: unknown): value is {
  $$mdtype: 'Variable'
  path: Array<string | number>
} {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$mdtype?: unknown }).$$mdtype === 'Variable'
  )
}

function isAstFunction(value: unknown): value is {
  $$mdtype: 'Function'
  name: string
  parameters: Record<string, unknown>
} {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { $$mdtype?: unknown }).$$mdtype === 'Function'
  )
}

function unwrapPureTagParagraph(node: Node): Node[] | null {
  if (node.type !== 'paragraph' || node.children.length !== 1) return null
  const inline = node.children[0]
  if (!inline || inline.type !== 'inline') return null
  const tags: Node[] = []
  for (const child of inline.children) {
    if (child.type === 'tag') {
      tags.push(child)
    } else if (
      child.type === 'softbreak' ||
      child.type === 'hardbreak' ||
      child.type === 'comment'
    ) {
      continue
    } else if (
      child.type === 'text' &&
      typeof child.attributes.content === 'string' &&
      child.attributes.content.trim() === ''
    ) {
      continue
    } else {
      return null
    }
  }
  return tags.length > 0 ? tags : null
}

function findDirectLogicalParent(parents: Node[]): Node | null {
  for (let i = parents.length - 1; i >= 0; i -= 1) {
    const ancestor = parents[i]!
    if (ancestor.type === 'inline' || ancestor.type === 'paragraph') {
      continue
    }
    return ancestor
  }
  return null
}

function collectInlineTags(node: Node, out: Array<{ node: Node; line: number }>, startLine: number): number {
  let currentLine = startLine
  for (const child of node.children) {
    if (child.type === 'softbreak' || child.type === 'hardbreak') {
      currentLine += 1
      continue
    }
    if (child.type === 'tag') {
      out.push({ node: child, line: currentLine })
      continue
    }
    if (child.type === 'text' && typeof child.attributes.content === 'string') {
      const breaks = child.attributes.content.split('\n').length - 1
      currentLine += breaks
      continue
    }
    if (child.children.length > 0) {
      currentLine = collectInlineTags(child, out, currentLine)
    }
  }
  return currentLine
}

function isPlainCodeParagraph(node: Node): boolean {
  if (node.type !== 'paragraph') return false
  for (const child of node.children) {
    if (child.type !== 'inline') return false
    for (const inlineChild of child.children) {
      if (inlineChild.type === 'tag') return false
      if (!INLINE_MARKDOWN_NODES.has(inlineChild.type)) return false
    }
  }
  return true
}

function hasOnlyInlineContent(children: Node[]): {
  ok: boolean
  offender?: Node
} {
  for (const child of children) {
    if (child.type === 'comment' || child.type === 'error') continue
    if (INLINE_MARKDOWN_NODES.has(child.type)) continue
    if (child.type === 'inline') {
      const nested = hasOnlyInlineContent(child.children)
      if (!nested.ok) return nested
      continue
    }
    if (child.type === 'paragraph') {
      const nested = hasOnlyInlineContent(child.children)
      if (!nested.ok) return nested
      continue
    }
    return { ok: false, offender: child }
  }
  return { ok: true }
}

function isLikelyTypeScriptGeneric(
  text: string,
  matchIndex: number,
  tagName: string,
  rest: string
): boolean {
  if (rest !== '') return false
  if (matchIndex === 0) return false
  const prevChar = text[matchIndex - 1]!
  if (!/[A-Za-z0-9_$]/.test(prevChar)) return false
  if (tagName.includes('-')) return false
  // Explicit closing tag in the same text means HTML, not a generic parameter.
  if (new RegExp(`</${tagName}\\s*>`, 'i').test(text.slice(matchIndex))) {
    return false
  }
  const lower = tagName.toLowerCase()
  if (KNOWN_HTML_TAGS.has(lower)) return false
  return /^[A-Z]/.test(tagName) || TS_PRIMITIVE_GENERICS.has(tagName)
}

const FORBIDDEN_URL_SCHEME_RE = /^\s*(?:javascript|data|vbscript):/i

function isForbiddenUrlScheme(url: string): boolean {
  if (FORBIDDEN_URL_SCHEME_RE.test(url)) return true
  const normalized = url
    .replace(/%(?:0[0-9a-f]|1[0-9a-f]|7f)/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
  return FORBIDDEN_URL_SCHEME_RE.test(normalized)
}

function formatUrlSnippet(url: string): string {
  const trimmed = url.trim().replace(/\s+/g, ' ')
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed
}

function findForbiddenUrlsInText(
  text: string,
  startLine: number,
  precedingInlineText: string
): Array<{ kind: 'link' | 'image'; url: string; line: number }> {
  const hits: Array<{ kind: 'link' | 'image'; url: string; line: number }> = []
  const lines = text.split('\n')

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx]!
    const lineNum = startLine + idx
    const coveredBracketIndices = new Set<number>()

    // 1. Markdown inline link/image downgraded to text by markdown-it's validateLink
    const inlineLinkRe =
      /(!?)\[[^\]\n]*\]\(\s*<?\s*((?:javascript|data|vbscript):(?:[^()\s>\n]|\([^()\s>\n]*\))*)/gi
    for (const match of lineText.matchAll(inlineLinkRe)) {
      const full = match[0]
      const bang = match[1]
      const url = match[2]!
      const closeBracketIdx = (match.index ?? 0) + full.indexOf('](')
      coveredBracketIndices.add(closeBracketIdx)
      hits.push({
        kind: bang === '!' ? 'image' : 'link',
        url,
        line: lineNum,
      })
    }

    // 2. Split-inline link/image tail (e.g. `[**text**](javascript:alert(1))`)
    const tailLinkRe =
      /\]\(\s*<?\s*((?:javascript|data|vbscript):(?:[^()\s>\n]|\([^()\s>\n]*\))*)/gi
    for (const match of lineText.matchAll(tailLinkRe)) {
      const idxPos = match.index ?? 0
      if (coveredBracketIndices.has(idxPos)) continue
      const url = match[1]!
      const kind: 'link' | 'image' =
        idx === 0 && /!\[[^\]\n]*$/.test(precedingInlineText) ? 'image' : 'link'
      hits.push({ kind, url, line: lineNum })
    }

    // 3. Reference-style link definition (`[id]: javascript:...`)
    const refDefMatch = lineText.match(
      /^\s*\[[^\]\n]+\]:\s*<?\s*((?:javascript|data|vbscript):[^\s>\n]*)/i
    )
    if (refDefMatch?.[1]) {
      hits.push({ kind: 'link', url: refDefMatch[1], line: lineNum })
    }

    // 4. Autolink (`<javascript:...>`)
    const autoLinkRe = /<\s*((?:javascript|data|vbscript):[^>\s\n]*)>/gi
    for (const match of lineText.matchAll(autoLinkRe)) {
      hits.push({ kind: 'link', url: match[1]!, line: lineNum })
    }
  }

  return hits
}

function findRawHtmlInText(
  text: string,
  startLine: number
): Array<{ tag: string; snippet: string; line: number }> {
  const hits: Array<{ tag: string; snippet: string; line: number }> = []
  const openedOnLine = new Set<string>()
  const lines = text.split('\n')

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx]!
    const lineNum = startLine + idx

    // 1. HTML comments, DOCTYPE, CDATA, XML processing instructions
    const specialRe =
      /<!--[\s\S]*?-->|<!--|<!DOCTYPE\b[^>]*>|<!\[CDATA\[[\s\S]*?\]\]>|<\?[a-zA-Z][\s\S]*?\?>/gi
    for (const match of lineText.matchAll(specialRe)) {
      const raw = match[0]
      const snippet = raw.length > 40 ? `${raw.slice(0, 37)}...` : raw
      const label = raw.startsWith('<!--') ? '<!-- -->' : snippet
      hits.push({ tag: label, snippet, line: lineNum })
    }

    // 2. Opening or self-closing HTML tags
    const openRe = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*)?\s*\/?)>/g
    for (const match of lineText.matchAll(openRe)) {
      const full = match[0]
      const name = match[1]!
      const rest = match[2] ?? ''
      const matchIndex = match.index ?? 0
      if (isLikelyTypeScriptGeneric(lineText, matchIndex, name, rest)) {
        continue
      }
      openedOnLine.add(`${lineNum}:${name.toLowerCase()}`)
      const snippet = full.length > 40 ? `${full.slice(0, 37)}...` : full
      hits.push({ tag: `<${name}>`, snippet, line: lineNum })
    }

    // 3. Closing HTML tags (skip duplicates if matching opening tag was already reported on this line)
    const closeRe = /<\/([a-zA-Z][a-zA-Z0-9-]*)\s*>/g
    for (const match of lineText.matchAll(closeRe)) {
      const full = match[0]
      const name = match[1]!
      if (openedOnLine.has(`${lineNum}:${name.toLowerCase()}`)) continue
      hits.push({ tag: `</${name}>`, snippet: full, line: lineNum })
    }
  }

  return hits
}

function describeChild(child: Node): string {
  return child.type === 'tag' && child.tag
    ? `"{% ${child.tag} %}"`
    : `"${child.type}"`
}

function collectImmediateChildTags(
  container: Node,
  targetTags: ReadonlySet<string>,
  startLine: number
): Array<{ node: Node; line: number }> {
  const result: Array<{ node: Node; line: number }> = []
  for (const child of container.children) {
    if (child.type === 'tag' && child.tag && targetTags.has(child.tag)) {
      result.push({ node: child, line: lineOf(child, startLine) })
    } else if (child.type === 'paragraph') {
      const inlineTags: Array<{ node: Node; line: number }> = []
      collectInlineTags(child, inlineTags, lineOf(child, startLine))
      for (const entry of inlineTags) {
        if (entry.node.tag && targetTags.has(entry.node.tag)) {
          result.push(entry)
        }
      }
    }
  }
  return result
}

/**
 * Validates Markdoc source or AST against the allowlisted registry (spec §4).
 * Uses `@markdoc/markdoc` for parsing and schema validation, and produces
 * one-sentence teaching errors naming the line, tag, problem, and exact fix.
 */
export function validateMarkdoc(
  markdownOrAst: string | Node
): MarkdocValidationResult {
  const ast =
    typeof markdownOrAst === 'string'
      ? parseMarkdoc(markdownOrAst)
      : markdownOrAst
  const errors: MarkdocValidationError[] = []
  const seen = new Set<string>()

  const pushError = (err: MarkdocValidationError) => {
    const key = `${err.line}|${err.code}|${err.tag}|${err.message}`
    if (seen.has(key)) return
    seen.add(key)
    errors.push(err)
  }

  function inspectExpressions(
    value: unknown,
    ownerTag: string,
    ownerDisplay: string,
    line: number
  ): boolean {
    if (isAstVariable(value)) {
      const varPath = value.path.join('.')
      const fixHint = `Replace "$${varPath}" with a literal value.`
      pushError({
        code: 'expression-not-allowed',
        tag: ownerTag,
        line,
        fixHint,
        message: `Line ${line}: Markdoc variable "$${varPath}" on ${ownerDisplay} is not allowed; replace it with a literal value because variables are disabled.`,
      })
      return true
    }
    if (isAstFunction(value)) {
      const fixHint = `Replace "${value.name}()" with a literal value.`
      pushError({
        code: 'expression-not-allowed',
        tag: ownerTag,
        line,
        fixHint,
        message: `Line ${line}: Markdoc function "${value.name}()" on ${ownerDisplay} is not allowed; replace it with a literal value because functions are disabled.`,
      })
      return true
    }
    if (Array.isArray(value)) {
      let found = false
      for (const item of value) {
        if (inspectExpressions(item, ownerTag, ownerDisplay, line)) found = true
      }
      return found
    }
    if (value && typeof value === 'object') {
      let found = false
      for (const nested of Object.values(value)) {
        if (inspectExpressions(nested, ownerTag, ownerDisplay, line)) {
          found = true
        }
      }
      return found
    }
    return false
  }

  function reportNodeParseErrors(
    node: Node,
    line: number,
    parents: Node[]
  ): void {
    for (const err of node.errors) {
      if (err.id === 'missing-closing') {
        // When an unclosed inline tag sits inside a paragraph, Markdoc attaches
        // missing-closing to paragraph/inline instead of the tag itself.
        if (node.type === 'paragraph' || node.type === 'inline') {
          if (node.type === 'inline') continue
          const inlineTags: Array<{ node: Node; line: number }> = []
          collectInlineTags(node, inlineTags, line)
          const unclosed = inlineTags[inlineTags.length - 1]
          const name = unclosed?.node.tag ?? node.type
          const targetLine = unclosed?.line ?? line
          const fixHint = unclosed?.node.tag
            ? `Add "{% /${name} %}" or self-close it with "/%}".`
            : `Close the unclosed "${name}" block.`
          pushError({
            code: 'syntax-error',
            tag: name,
            line: targetLine,
            fixHint,
            message: unclosed?.node.tag
              ? `Line ${targetLine}: unclosed tag "${tagLabel(name)}" is missing its closing tag; add "{% /${name} %}" or self-close it with "/%}".`
              : `Line ${targetLine}: unclosed "${name}" block is missing its closing delimiter; close the block properly.`,
          })
          continue
        }
        const name = node.tag ?? node.type
        const fixHint = node.tag
          ? `Add "{% /${name} %}" or self-close it with "/%}".`
          : `Close the "${name}" node.`
        pushError({
          code: 'syntax-error',
          tag: name,
          line,
          fixHint,
          message: node.tag
            ? `Line ${line}: unclosed tag "${tagLabel(name)}" is missing its closing tag; add "{% /${name} %}" or self-close it with "/%}".`
            : `Line ${line}: unclosed "${name}" node is missing its closing delimiter; close the block properly.`,
        })
        continue
      }

      if (err.id === 'missing-opening') {
        // Suppress secondary paragraph missing-opening caused by an unclosed inline tag above.
        if (node.type === 'paragraph' && !node.tag) continue
        const name = node.tag ?? node.type
        const fixHint = node.tag
          ? `Remove "{% /${name} %}" or add an opening "${tagLabel(name)}" tag above it.`
          : `Remove the unmatched closing "${name}".`
        pushError({
          code: 'syntax-error',
          tag: name,
          line,
          fixHint,
          message: node.tag
            ? `Line ${line}: closing tag "{% /${name} %}" has no matching opening tag; remove it or add an opening "${tagLabel(name)}" tag above it.`
            : `Line ${line}: closing "${name}" has no matching opening delimiter; remove the stray closing delimiter.`,
        })
        continue
      }

      if (err.id === 'duplicate-attribute') {
        const match = err.message.match(/Attribute '([^']+)'/)
        const attr = match?.[1] ?? 'attribute'
        const name = node.tag ?? node.type
        const owner = node.tag ? `"${tagLabel(name)}"` : `"${name}"`
        const fixHint = `Keep only one "${attr}" attribute on ${owner}.`
        pushError({
          code: 'duplicate-attribute',
          tag: name,
          line,
          fixHint,
          message: `Line ${line}: duplicate attribute "${attr}" on ${owner} is not allowed; keep only one "${attr}" attribute in the opening tag.`,
        })
        continue
      }

      if (err.id === 'attribute-name-invalid') {
        const match = err.message.match(/Invalid attribute name: '([^']+)'/)
        const attr = match?.[1] ?? 'attribute'
        const name = node.tag ?? node.type
        const owner = node.tag ? `"${tagLabel(name)}"` : `"${name}"`
        const fixHint = `Remove the forbidden attribute "${attr}" from ${owner}.`
        pushError({
          code: 'forbidden-attribute',
          tag: name,
          line,
          fixHint,
          message: `Line ${line}: forbidden attribute "${attr}" on ${owner} is not allowed; remove "${attr}" from the tag.`,
        })
        continue
      }

      if (err.id === 'table-syntax') {
        const errLine =
          typeof err.location?.start?.line === 'number'
            ? err.location.start.line + 1
            : line
        const detail = stripTrailingPeriods(err.message)
        const fixHint =
          'Format {% table %} rows as Markdown bullet lists separated by "---".'
        pushError({
          code: 'syntax-error',
          tag: 'table',
          line: errLine,
          fixHint,
          message: `Line ${errLine}: invalid table syntax inside "${tagLabel('table')}" (${detail}); format rows as bullet lists separated by "---".`,
        })
        continue
      }

      const name =
        node.tag ??
        findDirectLogicalParent(parents)?.tag ??
        (node.type === 'error' ? 'markdoc' : node.type)
      const detail = stripTrailingPeriods(err.message)
      const fixHint = `Fix the Markdoc tag delimiters, quotes, or attribute syntax on line ${line}.`
      pushError({
        code: 'syntax-error',
        tag: name,
        line,
        fixHint,
        message: `Line ${line}: malformed Markdoc syntax on "${name}" (${detail}); fix the tag delimiters, quotes, or attribute syntax.`,
      })
    }
  }

  function validateTagNode(node: Node, parents: Node[], line: number): void {
    const tagName = node.tag ?? ''
    if (!tagName) return

    // If this node is an unmatched closing tag, reportNodeParseErrors already handled it.
    if (node.errors.some((e) => e.id === 'missing-opening')) return

    if (isDisabledMarkdocTag(tagName)) {
      const fixHint = `Remove "{% ${tagName} %}" and use static Markdoc with an allowed tag (${ALLOWED_TAGS_LIST}).`
      pushError({
        code: 'disabled-tag',
        tag: tagName,
        line,
        fixHint,
        message: `Line ${line}: built-in tag "${tagLabel(tagName)}" is disabled for security; remove it and write static Markdoc using an allowed tag (${ALLOWED_TAGS_LIST}).`,
      })
      return
    }

    if (!isAllowedMarkdocTag(tagName)) {
      const fixHint = `Remove "{% ${tagName} %}" or replace it with an allowed tag (${ALLOWED_TAGS_LIST}).`
      pushError({
        code: 'unknown-tag',
        tag: tagName,
        line,
        fixHint,
        message: `Line ${line}: unknown tag "${tagLabel(tagName)}" is not in the Markdoc allowlist; remove it or replace it with one of the allowed tags (${ALLOWED_TAGS_LIST}).`,
      })
      return
    }

    const def = MARKDOC_TAG_REGISTRY[tagName]
    const allowedAttrNames = Object.keys(def.attributes)
    const allowedAttrList = formatAllowedAttributes(def)

    // 1. Validate attributes: expressions, forbidden, unknown, and Zod schema.
    const knownAttrs: Record<string, unknown> = {}
    const expressionAttrNames = new Set<string>()
    for (const [attrName, attrValue] of Object.entries(node.attributes)) {
      if (
        inspectExpressions(attrValue, tagName, `"${tagLabel(tagName)}"`, line)
      ) {
        expressionAttrNames.add(attrName)
        continue
      }
      if (isForbiddenMarkdocAttribute(attrName)) {
        const fixHint = `Remove "${attrName}" from "${tagLabel(tagName)}" and use only supported attributes (${allowedAttrList}).`
        pushError({
          code: 'forbidden-attribute',
          tag: tagName,
          line,
          fixHint,
          message: `Line ${line}: forbidden attribute "${attrName}" on "${tagLabel(tagName)}" is not allowed; remove "${attrName}" and use only supported attributes (${allowedAttrList}).`,
        })
        continue
      }
      if (!allowedAttrNames.includes(attrName)) {
        const fixHint = `Remove "${attrName}" from "${tagLabel(tagName)}" or use one of: ${allowedAttrList}.`
        pushError({
          code: 'unknown-attribute',
          tag: tagName,
          line,
          fixHint,
          message: `Line ${line}: unknown attribute "${attrName}" on "${tagLabel(tagName)}" is not supported; remove "${attrName}" or use one of the allowed attributes (${allowedAttrList}).`,
        })
        continue
      }
      knownAttrs[attrName] = attrValue
    }

    const parsedAttrs = def.attributesSchema.safeParse(knownAttrs)
    if (!parsedAttrs.success) {
      const reportedAttrPaths = new Set<string>()
      for (const issue of parsedAttrs.error.issues) {
        const attrKey = String(issue.path[0] ?? '')
        if (!attrKey || expressionAttrNames.has(attrKey)) continue
        const pathKey = issue.path.join('.')
        if (reportedAttrPaths.has(pathKey)) continue
        reportedAttrPaths.add(pathKey)

        const desc = def.attributes[attrKey]
        const missing =
          !Object.prototype.hasOwnProperty.call(knownAttrs, attrKey) ||
          knownAttrs[attrKey] === undefined

        if (missing && desc?.required) {
          const example = desc.example
            ? `${attrKey}=${desc.example}`
            : `${attrKey}="..."`
          const fixHint = `Add ${example} to "${tagLabel(tagName)}".`
          pushError({
            code: 'missing-attribute',
            tag: tagName,
            line,
            fixHint,
            message: `Line ${line}: missing required attribute "${attrKey}" on "${tagLabel(tagName)}"; add ${example} to the opening tag.`,
          })
          continue
        }

        const rawVal = knownAttrs[attrKey]
        if (desc?.allowedValues && typeof rawVal === 'string') {
          const allowed = desc.allowedValues.map((v) => `"${v}"`).join(', ')
          const fixHint = `Set ${attrKey} on "${tagLabel(tagName)}" to one of ${allowed}.`
          pushError({
            code: 'invalid-attribute',
            tag: tagName,
            line,
            fixHint,
            message: `Line ${line}: invalid value ${JSON.stringify(rawVal)} for attribute "${attrKey}" on "${tagLabel(tagName)}"; set ${attrKey} to one of ${allowed}.`,
          })
          continue
        }

        const detail = stripTrailingPeriods(issue.message)
        const expected = desc?.expectedFormat ?? 'a valid value'
        const fieldLabel = issue.path.length > 1 ? pathKey : attrKey
        const fixHint = `Set "${attrKey}" on "${tagLabel(tagName)}" to ${expected}.`
        pushError({
          code: 'invalid-attribute',
          tag: tagName,
          line,
          fixHint,
          message: `Line ${line}: invalid attribute "${fieldLabel}" on "${tagLabel(tagName)}" (${detail}); set "${attrKey}" to ${expected}.`,
        })
      }
    }

    // 2. Self-closing check (`source`).
    if (def.selfClosing && node.children.length > 0) {
      const fixHint = `Write "${tagLabel(tagName)}" as a self-closing tag with "/%}" and no body.`
      pushError({
        code: 'self-closing-has-children',
        tag: tagName,
        line,
        fixHint,
        message: `Line ${line}: self-closing tag "${tagLabel(tagName)}" cannot contain child content; write it as {% ${tagName} ... /%} with no body.`,
      })
      return
    }

    // 3. Required parent check.
    if (def.requiredParent) {
      const directParent = findDirectLogicalParent(parents)
      const parentTag =
        directParent?.type === 'tag' ? (directParent.tag ?? null) : null
      if (parentTag !== def.requiredParent) {
        const req = def.requiredParent
        const fixHint = `Wrap "${tagLabel(tagName)}" inside "${tagLabel(req)}...{% /${req} %}".`
        pushError({
          code: 'invalid-parent',
          tag: tagName,
          line,
          fixHint,
          message: `Line ${line}: tag "${tagLabel(tagName)}" can only be used inside "${tagLabel(req)}"; wrap it in "${tagLabel(req)}...{% /${req} %}".`,
        })
      } else if (tagName === 'enum-value') {
        const enclosingParagraph =
          parents.length >= 2 &&
          parents[parents.length - 1]?.type === 'inline' &&
          parents[parents.length - 2]?.type === 'paragraph'
            ? parents[parents.length - 2]!
            : null
        const isBlockChild =
          parents[parents.length - 1] === directParent ||
          (enclosingParagraph !== null &&
            parents[parents.length - 3] === directParent &&
            unwrapPureTagParagraph(enclosingParagraph) !== null)
        if (!isBlockChild) {
          const fixHint =
            'Insert a blank line before the first "{% enum-value %}" so it is a block child of "{% attribute %}".'
          pushError({
            code: 'invalid-parent',
            tag: 'enum-value',
            line,
            fixHint,
            message: `Line ${line}: tag "${tagLabel('enum-value')}" must be a block child of "${tagLabel('attribute')}", not inline inside a paragraph; insert a blank line before the first "${tagLabel('enum-value')}".`,
          })
        }
      }
    }

    // 4. Max nesting depth for recursive `attribute` (spec §4.2 #3: max depth 8).
    if (tagName === 'attribute') {
      const ancestorAttributes = parents.filter(
        (ancestor) => ancestor.type === 'tag' && ancestor.tag === 'attribute'
      ).length
      const depth = ancestorAttributes + 1
      if (depth > MARKDOC_ATTRIBUTE_MAX_DEPTH) {
        const fixHint =
          'Flatten the nested attributes to depth 8 or fewer, or link to a separate object page.'
        pushError({
          code: 'max-depth-exceeded',
          tag: 'attribute',
          line,
          fixHint,
          message: `Line ${line}: tag "${tagLabel('attribute')}" is nested ${depth} levels deep, exceeding the maximum depth of ${MARKDOC_ATTRIBUTE_MAX_DEPTH}; flatten the attributes or link to a separate object page.`,
        })
      }
    }

    // 5. Allowed children validation.
    validateTagChildren(node, def, line)

    // 6. Cross-child semantic reference checks (`state-machine` and `sequence`).
    if (tagName === 'state-machine') {
      validateStateMachineReferences(node, line)
    } else if (tagName === 'sequence') {
      validateSequenceReferences(node, line)
    }
  }

  function validateTagChildren(
    node: Node,
    def: MarkdocTagDefinition,
    parentLine: number
  ): void {
    const rule = def.allowedChildren
    if (def.selfClosing) return

    if (rule.builtInTable) {
      if (node.errors.length === 0) {
        const tableNode = node.children.find((c) => c.type === 'table')
        const hasRows =
          tableNode?.children.some(
            (section) =>
              (section.type === 'thead' || section.type === 'tbody') &&
              section.children.length > 0
          ) ?? false
        if (!tableNode || !hasRows) {
          const fixHint =
            'Format {% table %} rows as Markdown bullet lists separated by "---".'
          pushError({
            code: 'syntax-error',
            tag: 'table',
            line: parentLine,
            fixHint,
            message: `Line ${parentLine}: invalid table syntax inside "${tagLabel('table')}" (expected bullet-list rows); format rows as bullet lists separated by "---".`,
          })
        }
      }
      return
    }

    const allowedDisplay = rule.display.join(', ')
    const reportDisallowedChild = (childLabel: string, childLine: number) => {
      const fixHint = `Move ${childLabel} outside "${tagLabel(def.name)}" or use only allowed children (${allowedDisplay}).`
      pushError({
        code: 'disallowed-child',
        tag: def.name,
        line: childLine,
        fixHint,
        message: `Line ${childLine}: child ${childLabel} is not allowed inside "${tagLabel(def.name)}"; move it outside or use only allowed children (${allowedDisplay}).`,
      })
    }

    const checkChildTag = (childTagNode: Node, childLine: number) => {
      const childName = childTagNode.tag ?? ''
      if (!childName) return
      // Unknown/disabled tags are already reported by validateTagNode.
      if (!isAllowedMarkdocTag(childName)) return
      const childDef = MARKDOC_TAG_REGISTRY[childName]
      // Avoid duplicating invalid-parent when the child already requires a different parent.
      if (childDef.requiredParent && childDef.requiredParent !== def.name) {
        return
      }
      if (!rule.tags.includes(childName)) {
        reportDisallowedChild(`"${tagLabel(childName)}"`, childLine)
      }
    }

    // Special case: `code` tag (single fence OR plain code text).
    if (rule.codeBody) {
      const fences = node.children.filter((c) => c.type === 'fence')
      if (fences.length > 1) {
        const secondFenceLine = lineOf(fences[1]!, parentLine)
        const fixHint =
          'Keep a single fenced code block inside "{% code %}" or split each snippet into its own "{% code %}" tag.'
        pushError({
          code: 'disallowed-child',
          tag: 'code',
          line: secondFenceLine,
          fixHint,
          message: `Line ${secondFenceLine}: tag "${tagLabel('code')}" can contain at most one fenced code block; keep a single code fence or split each snippet into its own "${tagLabel('code')}" tag.`,
        })
        return
      }
      if (fences.length === 1) {
        for (const child of node.children) {
          if (
            child.type === 'fence' ||
            child.type === 'comment' ||
            child.type === 'error'
          ) {
            continue
          }
          reportDisallowedChild(describeChild(child), lineOf(child, parentLine))
        }
        return
      }
      // Plain code text (no fence): allow paragraphs/inline text only, no tags or blocks.
      for (const child of node.children) {
        if (child.type === 'comment' || child.type === 'error') continue
        if (INLINE_MARKDOWN_NODES.has(child.type)) continue
        if (isPlainCodeParagraph(child)) continue
        if (child.type === 'paragraph') {
          const inlineTags: Array<{ node: Node; line: number }> = []
          collectInlineTags(child, inlineTags, lineOf(child, parentLine))
          for (const entry of inlineTags) {
            checkChildTag(entry.node, entry.line)
          }
          continue
        }
        if (child.type === 'tag') {
          checkChildTag(child, lineOf(child, parentLine))
          continue
        }
        reportDisallowedChild(describeChild(child), lineOf(child, parentLine))
      }
      return
    }

    // Special case: inline-only tags (`enum-value`, `state`, `transition`, `decision`, `sequence-step`).
    if (rule.inlineOnly) {
      const check = hasOnlyInlineContent(node.children)
      if (!check.ok && check.offender) {
        const offender = check.offender
        const offenderLine = lineOf(offender, parentLine)
        if (offender.type === 'tag') {
          checkChildTag(offender, offenderLine)
        } else {
          reportDisallowedChild(describeChild(offender), offenderLine)
        }
      }
      return
    }

    // Container and mixed block tags.
    const allowsParagraph =
      rule.nodes.includes('paragraph') || rule.nodes.includes('inline')

    for (const child of node.children) {
      if (child.type === 'comment' || child.type === 'error') continue
      const childLine = lineOf(child, parentLine)

      if (child.type === 'tag') {
        checkChildTag(child, childLine)
        continue
      }

      if (child.type === 'paragraph') {
        const pureTags = unwrapPureTagParagraph(child)
        if (pureTags) {
          const inlineTags: Array<{ node: Node; line: number }> = []
          collectInlineTags(child, inlineTags, childLine)
          for (const entry of inlineTags) {
            checkChildTag(entry.node, entry.line)
          }
          continue
        }
        if (!allowsParagraph) {
          reportDisallowedChild('"paragraph"', childLine)
        }
        // Still inspect inline Markdoc tags embedded inside prose paragraphs.
        const inlineTags: Array<{ node: Node; line: number }> = []
        collectInlineTags(child, inlineTags, childLine)
        for (const entry of inlineTags) {
          checkChildTag(entry.node, entry.line)
        }
        continue
      }

      if (INLINE_MARKDOWN_NODES.has(child.type)) {
        if (!allowsParagraph) {
          reportDisallowedChild(describeChild(child), childLine)
        }
        continue
      }

      if (child.type === 'list') {
        if (!rule.nodes.includes('list')) {
          reportDisallowedChild('"list"', childLine)
          continue
        }
        // Inspect any Markdoc tags nested directly inside list items.
        for (const item of child.children) {
          for (const itemChild of item.children) {
            if (itemChild.type === 'tag') {
              checkChildTag(itemChild, lineOf(itemChild, childLine))
            } else if (
              itemChild.type === 'inline' ||
              itemChild.type === 'paragraph'
            ) {
              const inlineTags: Array<{ node: Node; line: number }> = []
              collectInlineTags(
                itemChild,
                inlineTags,
                lineOf(itemChild, childLine)
              )
              for (const entry of inlineTags) {
                checkChildTag(entry.node, entry.line)
              }
            }
          }
        }
        continue
      }

      if (!rule.nodes.includes(child.type)) {
        reportDisallowedChild(describeChild(child), childLine)
      }
    }
  }

  function validateStateMachineReferences(
    node: Node,
    parentLine: number
  ): void {
    const childTags = collectImmediateChildTags(
      node,
      new Set(['state', 'transition']),
      parentLine
    )
    const stateIds = new Set<string>()
    for (const { node: child, line } of childTags) {
      if (child.tag !== 'state') continue
      const id =
        typeof child.attributes.id === 'string' ? child.attributes.id.trim() : ''
      if (!id) continue
      if (stateIds.has(id)) {
        const fixHint = `Give each "{% state %}" inside "{% state-machine %}" a unique id.`
        pushError({
          code: 'invalid-reference',
          tag: 'state',
          line,
          fixHint,
          message: `Line ${line}: duplicate state id "${id}" on "${tagLabel('state')}" inside "${tagLabel('state-machine')}"; give each state a unique id.`,
        })
      }
      stateIds.add(id)
    }

    const initial =
      typeof node.attributes.initial === 'string'
        ? node.attributes.initial.trim()
        : ''
    if (initial && !stateIds.has(initial)) {
      const existing = [...stateIds]
      const fixHint =
        existing.length > 0
          ? `Set initial to one of ${existing.map((id) => `"${id}"`).join(', ')} or declare {% state id="${initial}" label="..." /%}.`
          : `Add {% state id="${initial}" label="..." /%} inside "{% state-machine %}".`
      pushError({
        code: 'invalid-reference',
        tag: 'state-machine',
        line: parentLine,
        fixHint,
        message:
          existing.length > 0
            ? `Line ${parentLine}: attribute "initial" value "${initial}" on "${tagLabel('state-machine')}" does not match any child "${tagLabel('state')}"; set initial to one of ${existing.map((id) => `"${id}"`).join(', ')} or declare {% state id="${initial}" label="..." /%}.`
            : `Line ${parentLine}: attribute "initial" value "${initial}" on "${tagLabel('state-machine')}" does not match any child "${tagLabel('state')}"; add {% state id="${initial}" label="..." /%} inside "${tagLabel('state-machine')}".`,
      })
    }

    if (stateIds.size === 0) return
    const existingList = [...stateIds].map((id) => `"${id}"`).join(', ')
    for (const { node: child, line } of childTags) {
      if (child.tag !== 'transition') continue
      for (const attr of ['from', 'to'] as const) {
        const val =
          typeof child.attributes[attr] === 'string'
            ? child.attributes[attr].trim()
            : ''
        if (val && !stateIds.has(val)) {
          const fixHint = `Set ${attr} on "${tagLabel('transition')}" to one of ${existingList} or declare {% state id="${val}" label="..." /%}.`
          pushError({
            code: 'invalid-reference',
            tag: 'transition',
            line,
            fixHint,
            message: `Line ${line}: attribute "${attr}" value "${val}" on "${tagLabel('transition')}" does not match any "${tagLabel('state')}" in "${tagLabel('state-machine')}"; set ${attr} to one of ${existingList} or declare {% state id="${val}" label="..." /%}.`,
          })
        }
      }
    }
  }

  function validateSequenceReferences(node: Node, parentLine: number): void {
    const rawActors = node.attributes.actors
    if (!Array.isArray(rawActors)) return
    const actorIds = new Set<string>()
    for (const actor of rawActors) {
      if (
        actor &&
        typeof actor === 'object' &&
        typeof (actor as { id?: unknown }).id === 'string'
      ) {
        const id = (actor as { id: string }).id.trim()
        if (id) actorIds.add(id)
      }
    }
    if (actorIds.size === 0) return
    const actorList = [...actorIds].map((id) => `"${id}"`).join(', ')
    const steps = collectImmediateChildTags(
      node,
      new Set(['sequence-step']),
      parentLine
    )
    for (const { node: child, line } of steps) {
      for (const attr of ['from', 'to'] as const) {
        const val =
          typeof child.attributes[attr] === 'string'
            ? child.attributes[attr].trim()
            : ''
        if (val && !actorIds.has(val)) {
          const fixHint = `Set ${attr} on "${tagLabel('sequence-step')}" to one of ${actorList} or add {id:"${val}",label:"..."} to actors.`
          pushError({
            code: 'invalid-reference',
            tag: 'sequence-step',
            line,
            fixHint,
            message: `Line ${line}: attribute "${attr}" value "${val}" on "${tagLabel('sequence-step')}" does not match any actor in "${tagLabel('sequence')}"; set ${attr} to one of ${actorList} or add {id:"${val}",label:"..."} to actors.`,
          })
        }
      }
    }
  }

  function reportForbiddenUrl(
    kind: 'link' | 'image',
    url: string,
    line: number
  ): void {
    const snippet = formatUrlSnippet(url)
    const fixHint = `Replace "${snippet}" with an https:, http:, mailto: or relative URL.`
    pushError({
      code: 'forbidden-url',
      tag: kind,
      line,
      fixHint,
      message: `Line ${line}: ${kind} "${snippet}" uses a forbidden URL scheme; use an https:, http:, mailto: or relative URL.`,
    })
  }

  // Main AST walk with accurate 1-based line tracking (including inside multi-line inline blocks).
  function walk(
    node: Node,
    parents: Node[],
    inCodeContext: boolean,
    inheritedLine: number,
    precedingInlineText = ''
  ): number {
    const nodeLine = node.inline
      ? inheritedLine
      : lineOf(node, inheritedLine)

    if (node.errors.length > 0) {
      reportNodeParseErrors(node, nodeLine, parents)
    }

    if (node.type === 'tag') {
      validateTagNode(node, parents, nodeLine)
    } else {
      // Check non-tag node annotations: forbidden attributes first (`style`,
      // `class`, `on*`), then refuse every annotation attribute except `id`
      // (spec §4.2). Read from `node.annotations` so internal attributes set
      // by Markdoc (`content`, `language`, `level`, `ordered`, etc.) are never
      // confused with user-authored annotations.
      const annotatedAttrNames = new Set<string>()
      for (const annotation of node.annotations) {
        const attrName =
          annotation.type === 'class'
            ? 'class'
            : annotation.type === 'id'
              ? 'id'
              : annotation.name
        annotatedAttrNames.add(attrName)
        if (
          inspectExpressions(
            annotation.value,
            node.type,
            `"${node.type}"`,
            nodeLine
          )
        ) {
          continue
        }
        if (isForbiddenMarkdocAttribute(attrName)) {
          const fixHint = `Remove "${attrName}" from the "${node.type}" annotation.`
          pushError({
            code: 'forbidden-attribute',
            tag: node.type,
            line: nodeLine,
            fixHint,
            message: `Line ${nodeLine}: forbidden attribute "${attrName}" on "${node.type}" is not allowed; remove "${attrName}" from the annotation.`,
          })
          continue
        }
        if (
          attrName === '__proto__' ||
          attrName === 'prototype' ||
          attrName === 'constructor'
        ) {
          continue
        }
        if (attrName !== 'id') {
          const fixHint = `Remove "${attrName}" from the "${node.type}" annotation (only id is allowed).`
          pushError({
            code: 'unknown-attribute',
            tag: node.type,
            line: nodeLine,
            fixHint,
            message: `Line ${nodeLine}: attribute "${attrName}" on "${node.type}" is not supported; remove "${attrName}" (only id is allowed in an annotation).`,
          })
        }
      }

      // Inspect remaining node attributes for disallowed Markdoc variables/functions
      // (such as `{% $var %}` in text nodes) and any programmatic forbidden attrs.
      for (const [attrName, attrValue] of Object.entries(node.attributes)) {
        if (annotatedAttrNames.has(attrName)) continue
        if (inspectExpressions(attrValue, node.type, `"${node.type}"`, nodeLine)) {
          continue
        }
        if (isForbiddenMarkdocAttribute(attrName)) {
          const fixHint = `Remove "${attrName}" from the "${node.type}" annotation.`
          pushError({
            code: 'forbidden-attribute',
            tag: node.type,
            line: nodeLine,
            fixHint,
            message: `Line ${nodeLine}: forbidden attribute "${attrName}" on "${node.type}" is not allowed; remove "${attrName}" from the annotation.`,
          })
        }
      }

      // URL scheme validation on `link` and `image` AST nodes (refuse javascript:, data:, vbscript:).
      if (node.type === 'link' || node.type === 'image') {
        const urlAttr =
          node.type === 'link' ? node.attributes.href : node.attributes.src
        if (typeof urlAttr === 'string' && isForbiddenUrlScheme(urlAttr)) {
          reportForbiddenUrl(node.type, urlAttr, nodeLine)
        }
      }

      // Raw HTML and downgraded forbidden-scheme links/images on prose text nodes
      // (skip fenced code, inline code, and `{% code %}` tags).
      if (
        node.type === 'text' &&
        !inCodeContext &&
        typeof node.attributes.content === 'string'
      ) {
        const urlHits = findForbiddenUrlsInText(
          node.attributes.content,
          nodeLine,
          precedingInlineText
        )
        for (const hit of urlHits) {
          reportForbiddenUrl(hit.kind, hit.url, hit.line)
        }

        const htmlHits = findRawHtmlInText(node.attributes.content, nodeLine)
        for (const hit of htmlHits) {
          const detail =
            hit.snippet === hit.tag
              ? `raw HTML "${hit.tag}"`
              : `raw HTML "${hit.tag}" ("${hit.snippet}")`
          const fixHint = `Remove raw HTML "${hit.tag}" or replace it with Markdown or an allowlisted Markdoc tag.`
          pushError({
            code: 'raw-html',
            tag: hit.tag,
            line: hit.line,
            fixHint,
            message: `Line ${hit.line}: ${detail} is not allowed in Markdoc; remove "${hit.tag}" or replace it with Markdown or an allowlisted Markdoc tag.`,
          })
        }
      }
    }

    const childInCodeContext =
      inCodeContext ||
      node.type === 'fence' ||
      node.type === 'code' ||
      (node.type === 'tag' && node.tag === 'code')

    const nextParents = [...parents, node]
    let currentLine = nodeLine
    const trackInlineLines = node.type === 'inline' || node.inline
    let seenInlineText = ''

    for (const child of node.children) {
      if (child.type === 'softbreak' || child.type === 'hardbreak') {
        currentLine += 1
        seenInlineText = ''
        continue
      }
      const childStart = trackInlineLines
        ? currentLine
        : lineOf(child, currentLine)
      currentLine = walk(
        child,
        nextParents,
        childInCodeContext,
        childStart,
        trackInlineLines ? seenInlineText : ''
      )
      if (
        trackInlineLines &&
        child.type === 'text' &&
        typeof child.attributes.content === 'string'
      ) {
        const breaks = child.attributes.content.split('\n').length - 1
        currentLine += breaks
        seenInlineText += child.attributes.content
      }
    }

    for (const slotNode of Object.values(node.slots)) {
      walk(slotNode, nextParents, childInCodeContext, lineOf(slotNode, nodeLine))
    }

    return currentLine
  }

  walk(ast, [], false, 1)

  // Cross-check with `@markdoc/markdoc`'s native validator to catch any
  // remaining Markdoc core schema errors (spec §4.1) without duplicating
  // tag/attribute/expression/parse errors already reported with richer line numbers.
  const handledNativeIds = new Set([
    'tag-undefined',
    'attribute-undefined',
    'attribute-type-invalid',
    'attribute-value-invalid',
    'attribute-missing-required',
    'tag-selfclosing-has-children',
    'duplicate-attribute',
    'attribute-name-invalid',
    'missing-closing',
    'missing-opening',
    'parse-error',
    'table-syntax',
    'variable-undefined',
    'function-undefined',
    'no-inline-annotations',
  ])
  const nativeErrors = Markdoc.validate(ast, MARKDOC_CONFIG)
  for (const item of nativeErrors) {
    if (item.error.level !== 'error' && item.error.level !== 'critical') {
      continue
    }
    if (handledNativeIds.has(item.error.id)) continue
    const startLine =
      typeof item.lines[0] === 'number'
        ? item.lines[0] + 1
        : typeof item.location?.start?.line === 'number'
          ? item.location.start.line + 1
          : 1
    const endLine =
      typeof item.lines[1] === 'number' ? item.lines[1] : startLine
    const alreadyCovered = errors.some(
      (existing) => existing.line >= startLine && existing.line <= endLine
    )
    if (alreadyCovered) continue

    const detail = stripTrailingPeriods(item.error.message)
    const tagMatch = item.error.message.match(/^'([^']+)' tag\b/)
    const owner = tagMatch?.[1] ?? (item.type || 'markdoc')
    const ownerDisplay = tagMatch ? `"${tagLabel(owner)}"` : `"${owner}"`
    const fixHint = `Fix the ${ownerDisplay} markup on line ${startLine} (${detail}).`
    pushError({
      code: 'syntax-error',
      tag: owner,
      line: startLine,
      fixHint,
      message: `Line ${startLine}: invalid Markdoc on ${ownerDisplay} (${detail}); fix the markup to match the allowlisted schema.`,
    })
  }

  errors.sort((a, b) => a.line - b.line)

  return {
    valid: errors.length === 0,
    errors,
    ast,
  }
}
