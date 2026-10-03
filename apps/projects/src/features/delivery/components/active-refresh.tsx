'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { AppError } from '@876/ui/app-error'
import type { ClientAppError } from '@876/core/client'
import type { ActiveDeliveryWorkList, Result } from '@876/projects'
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

  const [previousInitialResult, setPreviousInitialResult] =
    useState(initialResult)
  if (previousInitialResult !== initialResult) {
    setPreviousInitialResult(initialResult)
    setResult(initialResult)
    setError(initialResult.error)
  }

  useEffect(() => {
    let disposed = false
    let pending = false
    let controller: AbortController | undefined
    async function refresh() {
      if (document.hidden || pending) return
      pending = true
      controller = new AbortController()
      try {
        const next = await deliveryClient.active(limit, controller.signal)
        if (disposed) return
        if (next.error) setError(next.error)
        else {
          setResult({ data: next.data, error: null })
          setError(null)
        }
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
  }, [intervalMs, limit])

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
        <ul className="space-y-1.5">
          {items.map((item) => (
            <li
              key={item.issue.id}
              className="flex flex-wrap items-center gap-x-2 text-sm"
            >
              <Link
                href={`/issues/${item.issue.identifier}`}
                className="font-medium underline underline-offset-4"
              >
                {item.issue.identifier}
              </Link>
              <span className="text-muted-foreground truncate">
                {item.issue.title}
              </span>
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
                  Run #{item.run.number}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
