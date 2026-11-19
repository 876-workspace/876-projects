import Markdoc from '@markdoc/markdoc'
import type { Node, RenderableTreeNode } from '@markdoc/markdoc'
import { MARKDOC_CONFIG } from './schema.js'

/**
 * Shared Markdoc tokenizer with HTML passthrough strictly disabled (spec §4.1).
 */
export const MARKDOC_TOKENIZER = new Markdoc.Tokenizer({ html: false })

export type ParseMarkdocOptions = {
  file?: string
}

/**
 * Parses Markdoc source into a Markdoc AST using `@markdoc/markdoc` with
 * HTML passthrough disabled and conditional table tags disabled.
 */
export function parseMarkdoc(
  markdown: string,
  options: ParseMarkdocOptions = {}
): Node {
  const tokens = MARKDOC_TOKENIZER.tokenize(markdown)
  // Fenced code blocks are literal code: variables/functions/conditionals are
  // disabled (spec §4.1), so do not parse `{% ... %}` inside code fences.
  for (const token of tokens) {
    if (token.type === 'fence') {
      token.children = null
    }
  }
  return Markdoc.parse(tokens, {
    ...(options.file ? { file: options.file } : {}),
    conditionalTags: [],
    location: true,
  })
}

/**
 * Transforms a Markdoc document or AST into a serializable `RenderableTreeNode`
 * using the allowlisted `MARKDOC_CONFIG`.
 */
export function transformMarkdoc(
  markdownOrAst: string | Node
): RenderableTreeNode {
  const ast =
    typeof markdownOrAst === 'string'
      ? parseMarkdoc(markdownOrAst)
      : markdownOrAst
  return Markdoc.transform(ast, MARKDOC_CONFIG)
}

export type MarkdocSecretAttributeSignal = {
  tag: string
  attribute: string
  value: string
  /** True when this is a `default` attribute on `{% attribute secret=true %}`. */
  isSecretAttrDefault: boolean
}

export type MarkdocStrictProseSignal = {
  tag: 'callout' | 'steps'
  text: string
}

export type MarkdocLintSignals = {
  /** Reader-tier prose outside code/source/under-the-hood/callout/steps/maintainer blocks. */
  readerProse: string
  /** Reader prose inside `{% callout %}` and `{% steps %}` blocks (strict DW-08 on Guides/Reference). */
  strictProse: MarkdocStrictProseSignal[]
  /** String values inside Markdoc tag attributes for DW-02 secret checks. */
  secretAttributeValues: MarkdocSecretAttributeSignal[]
  /** Count of `{% step %}` tags in the section (DW-10 quickstart steps). */
  stepTagCount: number
  /** True when the section contains a `{% code language="..." %}` tag (DW-10 examples). */
  hasTaggedCodeTag: boolean
}

const DW08_EXEMPT_TAGS = new Set([
  'source',
  'under-the-hood',
  'code',
  'code-tabs',
])

function collectAttributeStrings(
  value: unknown,
  tag: string,
  attribute: string,
  out: MarkdocSecretAttributeSignal[]
): void {
  if (typeof value === 'string') {
    out.push({ tag, attribute, value, isSecretAttrDefault: false })
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectAttributeStrings(item, tag, attribute, out)
    }
    return
  }
  if (value && typeof value === 'object') {
    // Skip Markdoc AST expressions (Variable/Function); they have no literal secret strings.
    if ('$$mdtype' in value) return
    for (const [key, nested] of Object.entries(value)) {
      collectAttributeStrings(nested, tag, `${attribute}.${key}`, out)
    }
  }
}

function collectProseFromNode(
  node: Node,
  keepInlineCode: boolean,
  chunks: string[]
): void {
  if (node.type === 'fence' || node.type === 'comment') return
  if (node.type === 'tag') {
    const tagName = node.tag ?? ''
    if (DW08_EXEMPT_TAGS.has(tagName)) return
    if (tagName === 'visibility' && node.attributes.for === 'maintainers') {
      return
    }
    if (
      (tagName === 'callout' || tagName === 'step') &&
      typeof node.attributes.title === 'string' &&
      node.attributes.title.trim() !== ''
    ) {
      chunks.push(node.attributes.title)
    }
  }
  if (node.type === 'text') {
    if (typeof node.attributes.content === 'string') {
      chunks.push(node.attributes.content)
    }
    return
  }
  if (node.type === 'code') {
    if (keepInlineCode && typeof node.attributes.content === 'string') {
      chunks.push(node.attributes.content)
    }
    return
  }
  if (node.type === 'softbreak' || node.type === 'hardbreak') {
    chunks.push('\n')
    return
  }
  for (const child of node.children) {
    collectProseFromNode(child, keepInlineCode, chunks)
  }
  if (
    node.type === 'paragraph' ||
    node.type === 'heading' ||
    node.type === 'item'
  ) {
    chunks.push('\n')
  }
}

/**
 * Extracts AST-aware signals for DW-02, DW-08, and DW-10 write-time checks.
 */
export function extractMarkdocLintSignals(
  markdownOrAst: string | Node,
  options: { keepInlineCode?: boolean } = {}
): MarkdocLintSignals {
  const ast =
    typeof markdownOrAst === 'string'
      ? parseMarkdoc(markdownOrAst)
      : markdownOrAst
  const keepInlineCode = options.keepInlineCode ?? true
  const readerChunks: string[] = []
  const strictProse: MarkdocStrictProseSignal[] = []
  const secretAttributeValues: MarkdocSecretAttributeSignal[] = []
  let stepTagCount = 0
  let hasTaggedCodeTag = false

  // First pass over the entire AST for DW-02 attributes and DW-10 structural counts.
  for (const node of ast.walk()) {
    if (node.type !== 'tag') continue
    const tagName = node.tag ?? ''
    if (tagName === 'step') stepTagCount += 1
    if (
      tagName === 'code' &&
      typeof node.attributes.language === 'string' &&
      node.attributes.language.trim() !== ''
    ) {
      hasTaggedCodeTag = true
    }
    for (const [attr, value] of Object.entries(node.attributes)) {
      collectAttributeStrings(value, tagName, attr, secretAttributeValues)
    }
    if (
      tagName === 'attribute' &&
      node.attributes.secret === true &&
      node.attributes.default !== undefined &&
      node.attributes.default !== null
    ) {
      const text = String(node.attributes.default).trim()
      if (text !== '') {
        secretAttributeValues.push({
          tag: 'attribute',
          attribute: 'default',
          value: text,
          isSecretAttrDefault: true,
        })
      }
    }
  }

  // Second pass separating normal reader prose from callout/steps strict prose
  // while skipping DW-08-exempt subtrees (fence, source, under-the-hood, code, code-tabs).
  function walkProse(node: Node): void {
    if (node.type === 'fence' || node.type === 'comment') return
    if (node.type === 'tag') {
      const tagName = node.tag ?? ''
      if (DW08_EXEMPT_TAGS.has(tagName)) return
      if (tagName === 'visibility' && node.attributes.for === 'maintainers') {
        return
      }
      if (tagName === 'callout' || tagName === 'steps') {
        const chunks: string[] = []
        collectProseFromNode(node, keepInlineCode, chunks)
        const text = chunks.join('').trim()
        if (text !== '') {
          strictProse.push({ tag: tagName, text })
        }
        return
      }
    }
    if (node.type === 'text') {
      if (typeof node.attributes.content === 'string') {
        readerChunks.push(node.attributes.content)
      }
      return
    }
    if (node.type === 'code') {
      if (keepInlineCode && typeof node.attributes.content === 'string') {
        readerChunks.push(node.attributes.content)
      }
      return
    }
    if (node.type === 'softbreak' || node.type === 'hardbreak') {
      readerChunks.push('\n')
      return
    }
    for (const child of node.children) {
      walkProse(child)
    }
    if (
      node.type === 'paragraph' ||
      node.type === 'heading' ||
      node.type === 'item'
    ) {
      readerChunks.push('\n')
    }
  }

  walkProse(ast)

  return {
    readerProse: readerChunks.join(''),
    strictProse,
    secretAttributeValues,
    stepTagCount,
    hasTaggedCodeTag,
  }
}
