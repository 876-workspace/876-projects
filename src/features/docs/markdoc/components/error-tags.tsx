'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'

type ErrorsFilterValue = {
  query: string
  domain: string
}

const ErrorsFilterContext = createContext<ErrorsFilterValue>({
  query: '',
  domain: '',
})

/**
 * Error list / filterable Error Catalogue (`{% errors %}`, spec §3.4 #15 & §4.2 #5).
 */
export function Errors({
  id,
  title = 'Errors',
  searchable = false,
  domains = [],
  children,
}: {
  id?: string
  title?: string
  searchable?: boolean
  domains?: string[]
  children?: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [domain, setDomain] = useState('')

  return (
    <ErrorsFilterContext.Provider value={{ query, domain }}>
      <section
        id={id}
        data-markdoc-tag="errors"
        className="border-line my-4 rounded-lg border"
      >
        <div className="border-line flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <p className="text-fg text-small font-semibold">{title}</p>
          {searchable ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`${id ?? 'errors'}-search`}>
                Filter error codes
              </label>
              <input
                id={`${id ?? 'errors'}-search`}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter error codes…"
                aria-label="Filter error codes"
                className="border-line bg-surface text-fg placeholder:text-fg-muted focus-visible:outline-info text-caption rounded-md border px-2.5 py-1 focus-visible:outline-2"
              />
              {domains.length > 1 ? (
                <div
                  role="group"
                  aria-label="Filter by domain"
                  className="flex flex-wrap gap-1"
                >
                  <button
                    type="button"
                    aria-pressed={domain === ''}
                    onClick={() => setDomain('')}
                    className={`text-caption focus-visible:outline-info cursor-pointer rounded px-2 py-0.5 focus-visible:outline-2 ${
                      domain === ''
                        ? 'bg-fg/[0.1] text-fg font-medium'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    All
                  </button>
                  {domains.map((entry) => (
                    <button
                      key={entry}
                      type="button"
                      aria-pressed={domain === entry}
                      onClick={() => setDomain(entry)}
                      className={`text-caption focus-visible:outline-info cursor-pointer rounded px-2 py-0.5 focus-visible:outline-2 ${
                        domain === entry
                          ? 'bg-fg/[0.1] text-fg font-medium'
                          : 'text-fg-muted hover:text-fg'
                      }`}
                    >
                      {entry}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="divide-line divide-y">{children}</div>
      </section>
    </ErrorsFilterContext.Provider>
  )
}

/**
 * Single error entry (`{% error %}`, spec §3.4 #15 & §4.2 #5) with stable
 * `#<code>` anchor, HTTP status, retryable badge, domain, and rename link.
 */
export function ErrorItem({
  id,
  code,
  status,
  retryable = false,
  domain,
  state = 'active',
  renamedTo,
  children,
}: {
  id?: string
  code: string
  status?: number
  retryable?: boolean
  domain?: string
  state?: 'active' | 'deprecated' | 'renamed'
  renamedTo?: string
  children?: ReactNode
}) {
  const filter = useContext(ErrorsFilterContext)
  const trimmedQuery = filter.query.trim().toLowerCase()
  if (filter.domain && domain !== filter.domain) {
    return null
  }
  if (trimmedQuery) {
    const haystack = [
      code,
      domain ?? '',
      status !== undefined ? String(status) : '',
      renamedTo ?? '',
    ]
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(trimmedQuery)) {
      return null
    }
  }

  return (
    <div
      id={id ?? code}
      data-markdoc-tag="error"
      data-error-code={code}
      className="scroll-mt-24 px-4 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <code className="text-fg text-small font-mono font-semibold">
          {code}
        </code>
        {status !== undefined ? (
          <span className="bg-red-500/12 text-red-700 dark:text-red-300 text-caption rounded px-1.5 py-0.5 font-mono">
            {status}
          </span>
        ) : null}
        <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
          {retryable ? 'Retryable' : 'Not retryable'}
        </span>
        {domain ? (
          <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5">
            {domain}
          </span>
        ) : null}
        {state === 'deprecated' ? (
          <span className="bg-amber-500/12 text-amber-700 dark:text-amber-300 text-caption rounded px-1.5 py-0.5 font-medium">
            Deprecated
          </span>
        ) : null}
        {state === 'renamed' || renamedTo ? (
          <span className="text-fg-muted text-caption">
            Renamed to{' '}
            {renamedTo ? (
              <a
                href={`#${encodeURIComponent(renamedTo)}`}
                className="text-info font-mono underline underline-offset-2"
              >
                {renamedTo}
              </a>
            ) : (
              'another code'
            )}
          </span>
        ) : null}
      </div>
      {children ? (
        <div className="text-fg-muted text-small mt-1.5 leading-relaxed [&>p]:my-1 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
          {children}
        </div>
      ) : null}
    </div>
  )
}
