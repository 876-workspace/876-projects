'use client'

import { useEffect, useId, useState } from 'react'
import Link from 'next/link'
import type {
  AgentExecution,
  WikiPage,
  WikiPageSummary,
} from '@876/projects/contracts'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { Button } from '@876/ui/button'
import { Markdown } from '@876/ui/markdown'
import { DeliveryAuthor } from './delivery-author'
import { wikiClient } from '@/lib/client/collaboration'

function ArtifactReader({
  page,
  executions,
}: {
  page: WikiPageSummary
  executions: readonly AgentExecution[]
}) {
  const [detail, setDetail] = useState<WikiPage | null>(null)
  const [error, setError] = useState<AppErrorValue | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  )
  useEffect(() => {
    const controller = new AbortController()
    wikiClient
      .retrieve(page.projectId, page.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setDetail(result.data)
          setError(result.error)
        }
      })

    return () => controller.abort()
  }, [page.id, page.projectId])
  async function copy() {
    if (!detail) return
    try {
      await navigator.clipboard.writeText(detail.body)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }
  return (
    <article className="min-w-0 rounded-md border p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{page.title}</h3>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={!detail} onClick={copy}>
            {copyState === 'copied'
              ? 'Copied'
              : copyState === 'failed'
                ? 'Copy failed'
                : 'Copy'}
          </Button>
          <Link
            href={`/projects/${page.projectId}/wiki/${page.slug}`}
            className="text-primary text-xs hover:underline"
          >
            Open full page / history
          </Link>
        </div>
      </div>
      <p className="text-muted-foreground mb-4 text-xs">
        {page.kind ?? 'document'} · Updated{' '}
        {new Date(page.updatedAt * 1000).toLocaleString()} ·{' '}
        {detail ? `${detail.revisionCount} revisions` : 'Loading revision'}
      </p>
      {detail ? (
        <div className="text-muted-foreground mb-4 text-xs">
          Written by{' '}
          <DeliveryAuthor
            execution={
              executions.find((item) => item.id === detail.authorExecutionId) ??
              null
            }
            executionId={detail.authorExecutionId}
            userId={detail.authorUserId}
          />
        </div>
      ) : null}
      {error ? (
        <AppError title="Document unavailable" error={error} variant="banner" />
      ) : null}
      {detail ? (
        <Markdown content={detail.body} minimumHeadingLevel={4} />
      ) : !error ? (
        <p role="status" className="text-muted-foreground text-sm">
          Loading document…
        </p>
      ) : null}
    </article>
  )
}
export function DeliveryArtifactStrip({
  pages,
  hasMore = false,
  runId,
  executions = [],
}: {
  pages: readonly WikiPageSummary[]
  hasMore?: boolean
  runId: string
  executions?: readonly AgentExecution[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const readerId = useId()
  const page = pages.find((item) => item.id === selected)
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Artifacts</h3>
      {!pages.some((item) => item.kind === 'implementation-plan') ? (
        <p className="text-muted-foreground text-sm">
          No implementation plan recorded.
        </p>
      ) : null}
      {pages.length ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {pages.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-expanded={selected === item.id}
              aria-controls={readerId}
              onClick={() => setSelected(selected === item.id ? null : item.id)}
              className={`focus-visible:outline-primary w-48 shrink-0 rounded-md border p-3 text-left focus-visible:outline focus-visible:outline-2 ${selected === item.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'}`}
            >
              <span className="text-muted-foreground block text-xs tracking-wide uppercase">
                {item.kind ?? 'document'}
              </span>
              <span className="mt-1 block text-sm font-medium">
                {item.title}
              </span>
              <span className="text-muted-foreground mt-2 block text-xs">
                Updated {new Date(item.updatedAt * 1000).toLocaleDateString()}
              </span>
            </button>
          ))}
        </div>
      ) : null}
      <div id={readerId}>
        {page ? (
          <>
            <div className="mb-2 flex justify-end">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelected(null)}
              >
                Collapse document
              </Button>
            </div>
            <ArtifactReader key={page.id} page={page} executions={executions} />
          </>
        ) : null}
      </div>
      {hasMore ? (
        <Link
          href={`/delivery/runs/${runId}?section=plan`}
          className="text-primary text-xs hover:underline"
        >
          More artifacts in run audit view
        </Link>
      ) : null}
    </div>
  )
}
