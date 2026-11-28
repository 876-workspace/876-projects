import React, { Fragment, type ReactNode } from 'react'
import { isForbiddenMarkdocAttribute } from '@876/projects/docs-markdoc'

import { DecisionContextProvider } from '@/features/decisions/decision-context'
import { GlossaryAnnotatedText } from '@/features/glossary/glossary-annotated-text'

import type { DocsLayerKey } from '../docs-layers.js'
import {
  MARKDOC_COMPONENTS,
  type MarkdocComponentMap,
} from './components/index.js'
import {
  MarkdocRenderProvider,
  type MarkdocReferencesInput,
} from './context.js'
import {
  isMarkdocTagNode,
  prepareMarkdocTree,
  type MarkdocRenderNode,
} from './sanitize.js'

const ALLOWED_HTML_ELEMENTS = new Set([
  'section',
  'div',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'em',
  'strong',
  's',
  'del',
  'hr',
  'br',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'a',
  'img',
])

const FORBIDDEN_REACT_PROPS = new Set([
  'dangerouslysetinnerhtml',
  'srcdoc',
  'formaction',
  'style',
  'class',
  'classname',
])

const MARKDOC_PROSE_CLASS =
  'text-foreground/90 max-w-full min-w-0 text-[0.9375rem] leading-7 [overflow-wrap:anywhere] [&_blockquote]:border-info/50 [&_blockquote]:text-muted-foreground [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_code]:break-words [&_h1]:text-foreground [&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-foreground [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:text-foreground [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:text-[0.9375rem] [&_h4]:font-semibold [&_hr]:border-border [&_hr]:my-4 [&_li]:my-0.5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-3 [&_strong]:text-foreground [&_strong]:font-semibold [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5'

function sanitizeElementProps(
  attrs: Record<string, unknown>,
  isCustomComponent: boolean,
  deepRender: (value: unknown) => unknown
): Record<string, unknown> {
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs)) {
    const lower = key.toLowerCase()
    if (FORBIDDEN_REACT_PROPS.has(lower)) continue
    if (isForbiddenMarkdocAttribute(key)) continue
    // On raw HTML elements, allow only standard safe attributes.
    if (
      !isCustomComponent &&
      key !== 'id' &&
      key !== 'href' &&
      key !== 'src' &&
      key !== 'alt' &&
      key !== 'title' &&
      key !== 'align' &&
      key !== 'start' &&
      key !== 'colSpan' &&
      key !== 'rowSpan' &&
      key !== 'data-language'
    ) {
      continue
    }
    safe[key] = deepRender(value)
  }
  return safe
}

const GLOSSARY_PROSE_TAGS = new Set([
  'p',
  'li',
  'blockquote',
  'td',
  'th',
  'em',
  'strong',
])

const GLOSSARY_EXCLUDED_TAGS = new Set([
  'code',
  'pre',
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])

/**
 * Renders a Markdoc `RenderableTreeNode` (`$$mdtype: 'Tag'`) to React elements
 * following `@markdoc/markdoc`'s React renderer contract, with strict HTML tag
 * allowlisting, forbidden-prop stripping, and no raw HTML injection.
 */
export function renderMarkdocNode(
  node: MarkdocRenderNode,
  components: MarkdocComponentMap = MARKDOC_COMPONENTS,
  key?: string | number,
  annotateGlossary = false
): ReactNode {
  function deepRender(value: unknown): unknown {
    if (value === null || value === undefined || typeof value !== 'object') {
      return value
    }
    if (Array.isArray(value)) {
      return value.map((item) => deepRender(item))
    }
    if (isMarkdocTagNode(value)) {
      return render(value, undefined, false, false)
    }
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, deepRender(v)])
    )
  }

  function render(
    current: MarkdocRenderNode,
    itemKey?: string | number,
    inProse = false,
    inExcluded = false
  ): ReactNode {
    if (
      current === null ||
      current === undefined ||
      typeof current === 'boolean'
    ) {
      return null
    }
    if (typeof current === 'string') {
      if (annotateGlossary && inProse && !inExcluded) {
        return (
          <GlossaryAnnotatedText key={itemKey}>
            {current}
          </GlossaryAnnotatedText>
        )
      }
      return current
    }
    if (typeof current === 'number') {
      return current
    }
    if (Array.isArray(current)) {
      return React.createElement(
        Fragment,
        itemKey !== undefined ? { key: itemKey } : null,
        ...current.map((child, idx) => render(child, idx, inProse, inExcluded))
      )
    }
    if (!isMarkdocTagNode(current)) {
      return null
    }

    const { name, attributes = {}, children = [] } = current
    if (typeof name !== 'string' || name.length === 0) return null

    // Document root `article` from Markdoc.nodes.document becomes a Fragment so
    // it never nests a duplicate `<article>` inside `DocsDetail`'s `<article>`.
    if (name === 'article') {
      return React.createElement(
        Fragment,
        itemKey !== undefined ? { key: itemKey } : null,
        ...children.map((child, idx) => render(child, idx, inProse, inExcluded))
      )
    }

    const component = Object.hasOwn(components, name)
      ? components[name]
      : undefined
    const isCustomComponent = Boolean(component)

    if (!isCustomComponent && !ALLOWED_HTML_ELEMENTS.has(name)) {
      return null
    }

    const safeProps = sanitizeElementProps(
      attributes,
      isCustomComponent,
      deepRender
    )
    if (itemKey !== undefined) {
      safeProps.key = itemKey
    }

    const nextExcluded =
      inExcluded || (!isCustomComponent && GLOSSARY_EXCLUDED_TAGS.has(name))
    const nextProse =
      !nextExcluded &&
      (inProse || (!isCustomComponent && GLOSSARY_PROSE_TAGS.has(name)))

    const target = component ?? name
    const renderedChildren = children.map((child, idx) =>
      render(child, idx, nextProse, nextExcluded)
    )
    return renderedChildren.length > 0
      ? React.createElement(target, safeProps, ...renderedChildren)
      : React.createElement(target, safeProps)
  }

  return render(node, key)
}

export type MarkdocContentProps = {
  markdown: string
  docsBase?: string
  projectId?: string
  canMaintain?: boolean
  references?: MarkdocReferencesInput
  hasAsidePanel?: boolean
  pageLayer?: DocsLayerKey
  components?: MarkdocComponentMap
  className?: string
}

/**
 * Renders a pre-normalized `MarkdocRenderNode` tree inside the Markdoc render
 * context (and optional `DecisionContextProvider`).
 */
export function MarkdocTreeView({
  tree,
  docsBase,
  projectId,
  canMaintain = false,
  references,
  hasAsidePanel = false,
  pageLayer,
  components = MARKDOC_COMPONENTS,
  className = '',
}: Omit<MarkdocContentProps, 'markdown'> & { tree: MarkdocRenderNode }) {
  const serializedReferences =
    references instanceof Map ? Object.fromEntries(references) : references
  const rendered = (
    <MarkdocRenderProvider
      value={{
        docsBase,
        projectId,
        canMaintain,
        references: serializedReferences,
        hasAsidePanel,
        pageLayer,
      }}
    >
      <div
        data-markdoc-root=""
        className={`${MARKDOC_PROSE_CLASS} ${className}`.trim()}
      >
        {renderMarkdocNode(tree, components, undefined, true)}
      </div>
    </MarkdocRenderProvider>
  )

  return projectId ? (
    <DecisionContextProvider value={{ projectId }}>
      {rendered}
    </DecisionContextProvider>
  ) : (
    rendered
  )
}

/**
 * Parses, sanitizes, transforms, and renders Markdoc content with all 28
 * allowlisted SDK tags (D03, spec §4.2). Safe for SSR and client rendering.
 */
export function MarkdocContent({
  markdown,
  ...rest
}: MarkdocContentProps) {
  const tree = prepareMarkdocTree(markdown)
  return <MarkdocTreeView tree={tree} {...rest} />
}
