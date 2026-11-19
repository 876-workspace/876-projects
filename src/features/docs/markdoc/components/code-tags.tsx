'use client'

import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'

import {
  DOCS_CODE_LANGUAGE_STORAGE_KEY,
  writeUrlLanguage,
} from '../../components/docs-code-panel.js'
import { useMarkdocRenderContext } from '../context.js'
import type { ExtractedCodeTabItem } from '../sanitize.js'

const CODE_LANGUAGE_EVENT = 'docs:code-language'

function storageKeyForSync(syncKey: string): string {
  return syncKey === 'codeLanguage'
    ? DOCS_CODE_LANGUAGE_STORAGE_KEY
    : `docs.tabs.${syncKey}`
}

function eventNameForSync(syncKey: string): string {
  return syncKey === 'codeLanguage'
    ? CODE_LANGUAGE_EVENT
    : `docs:tabs:${syncKey}`
}

function readSyncedValue(syncKey: string): string | null {
  if (typeof window === 'undefined') return null
  if (syncKey === 'codeLanguage') {
    const fromUrl = new URLSearchParams(window.location.search).get('lang')
    if (fromUrl) return fromUrl
  }
  try {
    return window.localStorage.getItem(storageKeyForSync(syncKey))
  } catch {
    return null
  }
}

function writeSyncedValue(syncKey: string, value: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKeyForSync(syncKey), value)
  } catch {
    // Storage may be disabled.
  }
  if (syncKey === 'codeLanguage') {
    writeUrlLanguage(value)
  }
  try {
    window.dispatchEvent(
      new CustomEvent(eventNameForSync(syncKey), { detail: value })
    )
  } catch {
    // Ignore event dispatch failures.
  }
}

function useSyncedLanguage(syncKey: string): string | null {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined') return () => {}
      const eventName = eventNameForSync(syncKey)
      window.addEventListener(eventName, onChange)
      window.addEventListener('storage', onChange)
      window.addEventListener('popstate', onChange)
      return () => {
        window.removeEventListener(eventName, onChange)
        window.removeEventListener('storage', onChange)
        window.removeEventListener('popstate', onChange)
      }
    },
    () => readSyncedValue(syncKey),
    () => null
  )
}

function CopyCodeButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label}`}
      className="focus-visible:outline-info text-fg-muted hover:text-fg text-caption shrink-0 cursor-pointer rounded px-2 py-0.5 focus-visible:outline-2"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

const VARIANT_LABELS: Record<string, string> = {
  'local-development': 'Local development',
  legacy: 'Legacy',
}

/**
 * Single tagged code snippet (`{% code %}`, spec §4.2 #6).
 * When `panel="aside"` and the page mounts a sticky `DocsCodePanel`, renders
 * stacked below `xl` (`xl:hidden`) so desktop does not duplicate the snippet.
 */
export function CodeBlock({
  id,
  language,
  title,
  kind = 'snippet',
  panel = 'inline',
  variant = 'default',
  code = '',
}: {
  id?: string
  language: string
  title?: string
  kind?: 'request' | 'response' | 'snippet'
  panel?: 'aside' | 'inline'
  variant?: 'default' | 'local-development' | 'legacy'
  code?: string
}) {
  const { hasAsidePanel } = useMarkdocRenderContext()
  const hideOnDesktop = panel === 'aside' && hasAsidePanel
  const headerLabel = title ?? language

  return (
    <div
      id={id}
      data-markdoc-tag="code"
      data-language={language}
      data-code-kind={kind}
      data-code-panel={panel}
      data-code-variant={variant}
      className={`border-line bg-fg/[0.03] my-3 max-w-full overflow-hidden rounded-lg border ${
        hideOnDesktop ? 'xl:hidden' : ''
      }`.trim()}
    >
      <div className="border-line flex items-center justify-between gap-2 border-b px-3 py-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-fg text-caption truncate font-medium">
            {headerLabel}
          </span>
          {title && title.toLowerCase() !== language.toLowerCase() ? (
            <span className="text-fg-muted text-caption font-mono">
              {language}
            </span>
          ) : null}
          {kind !== 'snippet' ? (
            <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 capitalize">
              {kind}
            </span>
          ) : null}
          {variant !== 'default' && VARIANT_LABELS[variant] ? (
            <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
              {VARIANT_LABELS[variant]}
            </span>
          ) : null}
        </div>
        <CopyCodeButton text={code} label={headerLabel} />
      </div>
      <pre className="max-w-full min-w-0 overflow-auto p-3 text-[0.8125rem] leading-6 whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  )
}

/**
 * Synchronized language/runtime code tabs (`{% code-tabs %}`, spec §4.2 #6).
 * Syncs `syncKey="codeLanguage"` with `localStorage['docs.codeLanguage']` and
 * `?lang=` via `replaceState`.
 */
export function CodeTabs({
  id,
  title,
  syncKey = 'codeLanguage',
  tabs = [],
  allAside = false,
}: {
  id?: string
  title?: string
  syncKey?: string
  tabs?: ExtractedCodeTabItem[]
  allAside?: boolean
}) {
  const { hasAsidePanel } = useMarkdocRenderContext()
  const baseId = useId()
  const synced = useSyncedLanguage(syncKey)
  const [chosen, setChosen] = useState<string | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  if (tabs.length === 0) return null

  const matchTab = (candidate: string | null): ExtractedCodeTabItem | undefined => {
    if (!candidate) return undefined
    const lower = candidate.toLowerCase()
    return (
      tabs.find((tab) => tab.language.toLowerCase() === lower) ??
      tabs.find((tab) => tab.key === candidate)
    )
  }

  const activeTab =
    matchTab(synced) ?? matchTab(chosen) ?? tabs[0]!
  const activeIndex = tabs.indexOf(activeTab)
  const hideOnDesktop = allAside && hasAsidePanel

  function selectTab(tab: ExtractedCodeTabItem) {
    setChosen(tab.language)
    writeSyncedValue(syncKey, tab.language)
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    let nextIndex = -1
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = tabs.length - 1
    if (nextIndex === -1) return
    event.preventDefault()
    const nextTab = tabs[nextIndex]!
    selectTab(nextTab)
    tabRefs.current[nextIndex]?.focus()
  }

  return (
    <section
      id={id}
      aria-label={title ?? 'Code examples'}
      data-markdoc-tag="code-tabs"
      data-sync-key={syncKey}
      className={`border-line bg-fg/[0.03] my-4 max-w-full overflow-hidden rounded-lg border ${
        hideOnDesktop ? 'xl:hidden' : ''
      }`.trim()}
    >
      {title ? (
        <div className="border-line text-fg text-small border-b px-3 py-2 font-medium">
          {title}
        </div>
      ) : null}
      <div className="border-line flex items-center justify-between gap-2 border-b px-2 pt-1.5">
        <div
          role="tablist"
          aria-label={title ? `${title} languages` : 'Code languages'}
          className="flex flex-wrap gap-1"
        >
          {tabs.map((tab, index) => {
            const selected = index === activeIndex
            const tabLabel = tab.title ?? tab.language
            return (
              <button
                key={tab.key}
                ref={(node) => {
                  tabRefs.current[index] = node
                }}
                id={`${baseId}-tab-${index}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${index}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab)}
                onKeyDown={(event) => onKeyDown(index, event)}
                className={`focus-visible:outline-info text-caption cursor-pointer rounded-t-md px-2.5 py-1.5 font-medium focus-visible:outline-2 ${
                  selected
                    ? 'bg-fg/[0.08] text-fg'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {tabLabel}
              </button>
            )
          })}
        </div>
        <CopyCodeButton
          text={activeTab.code}
          label={activeTab.title ?? activeTab.language}
        />
      </div>
      <div
        id={`${baseId}-panel-${activeIndex}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeIndex}`}
        data-language={activeTab.language}
      >
        <pre className="max-w-full min-w-0 overflow-auto p-3 text-[0.8125rem] leading-6 whitespace-pre">
          <code>{activeTab.code}</code>
        </pre>
      </div>
    </section>
  )
}
