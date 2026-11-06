import { parseEndReason } from '@876/projects/agent-end-reason'
import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { isUniqueViolation } from './plan-phases.repository.js'

const log = getLogger('plan-phase-checkpoints')

const TASK_TITLES_MAX = 15
const CHANGED_PATHS_MAX = 20
const SUMMARY_MAX = 800
const TASK_LOOKUP_LIMIT = 100
export const END_CHECKPOINT_NOTICE =
  'Server-written checkpoint. Verify the repository state before continuing.'

const LIVE_STATUSES = new Set(['queued', 'running'])

type TaskRow = { title: string; status: string }

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function titleList(label: string, tasks: readonly TaskRow[]): string[] {
  if (tasks.length === 0) return []
  const shown = tasks.slice(0, TASK_TITLES_MAX)
  return [
    `- ${label} (${tasks.length}): ${shown.map((t) => clip(t.title, 80)).join('; ')}${tasks.length > shown.length ? `; and ${tasks.length - shown.length} more` : ''}`,
  ]
}

function changedPaths(config: unknown): string[] {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return []
  const value = (config as { changedPaths?: unknown }).changedPaths
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

export function buildEndCheckpoint(input: {
  terminationReason: string | null
  status: string
  reportSummary: string | null
  tasks: readonly TaskRow[]
  changedPaths: readonly string[]
  workingBranch: string | null
  headRevision: string | null
}): string {
  const reason = parseEndReason(input.terminationReason)
  const ended = reason
    ? `${reason.reason}${reason.detail ? `: ${reason.detail}` : ''}`
    : input.terminationReason
      ? clip(input.terminationReason, 200)
      : `status ${input.status} (no reason recorded)`
  const done = input.tasks.filter((t) => t.status === 'completed')
  const doing = input.tasks.filter((t) =>
    ['in-progress', 'in_progress'].includes(t.status)
  )
  const todo = input.tasks.filter(
    (t) =>
      !['completed', 'in-progress', 'in_progress', 'canceled'].includes(
        t.status
      )
  )
  const lines = [`## Ended: ${ended}`]
  if (done.length + doing.length + todo.length > 0)
    lines.push(
      '',
      '### Plan tasks',
      ...titleList('Done', done),
      ...titleList('In progress', doing),
      ...titleList('Not started', todo)
    )
  if (input.changedPaths.length > 0) {
    const shown = input.changedPaths.slice(0, CHANGED_PATHS_MAX)
    lines.push(
      '',
      `### Changed paths (${input.changedPaths.length})`,
      ...shown.map((path) => `- ${path}`),
      ...(input.changedPaths.length > shown.length
        ? [`- and ${input.changedPaths.length - shown.length} more`]
        : [])
    )
  }
  if (input.reportSummary)
    lines.push('', `### Partial report`, clip(input.reportSummary, SUMMARY_MAX))
  if (input.workingBranch || input.headRevision)
    lines.push(
      '',
      `Working branch: ${input.workingBranch ?? 'unknown'}; head revision: ${input.headRevision ?? 'unknown'}`
    )
  lines.push('', END_CHECKPOINT_NOTICE)
  return lines.join('\n')
}

/**
 * Appends a server-written `checkpoint` note to the Execution's phase when it
 * ended without a completed outcome. Idempotent: a worker-written checkpoint
 * from the same Execution, or an earlier call, means nothing more is written.
 * Generated from stored facts only; no AI involved.
 */
export async function recordEndCheckpoint(
  tenantId: string,
  executionId: string
): Promise<{ recorded: boolean }> {
  const execution = await prisma.execution.findFirst({
    where: { tenantId, id: executionId },
    select: {
      id: true,
      status: true,
      finishedAt: true,
      sessionOutcome: true,
      terminationReason: true,
      reportSummary: true,
      runtimeConfiguration: true,
      brief: { select: { phaseId: true } },
      run: {
        select: { issueId: true, workingBranch: true, headRevision: true },
      },
    },
  })
  const phaseId = execution?.brief?.phaseId
  if (!execution || !phaseId) return { recorded: false }
  const ended =
    execution.finishedAt !== null || !LIVE_STATUSES.has(execution.status)
  const completed =
    execution.sessionOutcome === 'completed' ||
    (execution.status === 'completed' &&
      execution.sessionOutcome !== 'handed_off')
  if (!ended || LIVE_STATUSES.has(execution.status) || completed)
    return { recorded: false }
  const existing = await prisma.phaseNote.findFirst({
    where: {
      tenantId,
      phaseId,
      kind: 'checkpoint',
      authorExecutionId: execution.id,
    },
    select: { id: true },
  })
  if (existing) return { recorded: false }
  const tasks = await prisma.runTask.findMany({
    where: { tenantId, issueId: execution.run.issueId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    take: TASK_LOOKUP_LIMIT,
    select: { title: true, status: true },
  })
  try {
    await prisma.phaseNote.create({
      data: {
        // One server-written checkpoint per Execution, even under a race.
        id: `pnote_end_${execution.id}`,
        tenantId,
        phaseId,
        kind: 'checkpoint',
        bodyMarkdown: buildEndCheckpoint({
          terminationReason: execution.terminationReason,
          status: execution.status,
          reportSummary: execution.reportSummary,
          tasks,
          changedPaths: [
            ...new Set(changedPaths(execution.runtimeConfiguration)),
          ],
          workingBranch: execution.run.workingBranch,
          headRevision: execution.run.headRevision,
        }),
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

/** Never throws: a checkpoint failure must not fail the end call. */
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
        'could not write the end checkpoint'
      )
    }
  }
}
