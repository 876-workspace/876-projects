import { recordDisplayName } from '@/lib/records/display-name'
import Link from 'next/link'
import type { ReactNode } from 'react'
import type { WorkContext } from '@876/projects/contracts'
import {
  AlertCircle,
  CheckCircle,
  Eye,
  Flag,
  Users,
} from '@/components/ui/icons'
import { StatusIcon } from '@/features/agents/presence/row-status-ui'
import { sessionBadge } from './session-badge'
import {
  PhaseTimeline,
  type TimelineItem,
  type TimelineState,
} from '@/design-system/data/phase-timeline'
import { DecisionChip } from '@/features/decisions/decision-chip'
import { DecisionContextProvider } from '@/features/decisions/decision-context'
import { decisionRecordHref } from '@/features/decisions/decision-link'
import { decisionStatusLabel } from '@/features/decisions/decision-status'

type Phase = WorkContext['phases'][number]
type Note = NonNullable<Phase['latestNote']>

const NOTE_KINDS: Record<string, { label: string; icon: ReactNode }> = {
  continuation: {
    label: 'Continuation',
    icon: <CheckCircle aria-hidden className="text-good size-4 shrink-0" />,
  },
  checkpoint: {
    label: 'Checkpoint',
    icon: <CheckCircle aria-hidden className="text-good size-4 shrink-0" />,
  },
  blocker: {
    label: 'Blocker',
    icon: <AlertCircle aria-hidden className="text-bad size-4 shrink-0" />,
  },
  review: {
    label: 'Review',
    icon: <Eye aria-hidden className="text-fg-muted size-4 shrink-0" />,
  },
  clarification: {
    label: 'Clarification',
    icon: <Eye aria-hidden className="text-fg-muted size-4 shrink-0" />,
  },
  'scope-change': {
    label: 'Scope change',
    icon: <Flag aria-hidden className="text-warn size-4 shrink-0" />,
  },
  progress: {
    label: 'Progress',
    icon: (
      <span
        aria-hidden
        className="border-fg-muted size-3 shrink-0 rounded-full border"
      />
    ),
  },
}

const linkClass =
  'text-fg inline-flex min-h-11 items-center underline-offset-2 hover:underline'

export function noteKind(kind: string) {
  return (
    NOTE_KINDS[kind] ?? { label: kind, ...{ icon: NOTE_KINDS.progress.icon } }
  )
}

function NoteBlock({ note }: { note: Note }) {
  const kind = noteKind(note.kind)
  return (
    <div
      data-note-kind={note.kind}
      className={
        note.kind === 'blocker'
          ? 'border-bad rounded-control border-2 p-3'
          : note.kind === 'checkpoint'
            ? 'border-good rounded-control border border-dashed p-3'
            : 'border-line rounded-control border p-3'
      }
    >
      <p className="text-caption text-fg flex items-center gap-1.5 font-medium">
        {kind.icon}
        <span>{kind.label}</span>
      </p>
      <p className="text-small text-fg-muted mt-1 break-words whitespace-pre-wrap">
        {note.bodyMarkdown}
      </p>
    </div>
  )
}

/** Timeline state for a phase; a blocker note on an active phase blocks it. */
export function phaseState(phase: Phase): TimelineState {
  const status = phase.status.toLowerCase()
  if (/done|complet/.test(status)) return 'completed'
  if (/cancel/.test(status)) return 'stopped'
  if (/active|progress|running/.test(status))
    return phase.latestNote?.kind === 'blocker' ? 'blocked' : 'current'
  return 'upcoming'
}

function phaseItem(phase: Phase, projectId: string): TimelineItem {
  const state = phaseState(phase)
  const note = phase.latestNote
  return {
    id: phase.id,
    state,
    dataAttributes: { 'data-phase-number': phase.number },
    title: (
      <h3 className="min-w-0 break-words">
        <span className={state === 'current' ? undefined : 'text-fg-muted'}>
          Phase {phase.number}
        </span>
        {' · '}
        {phase.title}
      </h3>
    ),
    reason:
      state === 'blocked' && note
        ? note.bodyMarkdown
        : state === 'stopped'
          ? 'Canceled'
          : undefined,
    trailing: phase.status,
    children: (
      <div className="flex flex-col gap-3">
        {phase.needsSuccessor ? (
          <p
            role="note"
            className="text-small text-fg flex items-center gap-1.5 font-medium"
          >
            <Flag aria-hidden className="text-warn size-4 shrink-0" />
            Needs successor
          </p>
        ) : null}

        {phase.overlaps.length > 0 ? (
          <ul aria-label="Overlap warnings" className="flex flex-col gap-1">
            {phase.overlaps.map((overlap) => (
              <li
                key={overlap.briefId}
                className="text-small text-fg flex items-start gap-1.5"
              >
                <AlertCircle
                  aria-hidden
                  className="text-warn mt-0.5 size-4 shrink-0"
                />
                <span className="min-w-0 break-words">
                  <span className="font-medium">Overlap</span> with{' '}
                  {overlap.phaseNumber !== undefined
                    ? `Phase ${overlap.phaseNumber}: `
                    : ''}
                  {overlap.title} ({overlap.paths.join(', ')})
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {phase.issues.length > 0 ? (
          <ul aria-label="Linked issues" className="flex flex-wrap gap-x-4">
            {phase.issues.map((issue) => (
              <li key={issue.id}>
                <Link
                  href={`/issues/${encodeURIComponent(issue.identifier)}`}
                  className={linkClass}
                >
                  {issue.identifier}
                </Link>{' '}
                <span className="text-fg-muted">{issue.title}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {phase.decisions.length > 0 ? (
          <ul aria-label="Phase decisions" className="flex flex-col">
            {phase.decisions.map((decision) => (
              <li
                key={decision.id}
                className="text-small text-fg flex flex-wrap items-center gap-x-2"
              >
                {decision.number !== null && decision.displayId ? (
                  <DecisionChip
                    planKey=""
                    number={decision.number}
                    label={decision.displayId}
                  />
                ) : null}
                <Link
                  href={decisionRecordHref(projectId, decision.id)}
                  className={linkClass}
                >
                  {decision.title}
                </Link>
                <span className="text-fg-muted">
                  {decision.open
                    ? 'Open question'
                    : decisionStatusLabel(decision.status)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {phase.currentBrief ? (
          <p className="text-small text-fg-muted">
            Current brief:{' '}
            <Link
              href={`/runs/briefs/${encodeURIComponent(phase.currentBrief.id)}`}
              className={linkClass}
            >
              {phase.currentBrief.title}
            </Link>{' '}
            ({phase.currentBrief.status})
          </p>
        ) : null}

        {phase.latestNote ? <NoteBlock note={phase.latestNote} /> : null}

        {phase.sessions.length > 0 ? (
          <ul aria-label="Sessions" className="flex flex-col">
            {phase.sessions.map((session) => {
              const badge = sessionBadge(session)
              return (
                <li key={session.executionId}>
                  <Link
                    href={`/agents/${encodeURIComponent(session.executionId)}`}
                    className="text-small text-fg flex min-h-11 items-center gap-2"
                  >
                    <StatusIcon status={badge} />
                    <span className="font-medium">{badge.label}</span>
                    <span className="text-fg-muted min-w-0 truncate">
                      {session.title ?? session.harness ?? session.executionId}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    ),
  }
}

export function PlanPhasesView({
  context,
  projectId,
}: {
  context: WorkContext
  projectId: string
}) {
  const phases = [...context.phases].sort((a, b) => a.number - b.number)
  const decisions = [...context.decisions].sort(
    (a, b) => Number(b.binding) - Number(a.binding)
  )
  const current = context.coordinator.current
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="coordinator-heading"
        className="flex flex-col gap-2"
      >
        <h2
          id="coordinator-heading"
          className="text-body text-fg flex items-center gap-1.5 font-medium"
        >
          <Users aria-hidden className="size-4" />
          Coordinator
        </h2>
        <p className="text-small text-fg-muted">
          {current
            ? current.executionId
              ? `Session ${current.executionId} (${current.reason})`
              : `Person ${current.userId ?? 'unknown'} (${current.reason})`
            : 'No coordinator is assigned.'}
        </p>
      </section>

      {decisions.length > 0 ? (
        <section
          aria-labelledby="decisions-heading"
          className="flex flex-col gap-2"
        >
          <h2 id="decisions-heading" className="text-body text-fg font-medium">
            Decisions
          </h2>
          <ul className="flex flex-col gap-2">
            {decisions.map((decision) => (
              <li key={decision.id} className="text-small text-fg">
                <span className="font-medium">{decision.title}</span>{' '}
                <span className="text-fg-muted">
                  ({decision.binding ? 'Accepted' : decision.status})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {context.reviewObligations.length > 0 ? (
        <section
          aria-labelledby="review-heading"
          className="flex flex-col gap-2"
        >
          <h2 id="review-heading" className="text-body text-fg font-medium">
            Awaiting review
          </h2>
          <ul className="flex flex-col gap-1">
            {context.reviewObligations.map((item) => (
              <li key={item.executionId} className="text-small text-fg-muted">
                {recordDisplayName(
                  item.briefTitle,
                  'Brief unavailable',
                  item.executionId
                )}
                {item.reportSummary ? `: ${item.reportSummary}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {phases.length === 0 ? (
        <p className="text-small text-fg-muted">
          No phases yet. Phases appear when an orchestrator defines them for
          this plan.
        </p>
      ) : (
        <DecisionContextProvider value={{ projectId }}>
          <PhaseTimeline
            label="Phases"
            items={phases.map((phase) => phaseItem(phase, projectId))}
          />
        </DecisionContextProvider>
      )}
    </div>
  )
}
