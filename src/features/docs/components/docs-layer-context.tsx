'use client'

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

import {
  DOCS_LAYER_MODE_QUERY_PARAM,
  DOCS_LAYER_MODE_QUERY_VALUE,
  DOCS_LAYER_MODE_STORAGE_KEY,
  parseDocsLayerModeParam,
  type DocsLayerMode,
} from '../docs-layers.js'

const LAYER_MODE_EVENT = 'docs:layer-mode'

type DocsLayerContextValue = {
  initialMode?: DocsLayerMode
  /** True on Internals pages where technical provenance should stay open. */
  forceBuilt?: boolean
}

const DocsLayerContext = createContext<DocsLayerContextValue>({})

function readStoredLayerMode(): DocsLayerMode | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(DOCS_LAYER_MODE_STORAGE_KEY)
    return raw === 'built' || raw === 'using' ? raw : null
  } catch {
    return null
  }
}

function readUrlLayerMode(): DocsLayerMode | null {
  if (typeof window === 'undefined') return null
  return parseDocsLayerModeParam(
    new URLSearchParams(window.location.search).get(DOCS_LAYER_MODE_QUERY_PARAM)
  )
}

/**
 * Updates `?view=built` in the URL without creating a browser history entry
 * (spec §5.4): adds `?view=built` in `'built'` mode and removes `view` in
 * `'using'` mode while preserving other query parameters (like `?lang=`) and
 * `#hash`.
 */
export function writeUrlLayerMode(mode: DocsLayerMode): void {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    const before = `${url.pathname}${url.search}${url.hash}`
    if (mode === 'built') {
      url.searchParams.set(
        DOCS_LAYER_MODE_QUERY_PARAM,
        DOCS_LAYER_MODE_QUERY_VALUE
      )
    } else {
      url.searchParams.delete(DOCS_LAYER_MODE_QUERY_PARAM)
    }
    const after = `${url.pathname}${url.search}${url.hash}`
    if (before !== after) {
      window.history.replaceState(null, '', after)
    }
  } catch {
    // URL rewriting is best-effort when history is restricted.
  }
}

/**
 * Persists the "Using it / How it's built" mode to `localStorage` and URL
 * (`?view=built`), then notifies every subscribed docs component on the page.
 */
export function setDocsLayerMode(mode: DocsLayerMode): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DOCS_LAYER_MODE_STORAGE_KEY, mode)
  } catch {
    // Storage may be disabled; URL + in-page event still sync the UI.
  }
  writeUrlLayerMode(mode)
  try {
    window.dispatchEvent(new CustomEvent(LAYER_MODE_EVENT, { detail: mode }))
  } catch {
    // Ignore event dispatch failures.
  }
}

function subscribeLayerMode(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(LAYER_MODE_EVENT, onChange)
  window.addEventListener('storage', onChange)
  window.addEventListener('popstate', onChange)
  return () => {
    window.removeEventListener(LAYER_MODE_EVENT, onChange)
    window.removeEventListener('storage', onChange)
    window.removeEventListener('popstate', onChange)
  }
}

/**
 * Optional provider for SSR initial layer mode or forcing technical sections
 * open on Internals pages. Components work even without a provider by reading
 * the shared URL + `localStorage` store directly.
 */
export function DocsLayerProvider({
  initialMode,
  forceBuilt = false,
  children,
}: {
  initialMode?: DocsLayerMode
  forceBuilt?: boolean
  children: ReactNode
}) {
  return (
    <DocsLayerContext.Provider value={{ initialMode, forceBuilt }}>
      {children}
    </DocsLayerContext.Provider>
  )
}

/**
 * Current "Using it / How it's built" mode. URL `?view=built` wins over
 * `localStorage['docs.layerMode']`, which wins over provider `initialMode`
 * and defaults to `'using'`.
 */
export function useDocsLayerMode(): DocsLayerMode {
  const ctx = useContext(DocsLayerContext)
  const fallback = ctx.initialMode ?? 'using'
  return useSyncExternalStore(
    subscribeLayerMode,
    () => readUrlLayerMode() ?? readStoredLayerMode() ?? fallback,
    () => fallback
  )
}

export function useDocsLayerState(): {
  mode: DocsLayerMode
  setMode: (next: DocsLayerMode) => void
  forceBuilt: boolean
} {
  const ctx = useContext(DocsLayerContext)
  const mode = useDocsLayerMode()
  return {
    mode,
    setMode: setDocsLayerMode,
    forceBuilt: Boolean(ctx.forceBuilt),
  }
}

/**
 * Collapsible technical disclosure synced to the "Using it / How it's built"
 * toggle (spec §3, §5.4). Closed by default in "Using it" mode, auto-opened in
 * "How it's built" mode, and still manually toggleable by clicking the summary.
 */
export function DocsBuiltDisclosure({
  summary,
  summaryExtra,
  defaultOpen = false,
  forceOpen = false,
  className,
  summaryClassName,
  testId,
  id,
  markdocTag,
  children,
}: {
  summary: ReactNode
  summaryExtra?: ReactNode
  defaultOpen?: boolean
  forceOpen?: boolean
  className?: string
  summaryClassName?: string
  testId?: string
  id?: string
  markdocTag?: string
  children: ReactNode
}) {
  const { mode, forceBuilt } = useDocsLayerState()
  const autoOpen = mode === 'built' || forceBuilt || forceOpen || defaultOpen
  const [override, setOverride] = useState<{
    forMode: DocsLayerMode
    open: boolean
  } | null>(null)
  const open =
    override && override.forMode === mode ? override.open : autoOpen

  return (
    <details
      id={id}
      open={open}
      onToggle={(event) => {
        const nextOpen = event.currentTarget.open
        setOverride(
          nextOpen === autoOpen ? null : { forMode: mode, open: nextOpen }
        )
      }}
      data-testid={testId}
      data-markdoc-tag={markdocTag}
      data-layer-state={open ? 'open' : 'collapsed'}
      className={className}
    >
      <summary
        className={
          summaryClassName ??
          'text-fg flex cursor-pointer list-none items-center justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden'
        }
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block shrink-0 transition-transform group-open:rotate-90"
          >
            ▸
          </span>
          <span className="min-w-0">{summary}</span>
        </span>
        {summaryExtra ? (
          <span className="shrink-0">{summaryExtra}</span>
        ) : null}
      </summary>
      {children}
    </details>
  )
}
