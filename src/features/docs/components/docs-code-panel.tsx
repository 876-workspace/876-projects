'use client'

import { useState, useSyncExternalStore } from 'react'

import type { DocsPanelExample } from '../docs-page-view.js'
import { panelExamplesFor, useDocsScroll } from './docs-scroll-context.js'

export const DOCS_CODE_LANGUAGE_STORAGE_KEY = 'docs.codeLanguage'
const CODE_LANGUAGE_EVENT = 'docs:code-language'

function readStoredLanguage(): string | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(DOCS_CODE_LANGUAGE_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStoredLanguage(language: string): void {
  try {
    window.localStorage.setItem(DOCS_CODE_LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Storage may be disabled or full; the panel's own choice still applies.
  }
  try {
    window.dispatchEvent(
      new CustomEvent(CODE_LANGUAGE_EVENT, { detail: language })
    )
  } catch {
    // Ignore event dispatch failures.
  }
}

function readUrlLanguage(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('lang')
}

/**
 * Puts the language in the address as `?lang=` without a history entry
 * (spec §5.4), so a copied link opens on the same tab.
 */
export function writeUrlLanguage(language: string): void {
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.get('lang') === language) return
    url.searchParams.set('lang', language)
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // An address that cannot be rewritten keeps the stored choice only.
  }
}

function subscribeLanguage(onChange: () => void): () => void {
  window.addEventListener(CODE_LANGUAGE_EVENT, onChange)
  window.addEventListener('storage', onChange)
  window.addEventListener('popstate', onChange)
  return () => {
    window.removeEventListener(CODE_LANGUAGE_EVENT, onChange)
    window.removeEventListener('storage', onChange)
    window.removeEventListener('popstate', onChange)
  }
}

/**
 * The stored language preference. The server snapshot is null, so the first
 * client render matches the server's HTML (no hydration mismatch) and the
 * stored choice applies right after hydration.
 */
function useStoredLanguage(): string | null {
  return useSyncExternalStore(subscribeLanguage, readStoredLanguage, () => null)
}

/** The `?lang=` in the address; it wins over the stored choice. */
function useUrlLanguage(): string | null {
  return useSyncExternalStore(subscribeLanguage, readUrlLanguage, () => null)
}

function matchLanguage(
  languages: readonly string[],
  candidate: string | null
): string | null {
  if (!candidate) return null
  if (languages.includes(candidate)) return candidate
  const lower = candidate.toLowerCase()
  return languages.find((entry) => entry.toLowerCase() === lower) ?? null
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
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
      onClick={copy}
      title={`Copy ${label.toLowerCase()}`}
      className="focus-visible:outline-info text-fg-muted hover:text-fg text-small shrink-0 rounded-md px-2 py-0.5 focus-visible:outline-2"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** Code that wraps or scrolls inside its own block, never the page (D08). */
const CODE_BLOCK =
  'max-w-full min-w-0 overflow-auto px-3 pb-3 pt-1 text-[0.8125rem] leading-6 whitespace-pre'

/**
 * The right column of a reference page (D08): the method and path (or call),
 * the request with a tab per language that has a real example, then the
 * response, or "No example response yet" with the documented status codes.
 * Each block has its own Copy button.
 */
export function DocsCodePanel({
  examples,
}: {
  examples: readonly DocsPanelExample[]
}) {
  const [active, setActive] = useState(0)
  const stored = useStoredLanguage()
  const fromUrl = useUrlLanguage()
  const [chosen, setChosen] = useState<string | null>(null)
  const languages = [
    ...new Set(
      examples
        .filter((example) => example.code.trim() !== '')
        .map((example) => example.language)
    ),
  ]

  if (examples.length === 0) return null
  const language =
    matchLanguage(languages, fromUrl) ??
    matchLanguage(languages, stored) ??
    matchLanguage(languages, chosen) ??
    languages[0] ??
    null
  const visible = examples.filter(
    (example) => example.language === language && example.code.trim() !== ''
  )
  const current = visible[Math.min(active, visible.length - 1)] ?? examples[0]!
  const hasCode = current.code.trim() !== ''
  const response =
    typeof current.response === 'string' && current.response.trim() !== ''
      ? current.response
      : null
  const isHttp = !!(current.method && current.path)
  const statuses = current.statuses ?? []

  return (
    <section
      aria-label="Code examples"
      className="border-line bg-fg/[0.03] max-w-full min-w-0 overflow-hidden rounded-lg border"
    >
      {isHttp ? (
        <div className="border-line text-small flex flex-wrap items-center gap-2 border-b px-3 py-2 font-mono">
          <span className="bg-fg/[0.08] text-caption rounded px-2 py-0.5 font-mono uppercase">
            {current.method!.toUpperCase()}
          </span>
          <span className="min-w-0 break-all">{current.path}</span>
        </div>
      ) : current.call ? (
        <div className="border-line text-small border-b px-3 py-2 font-mono break-words">
          <code>{current.call}</code>
        </div>
      ) : null}
      {hasCode ? (
        <div data-testid="docs-code-request">
          {languages.length > 1 ? (
            <div
              role="tablist"
              aria-label="Language"
              className="border-line flex flex-wrap gap-1 border-b px-2 pt-2"
            >
              {languages.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  role="tab"
                  aria-selected={entry === language}
                  onClick={() => {
                    setChosen(entry)
                    setActive(0)
                    writeUrlLanguage(entry)
                    writeStoredLanguage(entry)
                  }}
                  className={`focus-visible:outline-info text-small rounded-t-md px-2.5 py-1 focus-visible:outline-2 ${
                    entry === language
                      ? 'bg-fg/[0.08] text-fg font-medium'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {entry}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 px-3 pt-2">
            {visible.length > 1 ? (
              <select
                aria-label="Example"
                value={active}
                onChange={(event) => setActive(Number(event.target.value))}
                className="text-small min-w-0 bg-transparent"
              >
                {visible.map((example, index) => (
                  <option key={index} value={index}>
                    {example.title}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-fg-muted text-small min-w-0 truncate font-medium">
                {current.title}
              </p>
            )}
            <CopyButton text={current.code} label="Request" />
          </div>
          <pre className={`max-h-[60svh] ${CODE_BLOCK}`}>
            <code>{current.code}</code>
          </pre>
        </div>
      ) : null}
      {response ? (
        <div className="border-line border-t" data-testid="docs-code-response">
          <div className="flex items-center justify-between gap-2 px-3 pt-2">
            <p className="text-fg-muted text-small font-medium">Response</p>
            <CopyButton text={response} label="Response" />
          </div>
          <pre className={`max-h-[40svh] ${CODE_BLOCK}`}>
            <code>{response}</code>
          </pre>
        </div>
      ) : isHttp ? (
        <div
          className="border-line text-small border-t px-3 py-2"
          data-testid="docs-code-response"
        >
          <p className="text-fg-muted font-medium">Response</p>
          <p className="text-fg-muted mt-1">No example response yet</p>
          {statuses.length ? (
            <ul
              aria-label="Response status codes"
              className="mt-1 flex flex-wrap gap-1.5 font-mono"
            >
              {statuses.map((status) => (
                <li
                  key={status}
                  className="bg-fg/[0.06] text-caption rounded px-1.5 py-0.5"
                >
                  {status}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/**
 * The shell's one sticky code panel (spec §5.3): it shows the examples of the
 * section the reader is on, falling back to the page's, and keeps the chosen
 * language across sections. A section with no examples of its own shows its
 * title and a note rather than the previous section's code.
 */
export function DocsFollowingCodePanel({
  fallback,
}: {
  fallback: readonly DocsPanelExample[]
}) {
  const { sections, activeId } = useDocsScroll()
  const { sourceId, examples } = panelExamplesFor(sections, activeId, fallback)
  const source = sourceId
    ? sections.find((section) => section.id === sourceId)
    : undefined
  return (
    <div
      key={sourceId ?? 'page'}
      data-panel-section={sourceId ?? undefined}
      className="animate-in fade-in transition-opacity duration-150 motion-reduce:animate-none motion-reduce:transition-none"
    >
      {examples.length > 0 ? (
        <DocsCodePanel examples={examples} />
      ) : source ? (
        <section
          aria-label="Code examples"
          className="border-line text-small rounded-lg border border-dashed px-3 py-3"
        >
          <p className="text-fg-muted text-caption font-medium tracking-wide uppercase">
            {source.title}
          </p>
          <p className="text-fg-muted mt-1">No code example for this section.</p>
        </section>
      ) : null}
    </div>
  )
}
