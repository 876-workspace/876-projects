import { getError, type ProjectsError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as repository from './team-triage.repository.js'
import type {
  AcceptTriageBody,
  DeclineTriageBody,
  DuplicateTriageBody,
  SnoozeTriageBody,
} from './team-triage.schemas.js'

export const TRIAGE_NOTIFICATION_KIND = 'triage'
const WEEK_SECONDS = 7 * 24 * 3600

export type TriageContext = {
  organizationId: string
  tenantId: string
  teamId: string
  userId: string | null
  membershipId: string
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

const fail = (error: ProjectsError): { data: null; error: ProjectsError } => ({
  data: null,
  error,
})

export type SerializedTriageItem = {
  object: 'projects.triage-item'
  issueId: string
  identifier: string
  title: string
  summary: string | null
  priority: string
  teamId: string
  projectId: string | null
  source: string
  creatorUserId: string | null
  assigneeUserId: string | null
  enteredAt: number
  snoozedUntil: number | null
}

/** One user for the whole Team, or the rotation element for the current epoch week. */
export function resolveTriageOwner(
  team: {
    triageOwnerUserId: string | null
    triageRotationUserIds: readonly string[]
  },
  now: bigint
): string | null {
  const rotation = team.triageRotationUserIds
  if (rotation.length > 0)
    return rotation[Math.floor(Number(now) / WEEK_SECONDS) % rotation.length]
  return team.triageOwnerUserId
}

async function notifyUsers(
  tenantId: string,
  userIds: readonly string[],
  note: (userId: string) => {
    title: string
    subjectId: string
    dedupeKey: string
  }
) {
  const recipients = await automation.filterEnabledRecipients(
    tenantId,
    TRIAGE_NOTIFICATION_KIND,
    userIds
  )
  for (const userId of recipients) {
    const { title, subjectId, dedupeKey } = note(userId)
    await automation.createNotificationRecord(tenantId, {
      userId,
      kind: TRIAGE_NOTIFICATION_KIND,
      title,
      subjectType: 'work-item',
      subjectId,
      dedupeKey,
      preferenceChecked: true,
    })
  }
}

/** Records the entry and notifies the Team's triage owner once per item. */
export async function recordTriageEntry(input: {
  tenantId: string
  teamId: string
  source: string
  issue: { id: string; identifier: string; title: string }
  now: bigint
}) {
  await repository.upsertEntry({
    issueId: input.issue.id,
    tenantId: input.tenantId,
    teamId: input.teamId,
    source: input.source,
    enteredAt: input.now,
  })
  const team = await repository.getTeamTriageConfig(
    input.tenantId,
    input.teamId
  )
  const owner = team ? resolveTriageOwner(team, input.now) : null
  if (!owner) return
  await notifyUsers(input.tenantId, [owner], (userId) => ({
    title: `New triage item ${input.issue.identifier}: ${input.issue.title}`,
    subjectId: input.issue.id,
    dedupeKey: `triage-entry:${input.issue.id}:${userId}`,
  }))
}

export function getTriageEntry(issueId: string) {
  return repository.findEntryByIssue(issueId)
}

function serialize(
  row: Awaited<ReturnType<typeof repository.listEntries>>[number]
): SerializedTriageItem {
  return {
    object: 'projects.triage-item',
    issueId: row.issueId,
    identifier: row.issue.identifier,
    title: row.issue.title,
    summary: row.issue.summary,
    priority: row.issue.priority,
    teamId: row.teamId,
    projectId: row.issue.projectId,
    source: row.source,
    creatorUserId: row.issue.creatorUserId,
    assigneeUserId: row.issue.assigneeUserId,
    enteredAt: Number(row.enteredAt),
    snoozedUntil: row.snoozedUntil === null ? null : Number(row.snoozedUntil),
  }
}

async function requireEnabled(ctx: TriageContext) {
  const team = await repository.getTeamTriageConfig(ctx.tenantId, ctx.teamId)
  if (!team) return getError('projects/team-not-found')
  if (!team.triageEnabled)
    return getError('projects/invalid-request', {
      description: 'Triage is not enabled for this Team.',
    })
  return null
}

export async function listTriage(
  ctx: TriageContext,
  limit = 50,
  now = toDbUnixSeconds(nowUnixSeconds())
): Promise<
  Result<{
    items: SerializedTriageItem[]
    count: number
    hasMore: boolean
  }>
> {
  const disabled = await requireEnabled(ctx)
  if (disabled) return fail(disabled)
  const [rows, count] = await Promise.all([
    repository.listEntries(ctx.tenantId, ctx.teamId, now, limit),
    repository.countEntries(ctx.tenantId, ctx.teamId, now),
  ])
  return {
    data: { items: rows.map(serialize), count, hasMore: count > rows.length },
    error: null,
  }
}

export async function countTriage(
  ctx: TriageContext,
  now = toDbUnixSeconds(nowUnixSeconds())
): Promise<Result<{ count: number }>> {
  const team = await repository.getTeamTriageConfig(ctx.tenantId, ctx.teamId)
  if (!team) return fail(getError('projects/team-not-found'))
  return {
    data: {
      count: team.triageEnabled
        ? await repository.countEntries(ctx.tenantId, ctx.teamId, now)
        : 0,
    },
    error: null,
  }
}

/**
 * Items waiting in each of the Teams. The caller has already established that
 * the Teams are readable and have triage on.
 */
export async function countTriageByTeam(
  tenantId: string,
  teamIds: string[],
  now = toDbUnixSeconds(nowUnixSeconds())
): Promise<Map<string, number>> {
  if (teamIds.length === 0) return new Map()
  const rows = await repository.countEntriesByTeam(tenantId, teamIds, now)
  return new Map(rows.map((row) => [row.teamId, row._count._all]))
}

async function openIssue(ctx: TriageContext, issueRef: string) {
  const disabled = await requireEnabled(ctx)
  if (disabled) return { issue: null, error: disabled }
  const issue = await issues.resolveIssue(ctx.tenantId, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { issue: null, error: getError('projects/issue-not-found') }
  const entry = await repository.findOpenEntry(
    ctx.tenantId,
    ctx.teamId,
    issue.id
  )
  if (!entry)
    return { issue: null, error: getError('projects/issue-not-found') }
  return { issue, error: null }
}

const mutation = (ctx: TriageContext) => ({
  actor: ctx.userId
    ? { type: 'user' as const, id: ctx.userId }
    : { type: 'system' as const },
  membershipId: ctx.membershipId,
  organizationId: ctx.organizationId,
})

async function resolved(
  issueId: string,
  resolution: 'accepted' | 'declined' | 'duplicate'
) {
  await repository.resolveEntry(
    issueId,
    resolution,
    toDbUnixSeconds(nowUnixSeconds())
  )
}

export async function acceptTriage(
  ctx: TriageContext,
  issueRef: string,
  body: AcceptTriageBody
) {
  const { issue, error } = await openIssue(ctx, issueRef)
  if (error) return fail(error)
  const states = await repository.listAcceptStates(ctx.tenantId, ctx.teamId)
  const open = states.filter((state) => state.category !== 'canceled')
  const target =
    open.find((state) => state.isDefault) ??
    open.find((state) => state.category === 'unstarted') ??
    open[0]
  if (!target)
    return fail(
      getError('projects/workflow-state-invalid-for-team', { param: 'status' })
    )
  const result = await issues.update(
    ctx.organizationId,
    issue.id,
    {
      status: target.key,
      ...(body.assigneeUserId !== undefined
        ? { assigneeUserId: body.assigneeUserId }
        : {}),
      ...(body.projectId !== undefined ? { projectId: body.projectId } : {}),
      ...(body.cycleId !== undefined ? { cycleId: body.cycleId } : {}),
    },
    mutation(ctx)
  )
  if (result.error) return fail(result.error)
  await resolved(issue.id, 'accepted')
  return result
}

export async function declineTriage(
  ctx: TriageContext,
  issueRef: string,
  body: DeclineTriageBody
) {
  const { issue, error } = await openIssue(ctx, issueRef)
  if (error) return fail(error)
  const states = await repository.listAcceptStates(ctx.tenantId, ctx.teamId)
  const canceled = states.find((state) => state.category === 'canceled')
  if (!canceled)
    return fail(
      getError('projects/workflow-state-invalid-for-team', { param: 'status' })
    )
  const comment = await comments.create(
    ctx.organizationId,
    issue.id,
    { body: body.reason, authorUserId: ctx.userId ?? undefined },
    ctx.userId ? { type: 'user', id: ctx.userId } : { type: 'system' }
  )
  if (comment.error) return fail(comment.error)
  const result = await issues.update(
    ctx.organizationId,
    issue.id,
    { status: canceled.key },
    mutation(ctx)
  )
  if (result.error) return fail(result.error)
  await resolved(issue.id, 'declined')
  return result
}

export async function duplicateTriage(
  ctx: TriageContext,
  issueRef: string,
  body: DuplicateTriageBody
) {
  const { issue, error } = await openIssue(ctx, issueRef)
  if (error) return fail(error)
  const result = await issues.markDuplicate(
    ctx.organizationId,
    issue.id,
    { canonicalIssueRef: body.canonicalIssueRef },
    mutation(ctx).actor
  )
  if (result.error) return fail(result.error)
  await resolved(issue.id, 'duplicate')
  return result
}

export async function snoozeTriage(
  ctx: TriageContext,
  issueRef: string,
  body: SnoozeTriageBody,
  now = toDbUnixSeconds(nowUnixSeconds())
): Promise<Result<{ issueId: string; snoozedUntil: number }>> {
  const { issue, error } = await openIssue(ctx, issueRef)
  if (error) return fail(error)
  if (BigInt(body.until) <= now)
    return fail(
      getError('projects/invalid-request', {
        param: 'until',
        description: 'Snooze until a future time.',
      })
    )
  await repository.snoozeEntry(issue.id, BigInt(body.until), ctx.userId)
  return { data: { issueId: issue.id, snoozedUntil: body.until }, error: null }
}

/** Cron entry point: wakes due snoozes once and notifies the snoozer or the triage owner. */
export async function wakeSnoozedTriage(
  now = toDbUnixSeconds(nowUnixSeconds()),
  limit = 200
) {
  const due = await repository.findDueSnoozes(now, limit)
  let woken = 0
  for (const entry of due) {
    if (!entry.snoozedUntil) continue
    if (!(await repository.claimWake(entry.issueId, entry.snoozedUntil, now)))
      continue
    woken++
    try {
      const team = await repository.getTeamTriageConfig(
        entry.tenantId,
        entry.teamId
      )
      const recipient =
        entry.snoozedByUserId ?? (team ? resolveTriageOwner(team, now) : null)
      if (recipient)
        await notifyUsers(entry.tenantId, [recipient], (userId) => ({
          title: `Triage item ${entry.issue.identifier} is back: ${entry.issue.title}`,
          subjectId: entry.issueId,
          dedupeKey: `triage-wake:${entry.issueId}:${entry.snoozedUntil}:${userId}`,
        }))
    } catch (error) {
      getLogger('triage').warn(
        { error, issueId: entry.issueId },
        'Triage wake-up notification failed'
      )
    }
  }
  return { due: due.length, woken }
}
