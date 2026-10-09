'use client'

import { useEffect, useId, useRef, useState } from 'react'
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
            href={`/projects/${encodeURIComponent(page.projectId)}/wiki/${encodeURIComponent(page.slug)}`}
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
        <Markdown content={detail.body} />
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
  projectId,
  issueId,
  runId,
  executions = [],
}: {
  pages: readonly WikiPageSummary[]
  hasMore?: boolean
  projectId: string
  issueId?: string
  runId?: string
  executions?: readonly AgentExecution[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [documents, setDocuments] = useState([...pages])
  const [more, setMore] = useState(hasMore)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)
  const readerId = useId()
  const paginationRequest = useRef<AbortController | null>(null)
  useEffect(() => () => paginationRequest.current?.abort(), [])
  const page = documents.find((item) => item.id === selected)
  async function loadMore() {
    const controller = new AbortController()
    paginationRequest.current = controller
    setLoading(true)
    const result = await wikiClient.summaries(
      projectId,
      {
        issueId,
        implementationRunId: runId,
        startingAfter: documents.at(-1)?.id,
        limit: 25,
      },
      controller.signal
    )
    if (controller.signal.aborted) return
    setLoading(false)
    setError(result.error)
    if (result.data) {
      const next = result.data
      setDocuments((current) => {
        const merged = new Map(current.map((item) => [item.id, item]))
        for (const item of next.data) merged.set(item.id, item)
        return [...merged.values()]
      })
      setMore(next.has_more)
    }
  }
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Linked documents</h3>
      {!documents.length ? (
        <p className="text-muted-foreground text-sm">
          No linked documents yet. Specifications, architecture notes and other
          Wiki documents linked to this work appear here.
        </p>
      ) : null}
      {documents.length ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {documents.map((item) => (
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
      {error ? (
        <AppError
          title="Documents could not be loaded"
          error={error}
          variant="banner"
        />
      ) : null}
      {more ? (
        <Button variant="ghost" size="sm" disabled={loading} onClick={loadMore}>
          {loading ? 'Loading documents…' : 'Load more documents'}
        </Button>
      ) : null}
    </div>
  )
}
