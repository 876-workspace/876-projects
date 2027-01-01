import { nullableFromDbUnixSeconds } from '../../platform/timestamps.js'
import type { PlanPhaseProgress } from '@876/projects'
import { countPhaseProgress } from '../plans/index.js'
import * as takeover from './delivery.takeover-repository.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'

/**
 * Compact, bounded phase records shared by projects_context and the coordinator
 * takeover context. Everything here is derived from stored records so a
 * successor needs no transcript, local file or handoff from the previous agent.
 */

export const PHASE_NOTES_LIMIT = 10
export const PHASE_ATTEMPTS_LIMIT = 5
export const PHASE_DECISIONS_LIMIT = 20
export const VERIFY_STATE_NOTICE =
  'Verify the repository state (branch, git status, recent commits, test results) before trusting a checkpoint; it records what the previous agent believed, not what is on disk.'

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

type DecisionRow = Omit<
  Awaited<ReturnType<typeof takeover.listApplicableDecisions>>[number],
  'references'
> & {
  /** The row's references to the phase being read, where they were loaded. */
  references?: readonly unknown[]
}
type NoteRow = Awaited<ReturnType<typeof takeover.listPhaseNotes>>[number]
type ExecutionRow = Awaited<
  ReturnType<typeof takeover.listPhaseExecutions>
>[number]

export type CompactDecision = {
  id: string
  title: string
  kind: string
  status: string
  scope: 'run' | 'plan' | 'phase'
  binding: boolean
  bodyMarkdown: string
}

export type CompactPhaseNote = {
  id: string
  kind: string
  briefRevision?: number | null
  resolvedAt?: number | null
  bodyMarkdown: string
  authorExecutionId: string | null
  authorUserId: string | null
  createdAt: number
}

export type CompactAttempt = {
  executionId: string
  runId: string
  briefId: string | null
  briefTitle: string | null
  role: string
  harness: string | null
  status: string
  outcome: string | null
  endReason: string | null
  reportSummary: string | null
  accepted: boolean
  startedAt: number | null
  finishedAt: number | null
}

export type BriefPhaseContext = {
  id: string
  number: number
  name: string
  title: string
  objectiveMarkdown: string
  status: string
  issues: { id: string; identifier: string; title: string }[]
  decisions: CompactDecision[]
  notes: CompactPhaseNote[]
  attempts: CompactAttempt[]
  progress: PlanPhaseProgress
  verifyNotice: string
}

export function compactDecision(row: DecisionRow): CompactDecision {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    status: row.status,
    scope:
      row.phaseId || row.references?.length
        ? 'phase'
        : row.runId
          ? 'run'
          : 'plan',
    binding: row.status === 'accepted',
    bodyMarkdown: truncate(row.bodyMarkdown, 2000),
  }
}

const DECISION_STATUS_ORDER: Record<string, number> = {
  accepted: 0,
  proposed: 1,
  rejected: 2,
}

/** Binding (accepted) first, then newest first. Rows arrive newest first. */
export function orderDecisions(rows: readonly DecisionRow[]): DecisionRow[] {
  return rows
    .filter((row) => row.status !== 'superseded')
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        (DECISION_STATUS_ORDER[a.row.status] ?? 3) -
          (DECISION_STATUS_ORDER[b.row.status] ?? 3) || a.index - b.index
    )
    .map(({ row }) => row)
}

export function compactNote(row: NoteRow): CompactPhaseNote {
  return {
    id: row.id,
    kind: row.kind,
    briefRevision: row.briefRevision ?? null,
    resolvedAt: nullableFromDbUnixSeconds(row.resolvedAt ?? null),
    bodyMarkdown: truncate(row.bodyMarkdown, 2000),
    authorExecutionId: row.authorExecutionId,
    authorUserId: row.authorUserId,
    createdAt: Number(row.createdAt),
  }
}

/** Newest notes (newest first) plus the latest checkpoint if it is older. */
export function selectNotes(
  latest: readonly NoteRow[],
  checkpoint: NoteRow | null
): CompactPhaseNote[] {
  const rows = [...latest]
  if (checkpoint && !rows.some((row) => row.id === checkpoint.id))
    rows.push(checkpoint)
  return rows.map(compactNote)
}

export function compactAttempt(row: ExecutionRow): CompactAttempt {
  return {
    executionId: row.id,
    runId: row.runId,
    briefId: row.briefId,
    briefTitle: row.brief?.title ?? null,
    role: row.role,
    harness: row.harnessKey,
    status: row.status,
    outcome: row.sessionOutcome,
    endReason: row.terminationReason,
    reportSummary: row.reportSummary ? truncate(row.reportSummary, 1000) : null,
    accepted: row.accepted,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    finishedAt: nullableFromDbUnixSeconds(row.finishedAt),
  }
}

export function isLiveStatus(status: string): boolean {
  return !isTerminalExecutionStatus(status)
}

/**
 * True when the phase's latest attempt (rows newest first) ended without
 * completing and no Execution is live on it. Computed, never stored.
 */
export function phaseNeedsSuccessor(
  executions: readonly { status: string }[]
): boolean {
  const [latest] = executions
  if (!latest) return false
  return (
    !executions.some((row) => isLiveStatus(row.status)) &&
    latest.status !== 'completed'
  )
}

function date(seconds: number | null): string {
  return seconds === null ? '' : new Date(seconds * 1000).toISOString()
}

export function formatNotes(notes: readonly CompactPhaseNote[]): string[] {
  return notes.map((note) => {
    const rev = note.briefRevision ? ` · r${note.briefRevision}` : ''
    return `- [${note.kind}${rev}] ${date(note.createdAt)}: ${note.bodyMarkdown.replace(/\s+/g, ' ')}`
  })
}

export function formatDecisions(
  decisions: readonly CompactDecision[]
): string[] {
  return decisions.map(
    (decision) =>
      `- [${decision.binding ? 'accepted, binding' : decision.status}; ${decision.scope}] ${decision.title}: ${decision.bodyMarkdown.replace(/\s+/g, ' ')}`
  )
}

export function formatAttempts(attempts: readonly CompactAttempt[]): string[] {
  return attempts.map(
    (attempt) =>
      `- ${attempt.executionId} (${attempt.harness ?? 'unknown harness'}, ${attempt.role}) ${attempt.status}` +
      `${attempt.outcome ? `, outcome ${attempt.outcome}` : ''}` +
      `${attempt.endReason ? `, ended: ${attempt.endReason}` : ''}` +
      `${attempt.reportSummary ? `. ${attempt.reportSummary.replace(/\s+/g, ' ')}` : ''}`
  )
}

export function formatPhaseSection(phase: BriefPhaseContext): string {
  const lines = [
    `## Phase ${phase.number}: ${phase.title} [${phase.status}]`,
    '',
    phase.objectiveMarkdown ? `Objective: ${phase.objectiveMarkdown}` : '',
    phase.issues.length
      ? `Issues: ${phase.issues.map((issue) => `${issue.identifier} ${issue.title}`).join('; ')}`
      : '',
    '',
    VERIFY_STATE_NOTICE,
  ]
  if (phase.decisions.length)
    lines.push(
      '',
      '### Decisions that apply',
      ...formatDecisions(phase.decisions)
    )
  if (phase.notes.length)
    lines.push('', '### Latest phase notes', ...formatNotes(phase.notes))
  if (phase.attempts.length)
    lines.push('', '### Earlier attempts', ...formatAttempts(phase.attempts))
  return lines
    .filter((line, i) => line !== '' || lines[i - 1] !== '')
    .join('\n')
}

/** Builds the bounded phase section of projects_context; null if the phase is gone. */
export async function buildBriefPhaseContext(
  tenantId: string,
  input: {
    phaseId: string
    runId: string | null
    briefId: string
  }
): Promise<BriefPhaseContext | null> {
  const phase = await takeover.retrievePhase(tenantId, input.phaseId)
  if (!phase) return null
  const issueIds = phase.issues.map((link) => link.issueId)
  const [issues, decisions, notes, checkpoint, executions, phaseBriefs] =
    await Promise.all([
      takeover.listIssueSummaries(tenantId, issueIds),
      takeover.listApplicableDecisions(
        tenantId,
        {
          projectId: phase.projectId,
          runId: input.runId,
          planId: phase.planId,
          phaseId: phase.id,
        },
        100
      ),
      takeover.listPhaseNotes(tenantId, phase.id, PHASE_NOTES_LIMIT),
      takeover.latestPhaseCheckpoint(tenantId, phase.id),
      takeover.listPhaseExecutions(
        tenantId,
        [phase.id],
        PHASE_ATTEMPTS_LIMIT + 5
      ),
      takeover.listPhaseBriefHeads(tenantId, [phase.id]),
    ])
  const byId = new Map(issues.map((issue) => [issue.id, issue]))
  return {
    id: phase.id,
    number: phase.number,
    name: `Phase ${phase.number}`,
    title: phase.title,
    objectiveMarkdown: truncate(phase.objectiveMarkdown, 2000),
    status: phase.status,
    issues: issueIds.flatMap((id) => {
      const issue = byId.get(id)
      return issue
        ? [
            {
              id: issue.id,
              identifier: issue.identifier,
              title: truncate(issue.title, 200),
            },
          ]
        : []
    }),
    decisions: orderDecisions(decisions)
      .slice(0, PHASE_DECISIONS_LIMIT)
      .map(compactDecision),
    notes: selectNotes(notes, checkpoint),
    // The reader's own live Execution on this Brief is not an earlier attempt.
    attempts: executions
      .filter(
        (row) => !(row.briefId === input.briefId && isLiveStatus(row.status))
      )
      .slice(0, PHASE_ATTEMPTS_LIMIT)
      .map(compactAttempt),
    progress: countPhaseProgress(phaseBriefs),
    verifyNotice: VERIFY_STATE_NOTICE,
  }
}
