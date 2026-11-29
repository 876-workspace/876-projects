import {
  MARKDOC_ATTRIBUTE_MAX_DEPTH,
  MARKDOC_TAG_REGISTRY,
  isAllowedMarkdocTag,
  isForbiddenMarkdocAttribute,
  parseMarkdoc,
  transformMarkdoc,
  type MarkdocTagName,
} from '@876/projects/docs-markdoc'
import {
  isAllowedMarkdocHref,
  isAllowedMarkdocImageSrc,
} from './url-safety.js'

export { isAllowedMarkdocHref, isAllowedMarkdocImageSrc }

export type MarkdocTagNode = {
  $$mdtype: 'Tag'
  name: string
  attributes: Record<string, unknown>
  children: MarkdocRenderNode[]
}

export type MarkdocRenderNode =
  | MarkdocTagNode
  | string
  | number
  | boolean
  | null
  | undefined
  | MarkdocRenderNode[]

type MarkdocAstNode = ReturnType<typeof parseMarkdoc>

export function isMarkdocTagNode(value: unknown): value is MarkdocTagNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { $$mdtype?: unknown }).$$mdtype === 'Tag'
  )
}

// ---------------------------------------------------------------------------
// Raw HTML & downgraded forbidden-link stripping for prose text nodes
// ---------------------------------------------------------------------------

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

const DANGEROUS_PAIRED_HTML_RE =
  /<(script|style|iframe|object|embed|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g
const DOWNGRADED_FORBIDDEN_LINK_RE =
  /(!?)\[([^\]\n]*)\]\(\s*<?\s*(?:javascript|data|vbscript):(?:[^()\s>\n]|\([^()\s>\n]*\))*\s*>?\s*\)/gi
const GENERIC_HTML_TAG_RE = /<(\/?)([A-Za-z][A-Za-z0-9-]*)(\s[^<>]*)?\/?>/g

function isLikelyTypeScriptGeneric(
  text: string,
  matchIndex: number,
  tagName: string,
  attrs: string,
  isClosing: boolean
): boolean {
  if (isClosing || attrs.trim() !== '') return false
  if (matchIndex === 0) return false
  const prevChar = text[matchIndex - 1]!
  if (!/[A-Za-z0-9_$]/.test(prevChar)) return false
  if (tagName.includes('-')) return false
  if (KNOWN_HTML_TAGS.has(tagName.toLowerCase())) return false
  return true
}

function isPlaceholderTag(
  tagName: string,
  attrs: string,
  isClosing: boolean
): boolean {
  if (isClosing || attrs.trim() !== '') return false
  if (KNOWN_HTML_TAGS.has(tagName.toLowerCase())) return false
  // Placeholders like <YOUR_API_KEY>, <SECRET_VALUE>, <Name>
  return /^[A-Z][A-Za-z0-9_-]*$/.test(tagName)
}

/**
 * Strips raw HTML elements, comments, and markdown-it downgraded forbidden
 * URL links/images from prose text nodes while preserving TypeScript generics
 * (`Promise<Customer>`) and placeholders (`<SECRET_VALUE>`).
 */
export function stripRawHtmlAndForbiddenUrls(text: string): string {
  let out = text.replace(HTML_COMMENT_RE, '')
  out = out.replace(DANGEROUS_PAIRED_HTML_RE, '')
  out = out.replace(
    DOWNGRADED_FORBIDDEN_LINK_RE,
    (_full, bang: string, label: string) => (bang === '!' ? '' : label)
  )
  out = out.replace(
    GENERIC_HTML_TAG_RE,
    (
      full: string,
      slash: string,
      tagName: string,
      attrs: string | undefined,
      offset: number,
      source: string
    ) => {
      const isClosing = slash === '/'
      const rest = attrs ?? ''
      if (isLikelyTypeScriptGeneric(source, offset, tagName, rest, isClosing)) {
        return full
      }
      if (isPlaceholderTag(tagName, rest, isClosing)) {
        return full
      }
      if (KNOWN_HTML_TAGS.has(tagName.toLowerCase()) || rest.includes('=')) {
        return ''
      }
      return full
    }
  )
  return out
}

// ---------------------------------------------------------------------------
// AST inspection & sanitization (before Markdoc.transform)
// ---------------------------------------------------------------------------

function containsAstExpression(value: unknown): boolean {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false
  }
  const mdtype = (value as { $$mdtype?: unknown }).$$mdtype
  if (mdtype === 'Variable' || mdtype === 'Function') return true
  if (Array.isArray(value)) {
    return value.some((item) => containsAstExpression(item))
  }
  return Object.values(value).some((entry) => containsAstExpression(entry))
}

/**
 * Returns true when the markdown contains Markdoc tags, annotations, or
 * Markdoc expressions outside fenced code blocks.
 */
export function containsMarkdocTags(markdown: string): boolean {
  if (!markdown.includes('{%')) return false
  const ast = parseMarkdoc(markdown)
  for (const node of ast.walk()) {
    if (node.type === 'tag') return true
    if (node.annotations && node.annotations.length > 0) return true
    if (
      node.type === 'text' &&
      containsAstExpression(node.attributes?.content)
    ) {
      return true
    }
  }
  return false
}

const SAFE_INTERNAL_NODE_ATTRS = new Set([
  'id',
  'content',
  'language',
  'level',
  'ordered',
  'start',
  'marker',
  'href',
  'src',
  'alt',
  'title',
  'align',
])

const BLOCK_COMPONENT_NAMES = new Set([
  'Endpoint',
  'Method',
  'Attribute',
  'AttributeList',
  'EnumValue',
  'Returns',
  'Errors',
  'ErrorItem',
  'CodeTabs',
  'CodeBlock',
  'Callout',
  'Steps',
  'Step',
  'Tabs',
  'Tab',
  'Entity',
  'StateMachine',
  'State',
  'Transition',
  'SideEffects',
  'Rule',
  'Sequence',
  'SequenceStep',
  'UnderTheHood',
  'UsedBy',
  'Visibility',
])

function unwrapPureTagParagraphAst(node: MarkdocAstNode): MarkdocAstNode[] | null {
  if (node.type !== 'paragraph' || node.children.length !== 1) return null
  const inline = node.children[0]
  if (!inline || inline.type !== 'inline') return null
  const tags: MarkdocAstNode[] = []
  for (const child of inline.children) {
    if (child.type === 'tag') {
      tags.push(child)
    } else if (
      child.type === 'softbreak' ||
      child.type === 'hardbreak' ||
      (child.type === 'text' &&
        typeof child.attributes.content === 'string' &&
        child.attributes.content.trim() === '')
    ) {
      continue
    } else {
      return null
    }
  }
  return tags.length > 0 ? tags : null
}

function sanitizeTagAttributes(
  tagName: MarkdocTagName,
  rawAttributes: Record<string, unknown>
): Record<string, unknown> | null {
  const def = MARKDOC_TAG_REGISTRY[tagName]
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(rawAttributes)) {
    if (isForbiddenMarkdocAttribute(key)) continue
    if (!Object.hasOwn(def.attributes, key)) continue
    if (containsAstExpression(value)) continue
    clean[key] = value
  }
  const parsed = def.attributesSchema.safeParse(clean)
  if (parsed.success) {
    const data = { ...(parsed.data as Record<string, unknown>) }
    if (tagName === 'attribute' && data.secret === true && data.default !== undefined) {
      data.default = '<SECRET_VALUE>'
    }
    return data
  }
  // Try dropping only failing optional attributes; if a required or security
  // attribute (such as source.path or endpoint.method) fails, refuse the tag.
  const withoutBadOptionals = { ...clean }
  let dropped = false
  for (const issue of parsed.error.issues) {
    const key = typeof issue.path[0] === 'string' ? issue.path[0] : null
    if (!key) continue
    const descriptor = def.attributes[key]
    if (descriptor && !descriptor.required && key in withoutBadOptionals) {
      delete withoutBadOptionals[key]
      dropped = true
    }
  }
  if (dropped) {
    const retried = def.attributesSchema.safeParse(withoutBadOptionals)
    if (retried.success) {
      const data = { ...(retried.data as Record<string, unknown>) }
      if (
        tagName === 'attribute' &&
        data.secret === true &&
        data.default !== undefined
      ) {
        data.default = '<SECRET_VALUE>'
      }
      return data
    }
  }
  return null
}

function sanitizeAstChildren(
  nodes: MarkdocAstNode[],
  parentTag: MarkdocTagName | null,
  attributeDepth: number,
  inCodeContext: boolean
): MarkdocAstNode[] {
  const out: MarkdocAstNode[] = []
  for (const node of nodes) {
    const sanitized = sanitizeAstNode(
      node,
      parentTag,
      attributeDepth,
      inCodeContext
    )
    for (const entry of sanitized) out.push(entry)
  }
  return out
}

function sanitizeAstNode(
  node: MarkdocAstNode,
  parentTag: MarkdocTagName | null,
  attributeDepth: number,
  inCodeContext: boolean
): MarkdocAstNode[] {
  if (node.type === 'comment') return []

  if (node.type === 'tag') {
    const rawName = node.tag ?? ''
    if (!isAllowedMarkdocTag(rawName)) {
      // Drop disabled (`if`, `else`, `partial`, `slot`) and unknown tags completely.
      return []
    }
    const def = MARKDOC_TAG_REGISTRY[rawName]
    if (def.requiredParent !== null && parentTag !== def.requiredParent) {
      return []
    }
    if (parentTag !== null) {
      const parentDef = MARKDOC_TAG_REGISTRY[parentTag]
      if (
        !parentDef.allowedChildren.builtInTable &&
        !parentDef.allowedChildren.tags.includes(rawName)
      ) {
        return []
      }
    }
    const nextAttributeDepth =
      rawName === 'attribute' ? attributeDepth + 1 : attributeDepth
    if (
      rawName === 'attribute' &&
      nextAttributeDepth > MARKDOC_ATTRIBUTE_MAX_DEPTH
    ) {
      return []
    }

    const cleanAttrs = sanitizeTagAttributes(rawName, node.attributes)
    if (!cleanAttrs) return []
    node.attributes = cleanAttrs
    node.annotations = node.annotations.filter(
      (ann) => ann.name === 'id' && !isForbiddenMarkdocAttribute(ann.name)
    )

    if (def.selfClosing) {
      node.children = []
      return [node]
    }

    const nextCodeContext =
      inCodeContext || rawName === 'code' || rawName === 'code-tabs'
    node.children = sanitizeAstChildren(
      node.children,
      rawName,
      nextAttributeDepth,
      nextCodeContext
    )

    // Referential integrity for state-machine and sequence.
    if (rawName === 'state-machine') {
      const stateIds = new Set<string>()
      const collectStateIds = (items: MarkdocAstNode[]) => {
        for (const item of items) {
          if (item.type === 'tag' && item.tag === 'state') {
            if (typeof item.attributes.id === 'string') {
              stateIds.add(item.attributes.id)
            }
          } else {
            const unwrapped = unwrapPureTagParagraphAst(item)
            if (unwrapped) collectStateIds(unwrapped)
          }
        }
      }
      collectStateIds(node.children)
      const filterTransitions = (items: MarkdocAstNode[]): MarkdocAstNode[] => {
        const kept: MarkdocAstNode[] = []
        for (const item of items) {
          if (item.type === 'tag' && item.tag === 'transition') {
            const from = String(item.attributes.from ?? '')
            const to = String(item.attributes.to ?? '')
            if (stateIds.has(from) && stateIds.has(to)) kept.push(item)
          } else if (
            item.type === 'paragraph' &&
            item.children.length === 1 &&
            item.children[0]?.type === 'inline'
          ) {
            const inline = item.children[0]
            inline.children = inline.children.filter((child) => {
              if (child.type !== 'tag' || child.tag !== 'transition') return true
              const from = String(child.attributes.from ?? '')
              const to = String(child.attributes.to ?? '')
              return stateIds.has(from) && stateIds.has(to)
            })
            kept.push(item)
          } else {
            kept.push(item)
          }
        }
        return kept
      }
      node.children = filterTransitions(node.children)
    }

    if (rawName === 'sequence') {
      const actors = Array.isArray(node.attributes.actors)
        ? (node.attributes.actors as Array<{ id?: unknown }>)
        : []
      const actorIds = new Set(
        actors
          .map((a) => (typeof a?.id === 'string' ? a.id : ''))
          .filter(Boolean)
      )
      node.children = node.children
        .map((item) => {
          if (item.type === 'tag' && item.tag === 'sequence-step') {
            const from = String(item.attributes.from ?? '')
            const to = String(item.attributes.to ?? '')
            return actorIds.has(from) && actorIds.has(to) ? item : null
          }
          if (
            item.type === 'paragraph' &&
            item.children.length === 1 &&
            item.children[0]?.type === 'inline'
          ) {
            const inline = item.children[0]
            inline.children = inline.children.filter((child) => {
              if (child.type !== 'tag' || child.tag !== 'sequence-step') {
                return true
              }
              const from = String(child.attributes.from ?? '')
              const to = String(child.attributes.to ?? '')
              return actorIds.has(from) && actorIds.has(to)
            })
            return item
          }
          return item
        })
        .filter((item): item is MarkdocAstNode => item !== null)
    }

    return [node]
  }

  // Non-tag Markdown node sanitization
  const cleanNodeAttrs: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node.attributes)) {
    if (isForbiddenMarkdocAttribute(key)) continue
    if (!SAFE_INTERNAL_NODE_ATTRS.has(key)) continue
    if (containsAstExpression(value)) {
      if (node.type === 'text' && key === 'content') {
        return []
      }
      continue
    }
    cleanNodeAttrs[key] = value
  }
  node.attributes = cleanNodeAttrs
  node.annotations = node.annotations.filter(
    (ann) => ann.name === 'id' && !isForbiddenMarkdocAttribute(ann.name)
  )

  if (node.type === 'image') {
    if (!isAllowedMarkdocImageSrc(node.attributes.src)) {
      return []
    }
    return [node]
  }

  if (node.type === 'link') {
    const sanitizedChildren = sanitizeAstChildren(
      node.children,
      parentTag,
      attributeDepth,
      inCodeContext
    )
    if (!isAllowedMarkdocHref(node.attributes.href)) {
      return sanitizedChildren
    }
    node.children = sanitizedChildren
    return [node]
  }

  if (node.type === 'text') {
    if (!inCodeContext && typeof node.attributes.content === 'string') {
      const cleaned = stripRawHtmlAndForbiddenUrls(node.attributes.content)
      if (cleaned === '') return []
      node.attributes.content = cleaned
    }
    return [node]
  }

  const nextCodeContext =
    inCodeContext || node.type === 'fence' || node.type === 'code'
  // If a pure-tag paragraph sits directly inside a Markdoc parent tag, keep
  // `parentTag` visible to the unwrapped child tags so requiredParent checks
  // succeed on single-line Markdoc child tags (`{% state %}...{% /state %}`).
  const unwrapped = unwrapPureTagParagraphAst(node)
  if (unwrapped && parentTag !== null) {
    const keptTags = sanitizeAstChildren(
      unwrapped,
      parentTag,
      attributeDepth,
      nextCodeContext
    )
    if (keptTags.length === 0) return []
    const inline = node.children[0]!
    inline.children = keptTags
    return [node]
  }

  node.children = sanitizeAstChildren(
    node.children,
    node.type === 'paragraph' || node.type === 'inline' ? parentTag : null,
    attributeDepth,
    nextCodeContext
  )

  if (node.type === 'paragraph') {
    const hasContent = node.children.some((child) => {
      if (child.type === 'inline') return child.children.length > 0
      return true
    })
    if (!hasContent) return []
  }

  return [node]
}

// ---------------------------------------------------------------------------
// Post-transform RenderableTreeNode normalization
// ---------------------------------------------------------------------------

export type ExtractedCodeTabItem = {
  key: string
  language: string
  title?: string
  kind: 'request' | 'response' | 'snippet'
  panel: 'aside' | 'inline'
  variant: 'default' | 'local-development' | 'legacy'
  code: string
}

export type ExtractedStateItem = {
  id: string
  label: string
  terminal: boolean
  computedBadge?: string
  description: string
}

export type ExtractedTransitionItem = {
  from: string
  to: string
  event: string
  condition?: string
  allowed: boolean
  sideEffects?: string
  reason: string
}

export type ExtractedSequenceStepItem = {
  from: string
  to: string
  label: string
  sync: boolean
  source?: string
  note: string
}

export function extractPlainText(node: MarkdocRenderNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractPlainText).join('')
  if (isMarkdocTagNode(node)) {
    return node.children.map(extractPlainText).join('')
  }
  return ''
}

function isWhitespaceText(node: MarkdocRenderNode): boolean {
  return typeof node === 'string' && node.trim() === ''
}

function unwrapBlockTagParagraphs(
  children: MarkdocRenderNode[]
): MarkdocRenderNode[] {
  const out: MarkdocRenderNode[] = []
  for (const child of children) {
    if (isMarkdocTagNode(child) && child.name === 'p') {
      const meaningful = child.children.filter((c) => !isWhitespaceText(c))
      if (meaningful.length === 0) continue
      const allBlockTags = meaningful.every(
        (c) => isMarkdocTagNode(c) && BLOCK_COMPONENT_NAMES.has(c.name)
      )
      if (allBlockTags) {
        for (const tag of meaningful) out.push(tag)
        continue
      }
      // Also unwrap a paragraph holding only a standalone `Source` tag.
      if (
        meaningful.length === 1 &&
        isMarkdocTagNode(meaningful[0]) &&
        meaningful[0].name === 'Source'
      ) {
        out.push(meaningful[0])
        continue
      }
    }
    out.push(child)
  }
  return out
}

function extractCodeText(children: MarkdocRenderNode[]): string {
  const parts: string[] = []
  for (const child of children) {
    if (isMarkdocTagNode(child) && child.name === 'pre') {
      parts.push(extractPlainText(child))
    } else if (typeof child === 'string') {
      parts.push(child)
    } else {
      parts.push(extractPlainText(child))
    }
  }
  return parts.join('').replace(/\n$/, '')
}

function hasNestedAttribute(attrNode: MarkdocTagNode): boolean {
  return Boolean(attrNode.attributes.__hasNested)
}

function groupAttributeRuns(children: MarkdocRenderNode[]): MarkdocRenderNode[] {
  const out: MarkdocRenderNode[] = []
  let run: MarkdocTagNode[] = []

  const flush = () => {
    if (run.length === 0) return
    const hasSecondary = run.some((item) => item.attributes.secondary === true)
    const hasNested = run.some((item) => hasNestedAttribute(item))
    const locations = [
      ...new Set(
        run
          .map((item) => item.attributes.in)
          .filter((value): value is string => typeof value === 'string')
      ),
    ]
    out.push({
      $$mdtype: 'Tag',
      name: 'AttributeList',
      attributes: {
        hasSecondary,
        hasNested,
        locations,
      },
      children: run,
    })
    run = []
  }

  for (const child of children) {
    if (isMarkdocTagNode(child) && child.name === 'Attribute') {
      run.push(child)
    } else if (isWhitespaceText(child) && run.length > 0) {
      continue
    } else {
      flush()
      out.push(child)
    }
  }
  flush()
  return out
}

function normalizeNode(node: MarkdocRenderNode): MarkdocRenderNode {
  if (Array.isArray(node)) {
    return node.map(normalizeNode)
  }
  if (!isMarkdocTagNode(node)) {
    return node
  }

  let children = unwrapBlockTagParagraphs(node.children.map(normalizeNode))
  const attrs: Record<string, unknown> = { ...node.attributes }

  if (node.name === 'CodeBlock') {
    const code = extractCodeText(children)
    return {
      $$mdtype: 'Tag',
      name: 'CodeBlock',
      attributes: { ...attrs, code },
      children: [],
    }
  }

  if (node.name === 'CodeTabs') {
    const tabs: ExtractedCodeTabItem[] = []
    let index = 0
    for (const child of children) {
      if (!isMarkdocTagNode(child) || child.name !== 'CodeBlock') continue
      const language = String(child.attributes.language ?? 'text')
      const title =
        typeof child.attributes.title === 'string'
          ? child.attributes.title
          : undefined
      const kind =
        child.attributes.kind === 'request' ||
        child.attributes.kind === 'response'
          ? child.attributes.kind
          : 'snippet'
      const panel = child.attributes.panel === 'aside' ? 'aside' : 'inline'
      const variant =
        child.attributes.variant === 'local-development' ||
        child.attributes.variant === 'legacy'
          ? child.attributes.variant
          : 'default'
      const code = String(child.attributes.code ?? '')
      tabs.push({
        key: `${language}:${index}`,
        language,
        ...(title ? { title } : {}),
        kind,
        panel,
        variant,
        code,
      })
      index += 1
    }
    return {
      $$mdtype: 'Tag',
      name: 'CodeTabs',
      attributes: {
        ...attrs,
        tabs,
        allAside: tabs.length > 0 && tabs.every((t) => t.panel === 'aside'),
      },
      children: [],
    }
  }

  if (node.name === 'StateMachine') {
    const states: ExtractedStateItem[] = []
    const transitions: ExtractedTransitionItem[] = []
    for (const child of children) {
      if (!isMarkdocTagNode(child)) continue
      if (child.name === 'State') {
        states.push({
          id: String(child.attributes.id ?? ''),
          label: String(child.attributes.label ?? ''),
          terminal: child.attributes.terminal === true,
          ...(typeof child.attributes.computedBadge === 'string'
            ? { computedBadge: child.attributes.computedBadge }
            : {}),
          description: extractPlainText(child.children).trim(),
        })
      } else if (child.name === 'Transition') {
        transitions.push({
          from: String(child.attributes.from ?? ''),
          to: String(child.attributes.to ?? ''),
          event: String(child.attributes.event ?? ''),
          ...(typeof child.attributes.condition === 'string'
            ? { condition: child.attributes.condition }
            : {}),
          allowed: child.attributes.allowed !== false,
          ...(typeof child.attributes.sideEffects === 'string'
            ? { sideEffects: child.attributes.sideEffects }
            : {}),
          reason: extractPlainText(child.children).trim(),
        })
      }
    }
    return {
      $$mdtype: 'Tag',
      name: 'StateMachine',
      attributes: { ...attrs, states, transitions },
      children: [],
    }
  }

  if (node.name === 'Sequence') {
    const steps: ExtractedSequenceStepItem[] = []
    for (const child of children) {
      if (!isMarkdocTagNode(child) || child.name !== 'SequenceStep') continue
      steps.push({
        from: String(child.attributes.from ?? ''),
        to: String(child.attributes.to ?? ''),
        label: String(child.attributes.label ?? ''),
        sync: child.attributes.sync !== false,
        ...(typeof child.attributes.source === 'string'
          ? { source: child.attributes.source }
          : {}),
        note: extractPlainText(child.children).trim(),
      })
    }
    return {
      $$mdtype: 'Tag',
      name: 'Sequence',
      attributes: { ...attrs, steps },
      children: [],
    }
  }

  if (node.name === 'Steps') {
    const variant =
      typeof attrs.variant === 'string' ? attrs.variant : 'numbered'
    let stepIndex = 0
    children = children.map((child) => {
      if (!isMarkdocTagNode(child) || child.name !== 'Step') return child
      stepIndex += 1
      return {
        ...child,
        attributes: {
          ...child.attributes,
          stepNumber: stepIndex,
          stepsVariant: variant,
        },
      }
    })
  }

  if (node.name === 'Tabs') {
    const tabMeta: Array<{ key: string; label: string }> = []
    let tabIndex = 0
    children = children.map((child) => {
      if (!isMarkdocTagNode(child) || child.name !== 'Tab') return child
      const label = String(child.attributes.label ?? `Tab ${tabIndex + 1}`)
      const key =
        typeof child.attributes.value === 'string' &&
        child.attributes.value.trim() !== ''
          ? child.attributes.value.trim()
          : label
      tabMeta.push({ key, label })
      tabIndex += 1
      return {
        ...child,
        attributes: {
          ...child.attributes,
          tabKey: key,
        },
      }
    })
    attrs.tabs = tabMeta
  }

  if (node.name === 'Errors') {
    const domains = new Set<string>()
    let errorCount = 0
    for (const child of children) {
      if (!isMarkdocTagNode(child) || child.name !== 'ErrorItem') continue
      errorCount += 1
      if (typeof child.attributes.domain === 'string') {
        domains.add(child.attributes.domain)
      }
    }
    attrs.domains = [...domains].sort()
    attrs.errorCount = errorCount
  }

  if (node.name === 'Attribute') {
    const nestedAttrs: MarkdocTagNode[] = []
    const enumValues: MarkdocTagNode[] = []
    const body: MarkdocRenderNode[] = []
    for (const child of children) {
      if (isMarkdocTagNode(child) && child.name === 'Attribute') {
        nestedAttrs.push(child)
      } else if (isMarkdocTagNode(child) && child.name === 'EnumValue') {
        enumValues.push(child)
      } else if (isMarkdocTagNode(child) && child.name === 'p') {
        const inlineBody: MarkdocRenderNode[] = []
        let extracted = false
        for (const inner of child.children) {
          if (isMarkdocTagNode(inner) && inner.name === 'EnumValue') {
            enumValues.push(inner)
            extracted = true
          } else if (isMarkdocTagNode(inner) && inner.name === 'Attribute') {
            nestedAttrs.push(inner)
            extracted = true
          } else {
            inlineBody.push(inner)
          }
        }
        if (!extracted) {
          body.push(child)
          continue
        }
        while (inlineBody.length > 0 && isWhitespaceText(inlineBody[0])) {
          inlineBody.shift()
        }
        while (
          inlineBody.length > 0 &&
          isWhitespaceText(inlineBody[inlineBody.length - 1])
        ) {
          inlineBody.pop()
        }
        if (inlineBody.length > 0) {
          body.push({ ...child, children: inlineBody })
        }
      } else {
        body.push(child)
      }
    }
    return {
      $$mdtype: 'Tag',
      name: 'Attribute',
      attributes: {
        ...attrs,
        __hasNested: nestedAttrs.length > 0,
        __nestedCount: nestedAttrs.length,
        __enumCount: enumValues.length,
      },
      children: [...body, ...enumValues, ...nestedAttrs],
    }
  }

  // Group contiguous runs of Attribute tags in any non-Attribute container.
  if (
    children.some((c) => isMarkdocTagNode(c) && c.name === 'Attribute')
  ) {
    children = groupAttributeRuns(children)
  }

  return {
    $$mdtype: 'Tag',
    name: node.name,
    attributes: attrs,
    children,
  }
}

/**
 * Parses, sanitizes against the SDK's allowlisted schema, transforms via
 * `@876/projects/docs-markdoc`, and normalizes the tree into a serializable
 * `MarkdocRenderNode` ready for React rendering.
 */
export function prepareMarkdocTree(markdown: string): MarkdocRenderNode {
  const ast = parseMarkdoc(markdown)
  ast.children = sanitizeAstChildren(ast.children, null, 0, false)
  const transformed = transformMarkdoc(ast) as unknown as MarkdocRenderNode
  return normalizeNode(transformed)
}
