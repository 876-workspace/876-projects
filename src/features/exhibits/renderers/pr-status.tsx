'use client'

import { prStatusSchema } from '@876/projects/exhibits'
import type { CodePullRequest } from '@876/projects/code'
import { useEffect, useState } from 'react'
import { Badge } from '@/design-system/primitives/badge'
import { codeClient } from '@/lib/client/code'
import { useExhibitPlan } from '../plan-context.js'
import { Spinner } from '@/components/ui/components/spinner'

type PrState =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'resolved'; pr: CodePullRequest }

function prStateTone(
  state: string
): 'positive' | 'negative' | 'info' | 'neutral' {
  if (state === 'merged') return 'positive'
  if (state === 'closed') return 'negative'
  if (state === 'open') return 'info'
  return 'neutral'
}

function checkStateTone(
  checksState: string
): 'positive' | 'negative' | 'warning' | 'neutral' {
  if (checksState === 'PASSING') return 'positive'
  if (checksState === 'FAILING') return 'negative'
  if (checksState === 'PENDING') return 'warning'
  return 'neutral'
}

export default function PrStatusExhibit({ data }: { data: unknown }) {
  const { id: prId, label } = prStatusSchema.parse(data)
  const plan = useExhibitPlan()
  const projectId = plan?.projectId ?? 'current'
  const [record, setRecord] = useState<PrState>({ state: 'loading' })

  useEffect(() => {
    let cancelled = false

    codeClient
      .projectPullRequest(projectId, prId)
      .then((res) => {
        if (cancelled) return
        if (res.data) {
          setRecord({ state: 'resolved', pr: res.data })
        } else {
          setRecord({ state: 'unavailable' })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecord({ state: 'unavailable' })
        }
      })

    return () => {
      cancelled = true
    }
  }, [projectId, prId])

  const fallbackUrl = `/code/pull-requests/${encodeURIComponent(prId)}`

  if (record.state === 'loading') {
    return (
      <div
        className="ex-pr-status border-line rounded-lg border p-4"
        data-testid="pr-status-loading"
      >
        <div className="flex items-center gap-2">
          <span className="bg-fg-muted/40 size-2 animate-pulse rounded-full" />
          <span className="text-fg-muted text-small">{label}</span>
          <span className="text-caption text-fg-muted ml-auto">
            <Spinner />
          </span>
        </div>
      </div>
    )
  }

  if (record.state === 'unavailable') {
    return (
      <div
        className="ex-pr-status border-line rounded-lg border p-4"
        data-testid="pr-status-unavailable"
        data-state="unavailable"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={fallbackUrl}
            className="text-fg text-small focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
          >
            {label}
          </a>
          <span className="text-caption text-bad font-medium">Unavailable</span>
        </div>
      </div>
    )
  }

  const { pr } = record
  const prUrl = pr.url || fallbackUrl
  const checks = pr.checks ?? {
    state: pr.checksState,
    total: 0,
    pending: 0,
    failed: 0,
  }

  return (
    <div
      className="ex-pr-status border-line flex flex-col gap-3 rounded-lg border p-4"
      data-testid="pr-status-resolved"
      data-state="resolved"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            data-tone={prStateTone(pr.state)}
            role="img"
            aria-label={pr.state}
            title={pr.state}
            className="size-1.5 shrink-0 rounded-full bg-(--tone)"
          />
          <a
            href={prUrl}
            className="text-fg text-body focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
          >
            #{pr.number} · {pr.title ?? label}
          </a>
          {pr.draft ? (
            <span className="text-fg-muted text-caption rounded border px-1 py-0.5">
              Draft
            </span>
          ) : null}
        </div>
        <Badge tone={prStateTone(pr.state)}>
          <span className="capitalize">{pr.state}</span>
        </Badge>
      </div>

      <div className="border-line text-caption grid grid-cols-1 gap-2 border-t pt-2 sm:grid-cols-2">
        <div>
          <span className="text-fg-muted text-caption block">Review State</span>
          <span className="text-fg font-medium">{pr.reviewState}</span>
        </div>
        <div>
          <span className="text-fg-muted text-caption block">Check Rollup</span>
          <Badge variant="dot" tone={checkStateTone(checks.state)}>
            <span>
              {checks.state}
              {checks.total > 0
                ? ` (${checks.failed} failed, ${checks.pending} pending, ${checks.total} total)`
                : ''}
            </span>
          </Badge>
        </div>
      </div>

      {pr.reviewers && pr.reviewers.length > 0 ? (
        <div className="border-line border-t pt-2">
          <span className="text-fg-muted text-caption mb-1 block">
            Reviewers
          </span>
          <div className="flex flex-wrap gap-1.5">
            {pr.reviewers.map((reviewer) => (
              <span
                key={reviewer.login}
                className="text-caption border-line bg-canvas-subtle inline-flex items-center gap-1 rounded border px-2 py-0.5"
              >
                <span>{reviewer.login}</span>
                <span className="text-fg-muted">({reviewer.state})</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
