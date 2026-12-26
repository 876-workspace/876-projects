'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

import { ChevronLeftIcon, ChevronRightIcon } from '@/components/ui/icons'
import { expandRecordCollectionParams } from '@/components/ui/lib/collection-params'
import { RecordCloseButton } from '@/components/ui/views/record-close-button'
import { PageChrome } from '@/design-system/adaptive/shell/page-chrome'
import { buttonVariants } from '@/design-system/primitives/button'
import { issueListPath } from '@/features/projects/issues/issue-links'

import { readRecordCollection, recordInListHref } from './record-collection'

export type SteppableResource =
  'projects.issues' | 'projects.projects' | 'projects.goals' | 'projects.runs'

type Neighbours = { previous: string | null; next: string | null }

/**
 * A record's way back to its list and, for the lists that step, the records
 * before and after it there. A record its view no longer matches has neither.
 */
export function RecordStepper({
  resource,
  recordId,
  basePath,
  listLabel,
  noun,
}: {
  /** Left out for a record whose list has no previous and next. */
  resource?: SteppableResource
  recordId: string
  /** The collection the record lives under, such as `/goals`. */
  basePath: string
  /** The list's name, for the phone's back button. */
  listLabel: string
  noun: string
}) {
  const search = useSearchParams()
  const query = search?.toString() ?? ''
  const collection = readRecordCollection(new URLSearchParams(query))
  const scope = collection?.scope ?? {}
  // Issues and runs of one record have a list of their own to go back to, and
  // a run opened from an issue goes back to it.
  const issueRef =
    resource === 'projects.runs' ? search?.get('issueRef') : undefined
  const listPath =
    resource === 'projects.issues'
      ? issueListPath(scope)
      : resource === 'projects.runs' && scope.project
        ? `/projects/${encodeURIComponent(scope.project)}/runs`
        : basePath
  const back = issueRef
    ? `/issues/${encodeURIComponent(issueRef)}/runs`
    : collection?.params.size
      ? `${listPath}?${collection.params}`
      : listPath
  const backLabel = issueRef ? `${issueRef} delivery` : listLabel

  const [loaded, setLoaded] = useState<{ key: string; data: Neighbours }>()
  const key = `${resource}:${recordId}:${query}`
  useEffect(() => {
    const current = readRecordCollection(new URLSearchParams(query))
    if (!resource || !current) return
    let storage: Storage | undefined
    try {
      storage = window.sessionStorage
    } catch {
      // Storage is optional.
    }
    const { params, missingDraft } = expandRecordCollectionParams(
      current.params,
      basePath,
      storage
    )
    // Without the list's filter there is no next record, not a wrong one.
    if (missingDraft) return
    const request = new URLSearchParams(params)
    for (const [name, value] of Object.entries(current.scope))
      request.set(name, value)
    request.set('resource', resource)
    request.set('anchor', recordId)
    const abort = new AbortController()
    fetch(`/api/list-views/neighbours?${request}`, { signal: abort.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: Neighbours } | null) => {
        if (body?.data) setLoaded({ key, data: body.data })
      })
      // Without an answer the page only misses its previous and next.
      .catch(() => {})
    return () => abort.abort()
  }, [resource, recordId, basePath, query, key])

  const neighbours = loaded?.key === key ? loaded.data : null
  const hrefFor = (id: string) =>
    recordInListHref(
      `${basePath}/${encodeURIComponent(id)}`,
      basePath,
      collection!
    )
  const step = buttonVariants({ variant: 'ghost', size: 'icon' })

  return (
    <div
      data-slot="record-stepper"
      className="flex min-h-8 items-center justify-end gap-1 print:hidden"
    >
      <PageChrome back={{ href: back, label: backLabel }} />
      {neighbours?.previous ? (
        <Link
          className={step}
          href={hrefFor(neighbours.previous)}
          aria-label={`Previous ${noun}`}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
      {neighbours?.next ? (
        <Link
          className={step}
          href={hrefFor(neighbours.next)}
          aria-label={`Next ${noun}`}
        >
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
      {/* A phone goes back from its top bar. */}
      <span className="max-md:hidden">
        <RecordCloseButton href={back} recordType={noun} />
      </span>
    </div>
  )
}
