'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/design-system/primitives/badge'
import {
  glossaryTermAnchorId,
  type GlossaryTermEntry,
} from './glossary-matcher'
import { Card } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'

export type GlossaryViewProps = {
  terms: readonly GlossaryTermEntry[]
  initialHasMore?: boolean
  fetchParams?: {
    project?: string
    shared?: boolean
  }
  projectId?: string | null
  projectName?: string | null
  projectLabels?: Readonly<Record<string, string>>
  docsHref?: string | null
  decisionsHref?: string | null
  sharedGlossaryHref?: string | null
}

type ScopeFilter = 'all' | 'project' | 'shared'

function statusTone(status: string): 'positive' | 'warning' | 'neutral' {
  if (status === 'agreed') return 'positive'
  if (status === 'proposed') return 'warning'
  return 'neutral'
}

function sourceStateLabel(
  state: GlossaryTermEntry['sourceState']
): string | null {
  if (state === 'missing') return 'Missing in Git'
  if (state === 'conflict') return 'Parse error in Git'
  return null
}

export function GlossaryView({
  terms,
  initialHasMore = false,
  fetchParams,
  projectId = null,
  projectName = null,
  projectLabels = {},
  docsHref = null,
  decisionsHref = null,
  sharedGlossaryHref = null,
}: GlossaryViewProps) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<ScopeFilter>('all')
  const [includeRetired, setIncludeRetired] = useState(false)
  const [pageState, setPageState] = useState<{
    baseTerms: readonly GlossaryTermEntry[]
    baseHasMore: boolean
    extraTerms: GlossaryTermEntry[]
    hasMore: boolean
  }>(() => ({
    baseTerms: terms,
    baseHasMore: initialHasMore,
    extraTerms: [],
    hasMore: initialHasMore,
  }))
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [searchState, setSearchState] = useState<{
    query: string
    terms: GlossaryTermEntry[]
    hasMore: boolean
  } | null>(null)
  const [searchingQuery, setSearchingQuery] = useState<string | null>(null)

  const loadedTerms = useMemo(() => {
    if (
      pageState.baseTerms === terms &&
      pageState.baseHasMore === initialHasMore &&
      pageState.extraTerms.length > 0
    ) {
      return [...terms, ...pageState.extraTerms]
    }
    return terms
  }, [terms, initialHasMore, pageState])
  const hasMore =
    pageState.baseTerms === terms && pageState.baseHasMore === initialHasMore
      ? pageState.hasMore
      : initialHasMore

  const trimmed = query.trim().toLowerCase()
  const rawQuery = query.trim()
  const hasFetchParams = Boolean(fetchParams)
  const fetchProject = fetchParams?.project
  const fetchShared = fetchParams?.shared

  const buildApiUrl = useCallback(
    (extra: { after?: string; q?: string }) => {
      const params = new URLSearchParams()
      if (fetchProject) params.set('project', fetchProject)
      if (fetchShared !== undefined) params.set('shared', String(fetchShared))
      if (extra.q) params.set('q', extra.q)
      if (extra.after) params.set('after', extra.after)
      params.set('limit', '50')
      return `/api/glossary?${params.toString()}`
    },
    [fetchProject, fetchShared]
  )

  const isServerSearchActive = Boolean(hasFetchParams && hasMore && rawQuery)
  const searchTerms =
    isServerSearchActive && searchState?.query === rawQuery
      ? searchState.terms
      : null
  const searchHasMore =
    isServerSearchActive && searchState?.query === rawQuery
      ? searchState.hasMore
      : false
  const searching = isServerSearchActive && searchingQuery === rawQuery

  // When more pages exist on the server, back search with `/api/glossary?q=...`
  // so terms beyond the currently loaded page are always discoverable (S11).
  useEffect(() => {
    if (!isServerSearchActive) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setSearchingQuery(rawQuery)
      setLoadError(null)
      try {
        const res = await fetch(buildApiUrl({ q: rawQuery }), {
          signal: controller.signal,
        })
        if (!res.ok) throw new Error('Search request failed.')
        const json = (await res.json()) as {
          data?: { data?: GlossaryTermEntry[]; has_more?: boolean } | null
          error?: { message?: string } | null
        }
        if (json.error || !json.data) {
          throw new Error(json.error?.message ?? 'Glossary search failed.')
        }
        setSearchState({
          query: rawQuery,
          terms: json.data.data ?? [],
          hasMore: Boolean(json.data.has_more),
        })
      } catch (err) {
        if (controller.signal.aborted) return
        setLoadError(
          err instanceof Error ? err.message : 'Glossary search failed.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setSearchingQuery((current) =>
            current === rawQuery ? null : current
          )
        }
      }
    }, 150)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [isServerSearchActive, rawQuery, buildApiUrl])

  const handleLoadMore = async () => {
    if (!fetchParams || loadingMore || !hasMore) return
    const lastId = loadedTerms[loadedTerms.length - 1]?.id
    if (!lastId) return
    setLoadingMore(true)
    setLoadError(null)
    try {
      const res = await fetch(buildApiUrl({ after: lastId }))
      if (!res.ok) throw new Error('Could not load more glossary terms.')
      const json = (await res.json()) as {
        data?: { data?: GlossaryTermEntry[]; has_more?: boolean } | null
        error?: { message?: string } | null
      }
      if (json.error || !json.data) {
        throw new Error(
          json.error?.message ?? 'Could not load more glossary terms.'
        )
      }
      const nextBatch = json.data.data ?? []
      const nextHasMore = Boolean(json.data.has_more) && nextBatch.length > 0
      setPageState((prev) => {
        const prevExtra =
          prev.baseTerms === terms && prev.baseHasMore === initialHasMore
            ? prev.extraTerms
            : []
        const seen = new Set([
          ...terms.map((item) => item.id),
          ...prevExtra.map((item) => item.id),
        ])
        return {
          baseTerms: terms,
          baseHasMore: initialHasMore,
          extraTerms: [
            ...prevExtra,
            ...nextBatch.filter((item) => !seen.has(item.id)),
          ],
          hasMore: nextHasMore,
        }
      })
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not load more glossary terms.'
      )
    } finally {
      setLoadingMore(false)
    }
  }

  const activeSource = searchTerms ?? loadedTerms

  const visible = useMemo(() => {
    return activeSource
      .filter((entry) => {
        if (!includeRetired && entry.status === 'retired') return false
        if (projectId) {
          if (scope === 'project' && entry.projectId !== projectId) return false
          if (scope === 'shared' && entry.projectId !== null) return false
        }
        if (!trimmed || searchTerms !== null) return true
        return (
          entry.term.toLowerCase().includes(trimmed) ||
          entry.definition.toLowerCase().includes(trimmed) ||
          entry.context.toLowerCase().includes(trimmed) ||
          entry.avoid.some((word) => word.toLowerCase().includes(trimmed))
        )
      })
      .sort((a, b) => {
        const cmp = a.term.localeCompare(b.term)
        return cmp !== 0 ? cmp : a.context.localeCompare(b.context)
      })
  }, [activeSource, includeRetired, projectId, scope, trimmed, searchTerms])

  const hasRetired = useMemo(
    () => activeSource.some((entry) => entry.status === 'retired'),
    [activeSource]
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search terms, definitions, or words to avoid"
            aria-label="Search glossary"
            className="border-line bg-raised text-fg placeholder:text-fg-muted focus-visible:outline-info h-9 w-72 max-w-full rounded-md border px-3 text-sm focus-visible:outline-2"
          />
          {projectId ? (
            <div
              role="group"
              aria-label="Glossary scope"
              className="border-line bg-raised inline-flex rounded-md border p-0.5 text-xs"
            >
              {(
                [
                  ['all', 'All'],
                  ['project', projectName ?? 'Project'],
                  ['shared', 'Shared'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scope === value}
                  onClick={() => setScope(value)}
                  className={`rounded px-2.5 py-1 font-medium transition-colors ${
                    scope === value
                      ? 'bg-muted text-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {hasRetired ? (
            <label className="text-fg-muted flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={includeRetired}
                onChange={(event) => setIncludeRetired(event.target.checked)}
              />
              Show retired
            </label>
          ) : null}
        </div>
        <nav
          aria-label="Glossary links"
          className="flex flex-wrap items-center gap-4 text-xs font-medium"
        >
          {docsHref ? (
            <Link
              href={docsHref}
              className="text-info underline underline-offset-4"
            >
              Docs
            </Link>
          ) : null}
          {decisionsHref ? (
            <Link
              href={decisionsHref}
              className="text-info underline underline-offset-4"
            >
              Decisions
            </Link>
          ) : null}
          {sharedGlossaryHref ? (
            <Link
              href={sharedGlossaryHref}
              className="text-info underline underline-offset-4"
            >
              Shared glossary
            </Link>
          ) : null}
        </nav>
      </div>

      {visible.length === 0 ? (
        <Card className="text-fg-muted p-6 text-center text-sm">
          {trimmed
            ? 'No glossary terms match your search.'
            : 'No glossary terms yet.'}
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((entry) => {
            const matchedAvoid = trimmed
              ? entry.avoid.find((word) => word.toLowerCase().includes(trimmed))
              : undefined
            const stateWarning = sourceStateLabel(entry.sourceState)
            const scopeLabel = entry.projectId
              ? (projectLabels[entry.projectId] ??
                (entry.projectId === projectId
                  ? (projectName ?? 'Project')
                  : 'Project'))
              : 'Shared'

            return (
              <li
                key={entry.id}
                id={glossaryTermAnchorId(entry.term, entry.context)}
              >
                <Card className="flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="text-fg text-base font-semibold">
                        {entry.term}
                      </h2>
                      {entry.context ? (
                        <span className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 text-xs">
                          {entry.context}
                        </span>
                      ) : null}
                      <span className="text-fg-muted text-xs">
                        {scopeLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {stateWarning ? (
                        <Badge tone="warning">{stateWarning}</Badge>
                      ) : null}
                      <Badge tone={statusTone(entry.status)}>
                        {entry.status}
                      </Badge>
                    </div>
                  </div>

                  {matchedAvoid ? (
                    <p className="text-info text-xs font-medium">
                      Use {entry.term} instead of {matchedAvoid}.
                    </p>
                  ) : null}

                  <p className="text-fg text-sm leading-6">
                    {entry.definition}
                  </p>

                  {entry.avoid.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-fg-muted font-medium">Avoid:</span>
                      {entry.avoid.map((word) => (
                        <span
                          key={word}
                          className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 line-through"
                        >
                          {word}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {entry.source === 'git' ? (
                    <p className="text-fg-muted text-xs">
                      Read-only in Projects · Edit{' '}
                      <code className="font-mono">
                        {entry.sourcePath ?? 'GLOSSARY.md'}
                      </code>{' '}
                      in Git.
                    </p>
                  ) : null}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      {loadError ? (
        <p role="alert" className="text-danger text-xs">
          {loadError}
        </p>
      ) : null}
      {searching ? (
        <p className="text-fg-muted text-xs">Searching glossary…</p>
      ) : null}
      {searchTerms !== null && searchHasMore ? (
        <p className="text-fg-muted text-xs">
          Showing the first 50 matches. Refine your search to narrow results.
        </p>
      ) : null}
      {searchTerms === null && hasMore && fetchParams ? (
        <div className="flex justify-center">
          <Button
            variant={null}
            size={null}
            loading={loadingMore}
            type="button"

            onClick={handleLoadMore}
            className="border-line bg-raised text-fg hover:bg-muted rounded-md border px-4 py-1.5 text-sm font-medium disabled:opacity-50"
          >
            Load more terms
          </Button>
        </div>
      ) : null}
    </div>
  )
}
