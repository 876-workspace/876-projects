'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import type { Execution, Plan, PlanPageSummary } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import {
  documentKindLabel,
  formatDocumentCount,
  normalizeDocumentNewlines,
} from '@876/projects/document-quality'
import { DeliveryAuthor } from './delivery-author.js'
import { plansClient } from '@/lib/client/plans'
import { formatDateTime } from '@/features/projects/format-date'
import { Card, CardContent } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import { Spinner } from '@/components/ui/components/spinner'

function ArtifactReader({
  page,
  executions,
  userLabels,
}: {
  page: PlanPageSummary
  executions: readonly Execution[]
  userLabels: Readonly<Record<string, string>>
}) {
  const [detail, setDetail] = useState<Plan | null>(null)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  )
  useEffect(() => {
    const controller = new AbortController()
    plansClient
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
      await navigator.clipboard.writeText(detail.page.body)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }
  return (
    <Card>
      <CardContent>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-fg font-medium">{page.title}</h3>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!detail}
              onClick={copy}
            >
              {copyState === 'copied'
                ? 'Copied'
                : copyState === 'failed'
                  ? 'Copy failed'
                  : 'Copy'}
            </Button>
            {page.planStanding ? (
              <Link
                href={`/projects/${encodeURIComponent(page.projectId)}/plans/${encodeURIComponent(page.id)}`}
                className="focus-visible:outline-info text-info text-caption rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Open plan
              </Link>
            ) : null}
          </div>
        </div>
        <p className="text-fg-muted text-caption mb-4">
          {documentKindLabel(page.kind)} · Updated{' '}
          {formatDateTime(page.updatedAt)} ·{' '}
          {detail ? (
            formatDocumentCount(detail.currentRevision, 'revision')
          ) : (
            <>
              <Spinner decorative className="mr-1.5 inline size-3" />
              Loading revision
            </>
          )}
        </p>
        {detail ? (
          <div className="text-fg-muted text-caption mb-4">
            <DeliveryAuthor
              execution={
                executions.find(
                  (item) => item.id === detail.page.authorExecutionId
                ) ?? null
              }
              executionId={detail.page.authorExecutionId}
              userId={detail.page.authorUserId}
              userLabels={userLabels}
            />
          </div>
        ) : null}
        {error ? (
          <Callout tone="negative" role="alert" label="Document unavailable">
            {error.message}
          </Callout>
        ) : null}
        {detail ? (
          <Markdown content={normalizeDocumentNewlines(detail.page.body)} />
        ) : !error ? (
          <p className="text-fg-muted text-small">
            <Spinner aria-label="Loading document" />
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
export function DeliveryArtifactStrip({
  pages,
  hasMore = false,
  projectId,
  issueId,
  runId,
  executions = [],
  userLabels = {},
}: {
  pages: readonly PlanPageSummary[]
  hasMore?: boolean
  projectId: string
  issueId?: string
  runId?: string
  executions?: readonly Execution[]
  userLabels?: Readonly<Record<string, string>>
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [documents, setDocuments] = useState([...pages])
  const [more, setMore] = useState(hasMore)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const readerId = useId()
  const paginationRequest = useRef<AbortController | null>(null)
  useEffect(() => () => paginationRequest.current?.abort(), [])
  const page = documents.find((item) => item.id === selected)
  const groups = [
    {
      title: 'Current plan',
      pages: documents.filter((item) => item.planStanding === 'current'),
    },
    {
      title: 'Supporting documents',
      pages: documents.filter(
        (item) => !item.planStanding && item.linkRole !== 'generated_reference'
      ),
    },
    {
      title: 'Previous plans',
      pages: documents.filter((item) => item.planStanding === 'previous'),
    },
    {
      title: 'Generated references',
      pages: documents.filter(
        (item) => !item.planStanding && item.linkRole === 'generated_reference'
      ),
    },
  ]
  async function loadMore() {
    const controller = new AbortController()
    paginationRequest.current = controller
    setLoading(true)
    const result = await plansClient.summaries(
      projectId,
      {
        issueId,
        runId: runId,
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
    <div className="flex flex-col gap-3">
      {!documents.length ? (
        <p className="text-fg-muted text-small">
          No linked documents yet. Specifications, architecture notes and other
          documents linked to this work appear here.
        </p>
      ) : null}
      {groups
        .filter((group) => group.pages.length)
        .map((group) => {
          const cards = (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {group.pages.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  aria-expanded={selected === item.id}
                  aria-controls={readerId}
                  onClick={() =>
                    setSelected(selected === item.id ? null : item.id)
                  }
                  className={`focus-visible:outline-info border-line w-48 shrink-0 rounded-[10px] border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${selected === item.id ? 'border-fg bg-filled' : 'bg-raised hover:bg-filled'}`}
                >
                  <span className="text-fg-muted text-caption block tracking-wide uppercase">
                    {documentKindLabel(item.kind)}
                  </span>
                  <span className="text-fg text-small mt-1 block font-medium">
                    {item.title}
                  </span>
                  <span className="text-fg-muted text-caption mt-2 block">
                    Updated {formatDateTime(item.updatedAt)}
                  </span>
                </button>
              ))}
            </div>
          )
          return group.title === 'Previous plans' ? (
            <details key={group.title}>
              <summary className="text-fg text-small mb-2 cursor-pointer font-medium">
                Previous plans ({group.pages.length})
              </summary>
              {cards}
            </details>
          ) : (
            <section key={group.title}>
              <h3 className="text-fg text-small mb-2 font-medium">
                {group.title}
              </h3>
              {cards}
            </section>
          )
        })}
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
            <ArtifactReader
              key={page.id}
              page={page}
              executions={executions}
              userLabels={userLabels}
            />
          </>
        ) : null}
      </div>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Documents could not be loaded"
        >
          {error.message}
        </Callout>
      ) : null}
      {more ? (
        <Button variant="ghost" size="sm" loading={loading} onClick={loadMore}>
          Load more documents
        </Button>
      ) : null}
    </div>
  )
}
