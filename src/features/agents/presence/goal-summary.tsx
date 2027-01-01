'use client'

import { useEffect, useState } from 'react'

/**
 * What the Goal is for, in its own words. Read once, when the card's details
 * first open; a Goal without a summary, or one that fails to load, shows
 * nothing.
 */
export function GoalSummary({
  goalId,
  summary: given,
}: {
  goalId: string | null
  /** Shown as it is, without a read. */
  summary?: string | null
}) {
  const [loaded, setLoaded] = useState<string | null>(null)
  useEffect(() => {
    if (given || !goalId) return
    const controller = new AbortController()
    fetch(`/api/goals/${encodeURIComponent(goalId)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (!controller.signal.aborted) setLoaded(body?.data?.summary ?? null)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [goalId, given])
  const summary = (given ?? loaded)?.trim()
  if (!summary) return null
  return (
    <p
      data-testid="goal-summary"
      className="text-fg-muted text-[13px] leading-5 [overflow-wrap:anywhere]"
    >
      <span className="text-fg">Goal: </span>
      {summary}
    </p>
  )
}
