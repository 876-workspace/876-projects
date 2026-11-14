'use client'

import { useEffect, useState } from 'react'

import type { DocsCodeExample } from '../docs-units.js'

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
    if (typeof window === 'undefined') return
    window.localStorage.setItem(DOCS_CODE_LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Storage may be disabled or quota-exceeded; fall back to in-memory state.
  }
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

/** Sticky code panel for the right column: call header, tabs per language, example and response. */
export function DocsCodePanel({
  examples,
}: {
  examples: readonly DocsCodeExample[]
}) {
  const [active, setActive] = useState(0)
  const [copied, setCopied] = useState(false)
  const languages = [...new Set(examples.map((example) => example.language))]
  const [selectedLanguage, setSelectedLanguage] = useState<string | null>(
    () => readStoredLanguage()
  )

  useEffect(() => {
    function onLanguageChange(event: Event) {
      const detail =
        event instanceof CustomEvent && typeof event.detail === 'string'
          ? event.detail
          : readStoredLanguage()
      if (detail) {
        setSelectedLanguage(detail)
        setActive(0)
      }
    }
    window.addEventListener(CODE_LANGUAGE_EVENT, onLanguageChange)
    window.addEventListener('storage', onLanguageChange)
    return () => {
      window.removeEventListener(CODE_LANGUAGE_EVENT, onLanguageChange)
      window.removeEventListener('storage', onLanguageChange)
    }
  }, [])

  if (examples.length === 0) return null
  const language =
    matchLanguage(languages, selectedLanguage) ??
    matchLanguage(languages, readStoredLanguage()) ??
    languages[0] ??
    'text'
  const visible = examples.filter((example) => example.language === language)
  const current = visible[Math.min(active, visible.length - 1)] ?? examples[0]!
  const hasCode = current.code.trim() !== ''
  const hasResponse =
    typeof current.response === 'string' && current.response.trim() !== ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(current.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section
      aria-label="Code examples"
      className="border-line bg-fg/[0.03] min-w-0 rounded-lg border"
    >
      {current.method && current.path ? (
        <div className="border-line flex flex-wrap items-center gap-2 border-b px-3 py-2 font-mono text-small">
          <span className="bg-fg/[0.08] text-caption rounded px-2 py-0.5 font-mono uppercase">
            {current.method.toUpperCase()}
          </span>
          <span className="min-w-0 break-all">{current.path}</span>
        </div>
      ) : current.call ? (
        <div className="border-line border-b px-3 py-2 font-mono text-small break-words">
          <code>{current.call}</code>
        </div>
      ) : null}
      {languages.length > 1 ? (
        <div
          role="tablist"
          aria-label="Language"
          className="border-line flex gap-1 overflow-x-auto border-b px-2 pt-2"
        >
          {languages.map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={entry === language}
              onClick={() => {
                setSelectedLanguage(entry)
                setActive(0)
                writeStoredLanguage(entry)
                try {
                  window.dispatchEvent(
                    new CustomEvent(CODE_LANGUAGE_EVENT, { detail: entry })
                  )
                } catch {
                  // Ignore event dispatch failures
                }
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
      {hasCode ? (
        <>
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
              <p className="text-fg-muted text-small min-w-0 truncate">
                {current.title}
              </p>
            )}
            <button
              type="button"
              onClick={copy}
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small shrink-0 rounded-md px-2 py-0.5 focus-visible:outline-2"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="max-h-[60svh] overflow-auto p-3 text-[0.8125rem] leading-6">
            <code>{current.code}</code>
          </pre>
        </>
      ) : null}
      {hasResponse ? (
        <div className="border-line border-t px-3 py-2">
          <p className="text-fg-muted text-small font-medium">Response</p>
          <pre className="mt-1 max-h-[40svh] overflow-auto text-[0.8125rem] leading-6">
            <code>{current.response}</code>
          </pre>
        </div>
      ) : null}
    </section>
  )
}
