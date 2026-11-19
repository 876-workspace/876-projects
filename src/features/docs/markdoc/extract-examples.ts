import type { DocsPageDetail } from '@876/projects/contracts'

import type { DocsPanelExample } from '../docs-page-view.js'
import {
  containsMarkdocTags,
  isMarkdocTagNode,
  prepareMarkdocTree,
  type ExtractedCodeTabItem,
  type MarkdocRenderNode,
} from './sanitize.js'

type EnclosingOp = {
  method?: string
  path?: string
  call?: string
}

function collectAsideExamples(
  node: MarkdocRenderNode,
  op: EnclosingOp,
  out: DocsPanelExample[]
): void {
  if (Array.isArray(node)) {
    for (const item of node) collectAsideExamples(item, op, out)
    return
  }
  if (!isMarkdocTagNode(node)) return

  let nextOp = op
  if (node.name === 'Endpoint') {
    nextOp = {
      method:
        typeof node.attributes.method === 'string'
          ? node.attributes.method
          : undefined,
      path:
        typeof node.attributes.path === 'string'
          ? node.attributes.path
          : undefined,
    }
  } else if (node.name === 'Method') {
    nextOp = {
      call:
        typeof node.attributes.signature === 'string'
          ? node.attributes.signature
          : typeof node.attributes.name === 'string'
            ? node.attributes.name
            : undefined,
    }
  }

  if (node.name === 'CodeTabs') {
    const tabs = Array.isArray(node.attributes.tabs)
      ? (node.attributes.tabs as ExtractedCodeTabItem[])
      : []
    const asideTabs = tabs.filter((tab) => tab.panel === 'aside')
    const responseTab = asideTabs.find((tab) => tab.kind === 'response')
    const requestTabs = asideTabs.filter((tab) => tab.kind !== 'response')
    if (requestTabs.length > 0) {
      for (const tab of requestTabs) {
        out.push({
          language: tab.language,
          title:
            tab.title ??
            (typeof node.attributes.title === 'string'
              ? node.attributes.title
              : tab.language),
          code: tab.code,
          ...(responseTab ? { response: responseTab.code } : {}),
          ...(nextOp.method ? { method: nextOp.method } : {}),
          ...(nextOp.path ? { path: nextOp.path } : {}),
          ...(nextOp.call ? { call: nextOp.call } : {}),
        })
      }
    } else if (responseTab) {
      out.push({
        language: responseTab.language,
        title: responseTab.title ?? 'Response',
        code: '',
        response: responseTab.code,
        ...(nextOp.method ? { method: nextOp.method } : {}),
        ...(nextOp.path ? { path: nextOp.path } : {}),
        ...(nextOp.call ? { call: nextOp.call } : {}),
      })
    }
    return
  }

  if (node.name === 'CodeBlock' && node.attributes.panel === 'aside') {
    const language = String(node.attributes.language ?? 'text')
    const title =
      typeof node.attributes.title === 'string'
        ? node.attributes.title
        : node.attributes.kind === 'response'
          ? 'Response'
          : language
    const code = String(node.attributes.code ?? '')
    const isResponse = node.attributes.kind === 'response'
    if (isResponse && out.length > 0 && !out[out.length - 1]!.response) {
      out[out.length - 1]!.response = code
    } else {
      out.push({
        language,
        title,
        code: isResponse ? '' : code,
        ...(isResponse ? { response: code } : {}),
        ...(nextOp.method ? { method: nextOp.method } : {}),
        ...(nextOp.path ? { path: nextOp.path } : {}),
        ...(nextOp.call ? { call: nextOp.call } : {}),
      })
    }
    return
  }

  for (const child of node.children) {
    collectAsideExamples(child, nextOp, out)
  }
}

/**
 * Extracts `{% code panel="aside" %}` snippets from Markdoc source into
 * `DocsPanelExample[]` for the sticky right-hand `DocsCodePanel` (spec §4.2 #6).
 */
export function extractMarkdocAsideExamples(
  markdown: string
): DocsPanelExample[] {
  if (!containsMarkdocTags(markdown)) return []
  const tree = prepareMarkdocTree(markdown)
  const out: DocsPanelExample[] = []
  collectAsideExamples(tree, {}, out)
  return out
}

/** Extracts `panel="aside"` Markdoc examples across all authored sections of a page. */
export function extractPageMarkdocAsideExamples(
  detail: DocsPageDetail
): DocsPanelExample[] {
  const out: DocsPanelExample[] = []
  for (const section of detail.sections) {
    if (!section.bodyMarkdown || section.key === 'fields') continue
    const examples = extractMarkdocAsideExamples(section.bodyMarkdown)
    for (const example of examples) out.push(example)
  }
  return out
}
