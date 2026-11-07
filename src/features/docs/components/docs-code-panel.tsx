'use client'

import { useState } from 'react'

import type { DocsCodeExample } from '../docs-units.js'

/** Sticky code panel for the right column: tabs per language, copy button. */
export function DocsCodePanel({
  examples,
}: {
  examples: readonly DocsCodeExample[]
}) {
  const [active, setActive] = useState(0)
  const [copied, setCopied] = useState(false)
  const languages = [...new Set(examples.map((example) => example.language))]
  const [language, setLanguage] = useState(languages[0] ?? 'text')
  if (examples.length === 0) return null
  const visible = examples.filter((example) => example.language === language)
  const current = visible[Math.min(active, visible.length - 1)] ?? examples[0]!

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
                setLanguage(entry)
                setActive(0)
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
    </section>
  )
}
