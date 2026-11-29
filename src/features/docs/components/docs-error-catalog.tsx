'use client'

import { useMemo, useState } from 'react'
import type { ErrorCatalogSnapshot } from '@876/projects/contracts'

import { DocsBuiltDisclosure } from './docs-layer-context.js'

type ErrorEntry = ErrorCatalogSnapshot['errors'][number]

/**
 * Interactive, filterable Error Catalogue renderer for generated
 * `error-catalog` snapshots (spec §3.4 #15): live search by code/domain/status,
 * domain filter pills, stable `#<code>` anchors, `renamedTo` links, and
 * `Where raised` provenance behind the "How it's built" disclosure.
 */
export function DocsErrorCatalog({
  entries,
}: {
  entries: readonly ErrorEntry[]
}) {
  const [query, setQuery] = useState('')
  const [activeDomain, setActiveDomain] = useState('')

  const documented = useMemo(
    () =>
      entries.filter(
        (entry) =>
          entry.annotation?.meaning &&
          entry.annotation.trigger &&
          entry.annotation.recovery
      ).length,
    [entries]
  )

  const allDomains = useMemo(
    () => [...new Set(entries.map((entry) => entry.domain))].sort(),
    [entries]
  )

  const normalizedQuery = query.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      entries.filter((entry) => {
        if (activeDomain && entry.domain !== activeDomain) return false
        if (!normalizedQuery) return true
        const haystack = [
          entry.code,
          entry.domain,
          entry.message ?? '',
          entry.status !== null ? String(entry.status) : '',
          entry.renamedTo ?? '',
          entry.annotation?.meaning ?? '',
          entry.annotation?.trigger ?? '',
          entry.annotation?.recovery ?? '',
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(normalizedQuery)
      }),
    [entries, activeDomain, normalizedQuery]
  )

  const visibleDomains = useMemo(
    () => [...new Set(filtered.map((entry) => entry.domain))].sort(),
    [filtered]
  )

  return (
    <div data-testid="docs-error-catalog">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-fg-muted text-caption">
          {entries.length} errors · {documented} documented ·{' '}
          {entries.length - documented} need descriptions
        </p>
        {entries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter error codes…"
              aria-label="Filter error codes"
              className="border-line bg-surface text-fg placeholder:text-fg-muted focus-visible:outline-info text-caption rounded-md border px-2.5 py-1 focus-visible:outline-2"
            />
            {allDomains.length > 1 ? (
              <div
                role="group"
                aria-label="Filter by domain"
                className="flex flex-wrap gap-1"
              >
                <button
                  type="button"
                  aria-pressed={activeDomain === ''}
                  onClick={() => setActiveDomain('')}
                  className={`text-caption focus-visible:outline-info cursor-pointer rounded px-2 py-0.5 focus-visible:outline-2 ${
                    activeDomain === ''
                      ? 'bg-fg/[0.1] text-fg font-medium'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  All
                </button>
                {allDomains.map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    aria-pressed={activeDomain === domain}
                    onClick={() => setActiveDomain(domain)}
                    className={`text-caption focus-visible:outline-info cursor-pointer rounded px-2 py-0.5 focus-visible:outline-2 ${
                      activeDomain === domain
                        ? 'bg-fg/[0.1] text-fg font-medium'
                        : 'text-fg-muted hover:text-fg'
                    }`}
                  >
                    {domain}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {visibleDomains.length === 0 ? (
        <p className="text-fg-muted text-small mt-4">
          No error codes match the current filter.
        </p>
      ) : (
        visibleDomains.map((domain) => (
          <section key={domain} className="mt-6">
            <h3 className="text-fg font-medium">{domain}</h3>
            {filtered
              .filter((entry) => entry.domain === domain)
              .map((entry) => (
                <section
                  key={entry.code}
                  id={entry.code}
                  className="border-line mt-4 scroll-mt-24 border-t pt-4"
                >
                  <h4 className="text-small font-mono">
                    <a href={`#${encodeURIComponent(entry.code)}`}>
                      {entry.code}
                    </a>
                  </h4>
                  <p>{entry.message}</p>
                  {entry.renamedTo ? (
                    <p>
                      Replaced by{' '}
                      {entries.some(
                        (candidate) => candidate.code === entry.renamedTo
                      ) ? (
                        <a
                          className="underline"
                          href={`#${encodeURIComponent(entry.renamedTo)}`}
                        >
                          {entry.renamedTo}
                        </a>
                      ) : (
                        <code>{entry.renamedTo}</code>
                      )}
                      .
                    </p>
                  ) : null}
                  <p className="text-fg-muted text-caption">
                    {entry.status ?? 'No HTTP status'} · {entry.state}
                    {entry.retryable === null
                      ? ''
                      : entry.retryable
                        ? ' · Retryable'
                        : ' · Not retryable'}
                  </p>
                  {entry.annotation?.meaning ? (
                    <p className="mt-2">{entry.annotation.meaning}</p>
                  ) : null}
                  {entry.annotationProvenance?.origin === 'agent-inferred' &&
                  entry.annotationProvenance.reviewState !== 'reviewed' ? (
                    <p className="text-fg-muted text-caption">Inferred</p>
                  ) : null}
                  {entry.annotation?.trigger ? (
                    <p className="mt-2">Trigger: {entry.annotation.trigger}</p>
                  ) : null}
                  <p className="mt-2">
                    {entry.annotation?.recovery
                      ? `Recovery: ${entry.annotation.recovery}`
                      : 'Needs a recovery description.'}
                  </p>
                  {entry.annotation?.notes ? (
                    <p className="text-fg-muted mt-2">
                      {entry.annotation.notes}
                    </p>
                  ) : null}
                  {entry.thrownBy && entry.thrownBy.length > 0 ? (
                    <DocsBuiltDisclosure
                      summary="Where raised"
                      className="border-line mt-3 rounded border px-3 py-2"
                      summaryClassName="text-fg-muted text-caption cursor-pointer font-medium"
                    >
                      <ul className="text-caption mt-2 flex flex-col gap-1 font-mono">
                        {entry.thrownBy.map((ref, index) => (
                          <li key={`${ref.path}-${index}`}>
                            {ref.path}
                            {ref.symbol ? `#${ref.symbol}` : ''}
                            {ref.line ? `:${ref.line}` : ''}
                          </li>
                        ))}
                      </ul>
                    </DocsBuiltDisclosure>
                  ) : null}
                </section>
              ))}
          </section>
        ))
      )}
    </div>
  )
}
