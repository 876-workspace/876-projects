import { parseEndReason } from '@876/projects/agent-end-reason'
import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { isUniqueViolation } from './plan-phases.repository.js'

const log = getLogger('plan-phase-checkpoints')

const TASK_TITLES_MAX = 15
const CHANGED_PATHS_MAX = 20
const CHECKS_MAX = 15
const SUMMARY_MAX = 800
const TASK_LOOKUP_LIMIT = 100
export const END_CHECKPOINT_NOTICE =
  'Server-written continuation note. Verify the repository state before continuing.'

const LIVE_STATUSES = new Set(['queued', 'running'])

type TaskRow = { title: string; status: string }
type CheckRow = {
  name: string
  status: string
  summary?: string | null
}
export type RecoveryReportInput = {
  summary?: string | null
  bodyMarkdown?: string | null
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function titleLines(label: string, tasks: readonly TaskRow[]): string[] {
  if (tasks.length === 0) return []
  const shown = tasks.slice(0, TASK_TITLES_MAX)
  return [
    `- ${label} (${tasks.length}): ${shown.map((t) => clip(t.title, 80)).join('; ')}${tasks.length > shown.length ? `; and ${tasks.length - shown.length} more` : ''}`,
  ]
}

function changedPathsFromConfig(config: unknown): string[] {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return []
  const value = (config as { changedPaths?: unknown }).changedPaths
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

function changedPathsFromRecords(
  rows: ReadonlyArray<{ changedPaths?: unknown }>
): string[] {
  const paths: string[] = []
  for (const row of rows) {
    if (!Array.isArray(row.changedPaths)) continue
    for (const entry of row.changedPaths) {
      if (typeof entry === 'string' && entry.trim()) {
        paths.push(entry.trim())
      } else if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as { path?: unknown }).path === 'string'
      ) {
        paths.push((entry as { path: string }).path.trim())
      }
    }
  }
  return paths
}

function extractMarkdownSection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = markdown.match(
    new RegExp(`^##\\s+${escaped}\\s*\\r?\\n([\\s\\S]*?)(?=^##\\s+|$)`, 'im')
  )
  return match?.[1]?.trim() ?? ''
}

function parseRecoveryReportDetails(report?: RecoveryReportInput | null): {
  exitCause: string | null
  changedPaths: string[]
  checksNote: string | null
  lastActivity: string | null
} {
  if (!report?.bodyMarkdown && !report?.summary) {
    return {
      exitCause: null,
      changedPaths: [],
      checksNote: null,
      lastActivity: null,
    }
  }
  const body = report.bodyMarkdown ?? ''
  const exitSection = extractMarkdownSection(body, 'Exit')
  const changesSection = extractMarkdownSection(body, 'Changes')
  const checksSection = extractMarkdownSection(body, 'Checks')
  const activitySection = extractMarkdownSection(body, 'Last activity')

  const changedPaths: string[] = []
  for (const line of changesSection.split(/\r?\n/)) {
    const bullet = line.match(/^\s*[-*]\s+`?([^`\n]+?)`?\s*$/)
    if (!bullet) continue
    const candidate = bullet[1]!.trim()
    if (
      candidate &&
      !/^none\b/i.test(candidate) &&
      !/^no files?\b/i.test(candidate) &&
      !/^unchanged\b/i.test(candidate) &&
      !/^\.\.\.\s*and\b/i.test(candidate)
    ) {
      changedPaths.push(candidate)
    }
  }

  return {
    exitCause: exitSection
      ? clip(exitSection, 300)
      : report.summary
        ? clip(report.summary, 300)
        : null,
    changedPaths,
    checksNote: checksSection ? clip(checksSection, 300) : null,
    lastActivity: activitySection ? clip(activitySection, 300) : null,
  }
}

export function buildContinuationNote(input: {
  terminationReason: string | null
  status: string
  reportSummary: string | null
  tasks: readonly TaskRow[]
  changedPaths: readonly string[]
  checks?: readonly CheckRow[]
  workingBranch: string | null
  headRevision: string | null
  sessionStage?: string | null
  sessionActivityText?: string | null
  recoveryReport?: RecoveryReportInput | null
}): string {
  const recovery = parseRecoveryReportDetails(input.recoveryReport)
  const reason = parseEndReason(input.terminationReason)
  const ended = reason
    ? `${reason.reason}${reason.detail ? `: ${reason.detail}` : ''}`
    : input.terminationReason
      ? clip(input.terminationReason, 200)
      : recovery.exitCause
        ? recovery.exitCause
        : `status ${input.status} (no reason recorded)`

  const done = input.tasks.filter((t) => t.status === 'completed')
  const doing = input.tasks.filter((t) =>
    ['in-progress', 'in_progress'].includes(t.status)
  )
  const blocked = input.tasks.filter((t) => t.status === 'blocked')
  const todo = input.tasks.filter(
    (t) =>
      ![
        'completed',
        'in-progress',
        'in_progress',
        'blocked',
        'canceled',
        'skipped',
      ].includes(t.status)
  )

  const allChangedPaths = [
    ...new Set([...input.changedPaths, ...recovery.changedPaths]),
  ]
  const checks = input.checks ?? []

  const lines = [`## Ended: ${ended}`]

  lines.push('', '### Done')
  if (done.length > 0) {
    lines.push(...titleLines('Completed', done))
  } else if (input.reportSummary) {
    lines.push(clip(input.reportSummary, SUMMARY_MAX))
  } else {
    lines.push('None recorded.')
  }

  lines.push('', '### Left')
  const leftLines = [
    ...titleLines('In progress', doing),
    ...titleLines('Blocked', blocked),
    ...titleLines('Not started', todo),
  ]
  if (leftLines.length > 0) {
    lines.push(...leftLines)
  } else {
    lines.push('None recorded.')
  }

  lines.push('', '### Changed files')
  if (allChangedPaths.length > 0) {
    const shown = allChangedPaths.slice(0, CHANGED_PATHS_MAX)
    lines.push(...shown.map((path) => `- ${path}`))
    if (allChangedPaths.length > shown.length) {
      lines.push(`- and ${allChangedPaths.length - shown.length} more`)
    }
  } else {
    lines.push('None recorded.')
  }

  lines.push('', '### Checks')
  if (checks.length > 0) {
    const shown = checks.slice(0, CHECKS_MAX)
    for (const check of shown) {
      const detail = check.summary ? `: ${clip(check.summary, 140)}` : ''
      lines.push(`- [${check.status}] ${clip(check.name, 100)}${detail}`)
    }
    if (checks.length > shown.length) {
      lines.push(`- and ${checks.length - shown.length} more`)
    }
  } else if (recovery.checksNote) {
    lines.push(recovery.checksNote)
  } else {
    lines.push('None recorded.')
  }

  lines.push('', '### Where it stopped')
  const stopParts = [`Status: ${input.status}. Reason: ${ended}.`]
  if (input.sessionStage) stopParts.push(`Stage: ${input.sessionStage}.`)
  if (input.sessionActivityText) {
    stopParts.push(`Last activity: ${clip(input.sessionActivityText, 240)}.`)
  } else if (recovery.lastActivity) {
    stopParts.push(`Last activity: ${recovery.lastActivity}.`)
  }
  if (input.workingBranch || input.headRevision) {
    stopParts.push(
      `Working branch: ${input.workingBranch ?? 'unknown'}; head revision: ${input.headRevision ?? 'unknown'}.`
    )
  }
  if (recovery.exitCause && !ended.includes(recovery.exitCause)) {
    stopParts.push(`Recovery report: ${recovery.exitCause}.`)
  }
  lines.push(stopParts.join(' '))

  if (input.reportSummary && done.length > 0) {
    lines.push('', '### Partial report', clip(input.reportSummary, SUMMARY_MAX))
  }

  lines.push('', END_CHECKPOINT_NOTICE)
  return lines.join('\n')
}

export const buildEndCheckpoint = buildContinuationNote

/**
 * Appends a server-written `continuation` note to the Execution's Brief/phase
 * when a worker stops without completing, or when a recovery report fills in
 * what the worker could not write. Idempotent: a worker-written continuation
 * or checkpoint note from the same Execution is never overwritten.
 */
export async function recordEndCheckpoint(
  tenantId: string,
  executionId: string,
  options: { recoveryReport?: RecoveryReportInput | null } = {}
): Promise<{ recorded: boolean }> {
  const execution = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: {
      id: true,
      briefId: true,
      briefRevisionId: true,
      status: true,
      finishedAt: true,
      sessionOutcome: true,
      terminationReason: true,
      reportSummary: true,
      sessionStage: true,
      sessionActivityText: true,
      runtimeConfiguration: true,
      brief: { select: { id: true, phaseId: true, currentRevision: true } },
      briefRevision: { select: { id: true, revision: true } },
      run: {
        select: { issueId: true, workingBranch: true, headRevision: true },
      },
    },
  })
  const briefId = execution?.briefId ?? execution?.brief?.id ?? null
  const phaseId = execution?.brief?.phaseId ?? null
  if (!execution || (!briefId && !phaseId)) return { recorded: false }

  const hasExplicitRecovery = Boolean(options.recoveryReport)
  const ended =
    execution.finishedAt !== null || !LIVE_STATUSES.has(execution.status)
  const completed =
    execution.sessionOutcome === 'completed' ||
    (execution.status === 'completed' &&
      execution.sessionOutcome !== 'handed_off')
  if (!hasExplicitRecovery && (!ended || LIVE_STATUSES.has(execution.status) || completed))
    return { recorded: false }

  const serverNoteId = `pnote_end_${execution.id}`
  const existing = await prisma.phaseNote.findFirst({
    where: {
      tenantId,
      authorExecutionId: execution.id,
      kind: { in: ['continuation', 'checkpoint'] },
      ...(briefId && phaseId
        ? { OR: [{ briefId }, { phaseId }] }
        : briefId
          ? { briefId }
          : { phaseId }),
    },
    select: { id: true },
  })
  if (existing && (!hasExplicitRecovery || existing.id !== serverNoteId)) {
    return { recorded: false }
  }

  const [tasks, checks, changes, storedRecovery] = await Promise.all([
    prisma.runTask.findMany({
      where: { tenantId, issueId: execution.run.issueId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      take: TASK_LOOKUP_LIMIT,
      select: { title: true, status: true },
    }),
    prisma.verification?.findMany
      ? prisma.verification.findMany({
          where: { tenantId, executionId: execution.id },
          orderBy: [{ createdAt: 'desc' }],
          take: CHECKS_MAX,
          select: { name: true, status: true, summary: true },
        })
      : Promise.resolve([]),
    prisma.repositoryChange?.findMany
      ? prisma.repositoryChange.findMany({
          where: { tenantId, executionId: execution.id, invalidatedAt: null },
          orderBy: [{ observedAt: 'desc' }],
          take: 20,
          select: { changedPaths: { select: { path: true } } },
        })
      : Promise.resolve([]),
    options.recoveryReport !== undefined
      ? Promise.resolve(options.recoveryReport)
      : prisma.executionReport?.findFirst
        ? prisma.executionReport.findFirst({
            where: { tenantId, executionId: execution.id, kind: 'recovery' },
            orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }],
            select: { summary: true, bodyMarkdown: true },
          })
        : Promise.resolve(null),
  ])

  const bodyMarkdown = buildContinuationNote({
    terminationReason: execution.terminationReason,
    status: execution.status,
    reportSummary: execution.reportSummary,
    tasks,
    changedPaths: [
      ...new Set([
        ...changedPathsFromConfig(execution.runtimeConfiguration),
        ...changedPathsFromRecords(changes),
      ]),
    ],
    checks,
    workingBranch: execution.run.workingBranch,
    headRevision: execution.run.headRevision,
    sessionStage: execution.sessionStage ?? null,
    sessionActivityText: execution.sessionActivityText ?? null,
    recoveryReport: storedRecovery,
  })

  if (existing && existing.id === serverNoteId && hasExplicitRecovery) {
    if (prisma.phaseNote.update) {
      await prisma.phaseNote.update({
        where: { id: serverNoteId },
        data: { bodyMarkdown },
      })
      return { recorded: true }
    }
    return { recorded: false }
  }

  try {
    await prisma.phaseNote.create({
      data: {
        // One server-written continuation note per Execution, even under a race.
        id: serverNoteId,
        tenantId,
        phaseId,
        briefId,
        briefRevisionId:
          execution.briefRevisionId ?? execution.briefRevision?.id ?? null,
        briefRevision:
          execution.briefRevision?.revision ??
          execution.brief?.currentRevision ??
          null,
        kind: 'continuation',
        bodyMarkdown,
        issueId: null,
        authorExecutionId: execution.id,
        authorUserId: null,
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    })
  } catch (error) {
    if (isUniqueViolation(error)) return { recorded: false }
    throw error
  }
  return { recorded: true }
}

/** Never throws: a continuation note failure must not fail the end call. */
export async function recordEndCheckpointSafely(
  tenantId: string,
  executionIds: readonly string[]
): Promise<void> {
  for (const executionId of executionIds) {
    try {
      await recordEndCheckpoint(tenantId, executionId)
    } catch (error) {
      log.warn(
        { err: error, executionId },
        'could not write the end continuation note'
      )
    }
  }
}

/** Never throws: fills a continuation note from a recovery report when the worker could not. */
export async function recordRecoveryContinuationNoteSafely(
  tenantId: string,
  executionId: string,
  recoveryReport: RecoveryReportInput
): Promise<void> {
  try {
    await recordEndCheckpoint(tenantId, executionId, { recoveryReport })
  } catch (error) {
    log.warn(
      { err: error, executionId },
      'could not fill continuation note from recovery report'
    )
  }
}
