'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { AppError } from '@876/ui/app-error'
import type { ClientAppError } from '@876/core/client'
import type { ActiveDeliveryWorkList, Result } from '@876/projects'
import type { ActiveDeliveryWork } from '@876/projects/contracts'
import { deliveryClient } from '@/lib/client/delivery'

export function ActiveRefresh({
  initialResult,
  limit,
  intervalMs = 20000,
}: {
  initialResult: Result<ActiveDeliveryWorkList>
  limit: number
  intervalMs?: number
}) {
  const [result, setResult] = useState(initialResult)
  const [error, setError] = useState<ClientAppError | null>(initialResult.error)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadedPages, setLoadedPages] = useState(1)

  const [previousInitialResult, setPreviousInitialResult] =
    useState(initialResult)
  if (previousInitialResult !== initialResult) {
    setPreviousInitialResult(initialResult)
    setResult(initialResult)
    setError(initialResult.error)
    setLoadedPages(1)
  }

  useEffect(() => {
    let disposed = false
    let pending = false
    let controller: AbortController | undefined
    async function refresh() {
      if (document.hidden || pending || loadingMore) return
      pending = true
      controller = new AbortController()
      try {
        let cursor: string | undefined
        let lastPage: ActiveDeliveryWorkList | null = null
        let pageCount = 0
        const refreshed: ActiveDeliveryWork[] = []
        const seen = new Set<string>()
        for (let pageIndex = 0; pageIndex < loadedPages; pageIndex += 1) {
          const next = await deliveryClient.active(
            limit,
            controller.signal,
            false,
            cursor
          )
          if (disposed) return
          if (next.error) {
            setError(next.error)
            return
          }
          lastPage = next.data
          pageCount += 1
          for (const item of next.data.data) {
            if (seen.has(item.issue.id)) continue
            seen.add(item.issue.id)
            refreshed.push(item)
          }
          if (!next.data.has_more) break
          cursor = next.data.data.at(-1)?.issue.id
          if (!cursor) break
        }
        if (!lastPage) return
        setResult({
          data: { ...lastPage, data: refreshed },
          error: null,
        })
        setLoadedPages(pageCount)
        setError(null)
      } finally {
        pending = false
      }
    }
    const id = window.setInterval(
      refresh,
      Math.min(Math.max(intervalMs, 10000), 30000)
    )
    document.addEventListener('visibilitychange', refresh)
    return () => {
      disposed = true
      controller?.abort()
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [intervalMs, limit, loadedPages, loadingMore])

  async function loadMore() {
    const current = result.data?.data ?? []
    const cursor = current.at(-1)?.issue.id
    if (!cursor || !result.data?.has_more || loadingMore) return

    setLoadingMore(true)
    try {
      const next = await deliveryClient.active(limit, undefined, false, cursor)
      if (next.error) {
        setError(next.error)
        return
      }
      setResult((previous) => {
        const existing = previous.data?.data ?? []
        const seen = new Set(existing.map((item) => item.issue.id))
        return {
          data: {
            ...next.data,
            data: [
              ...existing,
              ...next.data.data.filter((item) => !seen.has(item.issue.id)),
            ],
          },
          error: null,
        }
      })
      setLoadedPages((previous) => previous + 1)
      setError(null)
    } finally {
      setLoadingMore(false)
    }
  }

  const items = result.data?.data ?? []
  return (
    <div className="space-y-3">
      {error ? (
        <AppError
          title="Active work could not be loaded"
          error={error}
          variant="banner"
        />
      ) : null}
      {items.length === 0 && !error ? (
        <p className="text-muted-foreground text-sm">
          Nothing active right now
        </p>
      ) : null}
      {items.length > 0 ? (
        <ul className="divide-border/60 divide-y">
          {items.map((item) => (
            <li
              key={item.issue.id}
              className="min-w-0 space-y-1 py-3 first:pt-0"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                  {item.project.key}
                </span>
                <span className="text-muted-foreground text-xs">·</span>
                {item.phase ? (
                  <Link
                    href={`/phases/${item.phase.id}`}
                    className="text-xs underline underline-offset-4"
                  >
                    {item.phase.name}
                  </Link>
                ) : (
                  <span className="text-xs">No Phase</span>
                )}
                <span className="text-muted-foreground text-xs">·</span>
                {item.cycle ? (
                  <Link
                    href={`/cycles/${item.cycle.id}`}
                    className="text-xs underline underline-offset-4"
                  >
                    {item.cycle.name}
                  </Link>
                ) : (
                  <span className="text-xs">No cycle assigned</span>
                )}
                <span className="text-muted-foreground text-xs">·</span>
                <Link
                  href={`/issues/${item.issue.identifier}`}
                  className="font-medium underline underline-offset-4"
                >
                  {item.issue.identifier}
                </Link>
                <span className="min-w-0 break-words">{item.issue.title}</span>
                {item.blocked ? (
                  <span className="text-destructive text-xs font-medium">
                    Blocked
                  </span>
                ) : null}
                {item.run ? (
                  <Link
                    href={`/delivery/runs/${item.run.id}`}
                    className="text-muted-foreground text-xs underline underline-offset-4"
                  >
                    Run #{item.run.number} · {item.run.status}
                  </Link>
                ) : null}
              </div>
              {item.run?.title ? (
                <p className="text-muted-foreground min-w-0 text-xs break-words">
                  {item.run.title}
                </p>
              ) : null}
              {item.softwareEntities?.length ? (
                <div
                  className="flex flex-wrap gap-2"
                  aria-label="Software affected"
                >
                  {item.softwareEntities.slice(0, 3).map((entity) => (
                    <Link
                      key={entity.id}
                      href={`/projects/${encodeURIComponent(item.project.id)}/software/${encodeURIComponent(entity.key)}`}
                      className="rounded-md border px-2 py-0.5 text-xs hover:underline"
                    >
                      {entity.name}
                    </Link>
                  ))}
                </div>
              ) : null}
              {item.currentStep || item.taskCounts.total > 0 || item.branch ? (
                <div className="text-muted-foreground flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs">
                  {item.currentStep ? (
                    <span className="min-w-0 break-words">
                      Implementation step
                      {item.stepProgress
                        ? ` ${item.stepProgress.currentIndex}/${item.stepProgress.total}`
                        : ''}
                      : {item.currentStep.title} · {item.currentStep.status}
                    </span>
                  ) : null}
                  {item.taskCounts.total > 0 ? (
                    <span>
                      Tasks: {item.taskCounts.completed}/{item.taskCounts.total}{' '}
                      complete
                      {item.taskCounts.inProgress
                        ? ` · ${item.taskCounts.inProgress} in progress`
                        : ''}
                      {item.taskCounts.blocked
                        ? ` · ${item.taskCounts.blocked} blocked`
                        : ''}
                    </span>
                  ) : null}
                  {item.branch ? (
                    <span className="min-w-0 break-all">
                      Branch: {item.branch}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {item.verification.passed +
                item.verification.failed +
                item.verification.pending +
                item.verification.skipped >
              0 ? (
                <p className="text-muted-foreground text-xs">
                  Verification: {item.verification.passed} passed ·{' '}
                  {item.verification.failed} failed ·{' '}
                  {item.verification.pending} pending ·{' '}
                  {item.verification.skipped} skipped
                </p>
              ) : null}
              {item.activeExecutions?.length ? (
                <ul
                  aria-label={`Agents on ${item.issue.identifier}`}
                  className="ml-2 space-y-1 border-l pl-3"
                >
                  {item.activeExecutions.map((execution) => (
                    <li
                      key={execution.id}
                      className="text-muted-foreground min-w-0 text-xs"
                    >
                      <Link
                        href={`/delivery/executions/${execution.id}`}
                        className="font-medium underline underline-offset-4"
                      >
                        {execution.harnessKey ?? 'Agent'}
                      </Link>
                      <span>
                        {' · '}
                        {execution.rawModelIdentifier ??
                          execution.modelKey ??
                          'model not reported'}
                        {' · '}
                        {execution.role}
                        {' · '}
                        {execution.status === 'queued'
                          ? 'Queued'
                          : execution.presence?.state === 'live'
                            ? 'Live'
                            : `${execution.status === 'running' ? 'Running' : execution.status} · ${execution.presence?.state ?? 'presence unavailable'} presence`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {result.data?.has_more ? (
        <button
          type="button"
          className="min-h-11 text-sm font-medium underline underline-offset-4 disabled:opacity-60"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Loading more active work…' : 'Load more active work'}
        </button>
      ) : null}
    </div>
  )
}
