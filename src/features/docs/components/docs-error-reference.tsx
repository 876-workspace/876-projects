'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { DocsErrorReferenceEntry } from '@876/projects/contracts'

/** The href of one code's page in the error reference. */
export function errorCodeHref(publicationBase: string, code: string): string {
  return `${publicationBase}/${code.split('/').map(encodeURIComponent).join('/')}`
}

type Filters = {
  service: string
  status: string
  category: string
  retryable: string
}

const EMPTY: Filters = { service: '', status: '', category: '', retryable: '' }

/** The entries a filter set keeps (D05): every set filter must match. */
export function filterErrorReference(
  entries: readonly DocsErrorReferenceEntry[],
  filters: Partial<Filters>
): DocsErrorReferenceEntry[] {
  return entries.filter(
    (entry) =>
      (!filters.service || entry.service === filters.service) &&
      (!filters.status || String(entry.status ?? '') === filters.status) &&
      (!filters.category || entry.category === filters.category) &&
      (!filters.retryable ||
        String(entry.retryable ?? 'unknown') === filters.retryable)
  )
}

function distinct(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => !!value))].sort()
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="text-caption text-fg-muted flex items-center gap-1.5">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="border-line bg-raised text-fg text-caption rounded-md border px-2 py-1"
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * The error reference (D05): one row per code with status, category,
 * retryability, owner and how many operations raise it, filtered by
 * service, status, category and retryability. Each row is anchored by its
 * code and links to the code's page.
 */
export function DocsErrorReferenceTable({
  entries,
  publicationBase,
}: {
  entries: readonly DocsErrorReferenceEntry[]
  publicationBase: string
}) {
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const options = useMemo(
    () => ({
      service: distinct(entries.map((entry) => entry.service)),
      status: distinct(
        entries.map((entry) => (entry.status ? String(entry.status) : null))
      ),
      category: distinct(entries.map((entry) => entry.category)),
    }),
    [entries]
  )
  const rows = useMemo(
    () => filterErrorReference(entries, filters),
    [entries, filters]
  )
  const set = (key: keyof Filters) => (value: string) =>
    setFilters((current) => ({ ...current, [key]: value }))
  return (
    <div className="mt-6" data-testid="docs-error-reference">
      <div
        role="group"
        aria-label="Filter error codes"
        className="flex flex-wrap items-center gap-3"
      >
        <Select
          label="Service"
          value={filters.service}
          options={options.service.map((value) => ({ value, label: value }))}
          onChange={set('service')}
        />
        <Select
          label="Status"
          value={filters.status}
          options={options.status.map((value) => ({ value, label: value }))}
          onChange={set('status')}
        />
        <Select
          label="Category"
          value={filters.category}
          options={options.category.map((value) => ({ value, label: value }))}
          onChange={set('category')}
        />
        <Select
          label="Retryable"
          value={filters.retryable}
          options={[
            { value: 'true', label: 'Retryable' },
            { value: 'false', label: 'Not retryable' },
            { value: 'unknown', label: 'Unknown' },
          ]}
          onChange={set('retryable')}
        />
        <span className="text-fg-muted text-caption">
          {rows.length} of {entries.length} codes
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-fg-muted text-small mt-4">
          No error codes match these filters.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="text-small w-full min-w-[640px] text-left">
            <thead className="text-fg-muted text-caption">
              <tr>
                <th className="py-1 pr-3 font-medium">Code</th>
                <th className="py-1 pr-3 font-medium">Status</th>
                <th className="py-1 pr-3 font-medium">Category</th>
                <th className="py-1 pr-3 font-medium">Retryable</th>
                <th className="py-1 pr-3 font-medium">Owner</th>
                <th className="py-1 font-medium">Operations</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {rows.map((entry) => (
                <tr key={entry.code} id={entry.code} className="scroll-mt-24">
                  <td className="py-1.5 pr-3 font-mono break-all">
                    <Link
                      href={errorCodeHref(publicationBase, entry.code)}
                      className="hover:underline"
                    >
                      {entry.code}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3">{entry.status ?? '—'}</td>
                  <td className="py-1.5 pr-3">{entry.category ?? '—'}</td>
                  <td className="py-1.5 pr-3">
                    {entry.retryable === null
                      ? 'Unknown'
                      : entry.retryable
                        ? 'Yes'
                        : 'No'}
                  </td>
                  <td className="py-1.5 pr-3 font-mono">{entry.service}</td>
                  <td className="py-1.5">{entry.endpoints.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
