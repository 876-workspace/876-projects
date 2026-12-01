'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DecisionInboxItem } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { StatusChip } from '@/design-system/data/status-dot'
import { deliveryClient } from '@/lib/client/delivery'
import { decisionRecordHref } from '@/features/decisions/decision-link'
import { decisionStatusLabel } from '@/features/decisions/decision-status'
import { GlossaryContextProvider } from '@/features/glossary/glossary-context'
import type { GlossaryTermEntry } from '@/features/glossary/glossary-matcher'
import { formatDate } from '@/features/projects/format-date'
import { SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'
import { Textarea } from '@/design-system/forms/textarea'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

export type DecisionInboxViewProps = {
  projectId: string
  proposed: readonly DecisionInboxItem[]
  accepted: readonly DecisionInboxItem[]
  replaced: readonly DecisionInboxItem[]
  glossaryTerms?: readonly GlossaryTermEntry[]
}

export function decisionScopeHref(
  projectId: string,
  scope: DecisionInboxItem['scope']
): string | null {
  const project = `/projects/${encodeURIComponent(projectId)}`
  if (scope.planId)
    return `${project}/plans/${encodeURIComponent(scope.planId)}`
  if (scope.runId) return `/runs/${encodeURIComponent(scope.runId)}`
  return null
}

export function DecisionInboxView({
  projectId,
  proposed,
  accepted,
  replaced,
  glossaryTerms = [],
}: DecisionInboxViewProps) {
  return (
    <GlossaryContextProvider
      value={{
        projectId,
        glossaryHref: `/projects/${encodeURIComponent(projectId)}/glossary`,
        terms: glossaryTerms,
      }}
    >
      <div className="flex flex-col gap-8">
        <DecisionSection
          id="decisions-needs-review"
          title="Needs review"
          empty="No decisions are waiting for review."
          items={proposed}
          projectId={projectId}
          review
        />
        <DecisionSection
          id="decisions-accepted"
          title="Accepted"
          empty="No accepted decisions yet."
          items={accepted}
          projectId={projectId}
        />
        <DecisionSection
          id="decisions-replaced"
          title="Replaced"
          empty="No decisions have been replaced."
          items={replaced}
          projectId={projectId}
        />
      </div>
    </GlossaryContextProvider>
  )
}

function DecisionSection({
  id,
  title,
  empty,
  items,
  projectId,
  review = false,
}: {
  id: string
  title: string
  empty: string
  items: readonly DecisionInboxItem[]
  projectId: string
  review?: boolean
}) {
  return (
    <section aria-label={title} id={id} className="flex flex-col gap-3">
      <SectionHeader
        title={title}
        detail={`${items.length} ${items.length === 1 ? 'decision' : 'decisions'}`}
      />
      {items.length === 0 ? (
        <Card className="text-fg-muted p-4 text-center text-xs">{empty}</Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <DecisionRow item={item} projectId={projectId} review={review} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function DecisionRow({
  item,
  projectId,
  review,
}: {
  item: DecisionInboxItem
  projectId: string
  review: boolean
}) {
  const router = useRouter()
  const [expanded, setExpanded] = useState(false)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<'accepted' | 'rejected' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const href = decisionScopeHref(projectId, item.scope)
  const bodyId = `decision-body-${item.id}`

  async function decide(status: 'accepted' | 'rejected') {
    setPending(status)
    setError(null)
    const result = await deliveryClient.reviewDecision(item.id, {
      status,
      ...(note.trim() ? { note: note.trim() } : {}),
    })
    setPending(null)
    if (result.error) setError(result.error.message)
    else router.refresh()
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h4 className="text-fg text-sm font-semibold">
            {item.displayId ? `${item.displayId} ` : ''}
            <Link
              href={decisionRecordHref(projectId, item.id)}
              className="underline underline-offset-4"
            >
              {item.title}
            </Link>
          </h4>
          <StatusChip
            tone={item.status === 'accepted' ? 'positive' : 'neutral'}
          >
            {decisionStatusLabel(item.status)}
          </StatusChip>
        </div>
        <p className="text-fg-muted text-xs">
          {href ? (
            <Link
              href={href}
              className="focus-visible:outline-info inline-flex min-h-[44px] items-center underline underline-offset-4 focus-visible:outline-2"
            >
              {item.scope.label}
            </Link>
          ) : (
            item.scope.label
          )}
          {' · '}
          {item.author.kind === 'execution'
            ? `${item.author.label}${item.author.harnessKey ? ` (${item.author.harnessKey})` : ''}`
            : item.author.label}
          {' · '}
          {formatDate(item.createdAt)}
        </p>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((value) => !value)}
          className="text-info focus-visible:outline-info inline-flex min-h-[44px] w-fit items-center text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-2"
        >
          {expanded ? 'Hide decision text' : 'Show decision text'}
        </button>
        <div id={bodyId} hidden={!expanded} className="flex flex-col gap-2">
          <Markdown content={item.bodyMarkdown} className="text-sm" />
        </div>
        {item.provenance === 'git' ? (
          <p className="text-fg-muted text-xs">
            Read-only in Projects · Owned by Git file{' '}
            <code className="font-mono">
              {item.sourceRef ?? '.agents/adr/'}
            </code>
            . Edit in the repository instead.
          </p>
        ) : review ? (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={`decision-note-${item.id}`}
              className="text-caption text-fg-muted font-medium"
            >
              Note (optional)
            </label>
            <Textarea
              id={`decision-note-${item.id}`}
              value={note}
              maxLength={500}
              rows={2}
              disabled={pending !== null}
              onChange={(event) => setNote(event.target.value)}
            />
            {error ? (
              <Callout
                tone="negative"
                role="alert"
                label="The decision was not updated"
              >
                {error}
              </Callout>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                className="min-h-[44px]"
                disabled={pending !== null}
                onClick={() => void decide('accepted')}
              >
                Accept
              </Button>
              <Button
                variant="outline"
                className="min-h-[44px]"
                disabled={pending !== null}
                onClick={() => void decide('rejected')}
              >
                Reject
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
