'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { ClientAppError } from '@876/core/client'
import type { ActiveDeliveryWorkList, Result } from '@876/projects'
import type { ActiveDeliveryWork } from '@876/projects/contracts'
import { deliveryClient } from '@/lib/client/delivery'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
  const linkClass =
    'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'
  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <ProjectsNotice
          title="Active work could not be loaded"
          description={error.message}
        />
      ) : null}
      {items.length === 0 && !error ? (
        <p className="text-fg-muted text-[12.5px]">Nothing active right now</p>
      ) : null}
      {items.length > 0 ? (
        <ul className="divide-line divide-y">
          {items.map((item) => (
            <li
              key={item.issue.id}
              className="min-w-0 space-y-1 py-3 first:pt-0"
            >
              <div className="text-fg flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
                <span className="text-info text-[11.5px] font-semibold">
                  {item.project.key}
                </span>
                <span
                  aria-hidden="true"
                  className="text-fg-subtle text-[11.5px]"
                >
                  ·
                </span>
                {item.milestone ? (
                  <Link
                    href={`/milestones/${item.milestone.id}`}
                    className={`${linkClass} text-[11.5px]`}
                  >
                    {item.milestone.name}
                  </Link>
                ) : (
                  <span className="text-fg-muted text-[11.5px]">
                    No Milestone
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="text-fg-subtle text-[11.5px]"
                >
                  ·
                </span>
                {item.cycle ? (
                  <Link
                    href={`/cycles/${item.cycle.id}`}
                    className={`${linkClass} text-[11.5px]`}
                  >
                    {item.cycle.name}
                  </Link>
                ) : (
                  <span className="text-fg-muted text-[11.5px]">
                    No cycle assigned
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className="text-fg-subtle text-[11.5px]"
                >
                  ·
                </span>
                <Link
                  href={`/issues/${item.issue.identifier}`}
                  className={`${linkClass} font-medium`}
                >
                  {item.issue.identifier}
                </Link>
                <span className="min-w-0 break-words">{item.issue.title}</span>
                {item.lifecycleView ? (
                  <span className="text-fg-muted text-[11.5px]">
                    {item.lifecycleView.label}
                  </span>
                ) : null}
                {item.blocked ? (
                  <span className="text-bad text-[11.5px] font-medium">
                    Blocked
                  </span>
                ) : null}
                {item.run ? (
                  <Link
                    href={`/delivery/runs/${item.run.id}`}
                    className={`${linkClass} text-fg-muted text-[11.5px]`}
                  >
                    Run #{item.run.number} · {item.run.status}
                  </Link>
                ) : null}
              </div>
              {item.run?.title ? (
                <p className="text-fg-muted min-w-0 text-[11.5px] break-words">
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
                      href={`/projects/${encodeURIComponent(item.project.id)}/docs/maintain/entities/${encodeURIComponent(entity.key)}`}
                      className={`${linkClass} border-line rounded-md border px-2 py-0.5 text-[11.5px] no-underline hover:underline`}
                    >
                      {entity.name}
                    </Link>
                  ))}
                </div>
              ) : null}
              {item.currentStep || item.taskCounts.total > 0 || item.branch ? (
                <div className="text-fg-muted flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
                  {item.currentStep ? (
                    <span className="min-w-0 break-words">
                      Step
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
                <p className="text-fg-muted text-[11.5px]">
                  Verification: {item.verification.passed} passed ·{' '}
                  {item.verification.failed} failed ·{' '}
                  {item.verification.pending} pending ·{' '}
                  {item.verification.skipped} skipped
                </p>
              ) : null}
              {item.activeExecutions?.length ? (
                <ul
                  aria-label={`Agents on ${item.issue.identifier}`}
                  className="border-line ml-2 space-y-1 border-l pl-3"
                >
                  {item.activeExecutions.map((execution) => (
                    <li
                      key={execution.id}
                      className="text-fg-muted min-w-0 text-[11.5px]"
                    >
                      <Link
                        href={`/delivery/executions/${execution.id}`}
                        className={`${linkClass} font-medium`}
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
                            : `No signal · recorded Execution status: ${execution.status}`}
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
        <ProjectsButton
          type="button"
          variant="secondary"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Loading more active work…' : 'Load more active work'}
        </ProjectsButton>
      ) : null}
    </div>
  )
}
