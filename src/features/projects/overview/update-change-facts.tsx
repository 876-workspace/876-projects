'use client'

import type { UpdateChangeFacts } from '@876/projects/contracts'
import Link from 'next/link'
import { useId, useState } from 'react'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})
function dateLabel(raw: string | null) {
  if (raw === null) return 'not set'
  const value = Number(raw) * 1_000
  return Number.isFinite(value) && Math.abs(value) <= 8.64e15
    ? dateFormat.format(value)
    : 'unknown'
}

function title(fact: UpdateChangeFacts['facts'][number]) {
  switch (fact.kind) {
    case 'target-date':
      return `Target date: ${dateLabel(fact.before)} → ${dateLabel(fact.after)}`
    case 'lead':
      return 'Lead changed'
    case 'owner':
      return 'Owner changed'
    case 'milestone':
      return fact.before && fact.after
        ? `Goal or milestone status: ${fact.before} → ${fact.after}`
        : 'Goal or milestone status changed'
    case 'project-added':
      return 'A workspace-visible Project was added to scope'
    case 'project-removed':
      return 'A workspace-visible Project was removed from scope'
    case 'issue-scope':
      return `Issues in scope: ${fact.before} → ${fact.after}`
  }
}

export function UpdateChangeFactsPanel({
  facts,
}: {
  facts?: UpdateChangeFacts
}) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1">
      <h3 id={heading} className="text-fg text-small font-medium">
        Recorded changes
      </h3>
      {!facts ? (
        <p className="text-fg-muted text-caption">
          This update predates recorded change summaries.
        </p>
      ) : facts.baseline ? (
        <p className="text-fg-muted text-caption">
          First published update. This sets the baseline.
        </p>
      ) : facts.facts.length === 0 ? (
        <p className="text-fg-muted text-caption">
          No changes in the available records for this period.
        </p>
      ) : (
        <ul className="text-fg-muted text-small list-disc pl-5">
          {facts.facts.map((fact, index) => (
            <li key={`${fact.kind}-${fact.at}-${index}`}>
              <Link
                href={fact.href}
                className="hover:text-fg underline decoration-dotted"
              >
                {title(fact)}
              </Link>
              {' · '}
              {dateFormat.format(fact.at * 1_000)}
            </li>
          ))}
        </ul>
      )}
      {facts?.incomplete && !facts.baseline ? (
        <p className="text-fg-muted text-caption">
          Some history is unavailable or exceeds this summary’s limit.
        </p>
      ) : null}
    </section>
  )
}

export function UpdateChangePreview({ endpoint }: { endpoint: string }) {
  const [facts, setFacts] = useState<UpdateChangeFacts>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function read() {
    setPending(true)
    setError('')
    const result = await request<UpdateChangeFacts>(endpoint, {
      cache: 'no-store',
    })
    setPending(false)
    if (result.data) setFacts(result.data)
    else
      setError(result.error?.message ?? 'Could not preview recorded changes.')
  }
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={pending}
        className="self-start"
        onClick={() => void read()}
      >
        {pending
          ? 'Loading recorded changes…'
          : facts
            ? 'Refresh change preview'
            : 'Preview recorded changes'}
      </Button>
      {facts ? <UpdateChangeFactsPanel facts={facts} /> : null}
      {error ? (
        <p role="alert" className="text-bad text-caption">
          {error}
        </p>
      ) : null}
    </div>
  )
}
