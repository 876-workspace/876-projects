'use client'

import { createContext, useContext, type ReactNode } from 'react'

import {
  withLayerModeHref,
  type DocsLayerKey,
  type DocsLayerMode,
} from '../docs-layers.js'
import { docsPageHref } from '../docs-tree.js'
import type { DocsKeyReference, DocsKeyReferences } from '../docs-units.js'

export type MarkdocReferencesInput =
  | DocsKeyReferences
  | Readonly<Record<string, DocsKeyReference>>

export type MarkdocRenderContextValue = {
  /** Base docs route for the active project, e.g. `/projects/prj_1/docs`. */
  docsBase?: string
  /** Project id used by `DecisionChip` to resolve architectural decisions. */
  projectId?: string
  /** Viewer has `docs.maintain` permission (controls `visibility for="maintainers"`). */
  canMaintain: boolean
  /** Map or plain record from unitKey/entityKey to published page title and pageKey. */
  references?: MarkdocReferencesInput
  /** True when the enclosing page mounts a right-hand sticky `DocsCodePanel`. */
  hasAsidePanel?: boolean
  /** True when rendered inside an already-collapsible technical block (`UnderTheHood`). */
  insideBuiltDisclosure?: boolean
  /** Active page's D04 layer (`internals` keeps `{% source %}` open inline). */
  pageLayer?: DocsLayerKey
}

const MarkdocRenderContext = createContext<MarkdocRenderContextValue>({
  canMaintain: false,
})

export function MarkdocRenderProvider({
  value,
  children,
}: {
  value: MarkdocRenderContextValue
  children: ReactNode
}) {
  return (
    <MarkdocRenderContext.Provider value={value}>
      {children}
    </MarkdocRenderContext.Provider>
  )
}

export function useMarkdocRenderContext(): MarkdocRenderContextValue {
  return useContext(MarkdocRenderContext)
}

function humanizeTargetSlug(raw: string): string {
  const withoutKind = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw
  const cleaned = withoutKind.replace(/^\.\/?/, '')
  const segments = cleaned.split('/').filter(Boolean)
  const leaf = segments.at(-1) ?? cleaned
  return leaf.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function defaultPageKeyForTarget(raw: string): string {
  const trimmed = raw.trim().replace(/^\/+/, '')
  const colonAt = trimmed.indexOf(':')
  if (colonAt === -1) return trimmed
  const kind = trimmed.slice(0, colonAt).trim()
  const rest = trimmed
    .slice(colonAt + 1)
    .replace(/^\.\/?/, '')
    .replace(/^\/+/, '')
  return rest ? `${kind}/${rest}` : kind
}

/**
 * Resolves a Markdoc `targetEntity` / `entityKey` / `used-by` target into a
 * human-readable label and clickable Docs href (spec §4.2 #10, #17, #18).
 *
 * Looks up published pages in `references` first, then builds a canonical docs
 * URL under `docsBase`, preserving `?view=built` when targeting `internals` or
 * when the reader is in `"How it's built"` mode.
 */
function lookupReference(
  references: MarkdocReferencesInput | undefined,
  key: string
): DocsKeyReference | undefined {
  if (!references) return undefined
  if (typeof (references as DocsKeyReferences).get === 'function') {
    return (references as DocsKeyReferences).get(key)
  }
  const record = references as Readonly<Record<string, DocsKeyReference>>
  return Object.hasOwn(record, key) ? record[key] : undefined
}

export function resolveDocsTargetLink(
  target: string,
  options: {
    docsBase?: string
    references?: MarkdocReferencesInput
    targetLayer?: 'internals' | 'operations'
    mode?: DocsLayerMode
  }
): { label: string; href: string | null; key: string } {
  const trimmed = target.trim()
  const ref = lookupReference(options.references, trimmed)
  const label = ref?.title ?? humanizeTargetSlug(trimmed)
  const effectiveMode: DocsLayerMode =
    options.targetLayer === 'internals' || options.mode === 'built'
      ? 'built'
      : 'using'

  if (ref?.pageKey && options.docsBase) {
    return {
      label,
      href: withLayerModeHref(
        docsPageHref(options.docsBase, ref.pageKey),
        effectiveMode
      ),
      key: trimmed,
    }
  }
  if (trimmed.startsWith('/')) {
    return {
      label,
      href: withLayerModeHref(trimmed, effectiveMode),
      key: trimmed,
    }
  }
  if (options.docsBase) {
    const pageKey = defaultPageKeyForTarget(trimmed)
    return {
      label,
      href: withLayerModeHref(
        docsPageHref(options.docsBase, pageKey),
        effectiveMode
      ),
      key: trimmed,
    }
  }
  // Even without a project `docsBase` (e.g. isolated component render), emit a
  // clean relative docs anchor link so underlying API/service operations remain
  // linkable.
  const fallbackKey = defaultPageKeyForTarget(trimmed)
  const fallbackHref = withLayerModeHref(
    docsPageHref('/docs', fallbackKey),
    effectiveMode
  )
  return {
    label,
    href: fallbackHref,
    key: trimmed,
  }
}
