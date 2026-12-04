import { Prisma } from '../../../db/generated/prisma/client.js'
import { prisma } from '../../../db/index.js'
import { MetricUnavailableError, type CalcInput } from '../statistics.types.js'
import {
  and,
  issueAccess,
  type DatasetInput,
  type IssueRecord,
} from './issues.js'

/** Recorded Issue history, read by flow metrics and history reports. */

export function windowOf(input: Pick<CalcInput, 'window'>) {
  if (!input.window) throw new Error('A flow metric needs a window.')
  return input.window
}

export const inWindow = (
  input: Pick<CalcInput, 'window'>,
  column: Prisma.Sql
) => {
  const { from, to } = windowOf(input)
  return Prisma.sql`${column} >= ${from}::bigint AND ${column} < ${to}::bigint`
}

const utcDate = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 10)

/** The tenant's earliest recorded Issue event, or `null` when it has none. */
export async function earliestEventAt(
  tenantId: string
): Promise<number | null> {
  const [found] = await prisma.$queryRaw<{ at: bigint | number | null }[]>(
    Prisma.sql`SELECT min(created_at) AS at FROM projects_issue_events WHERE tenant_id = ${tenantId}`
  )
  return found?.at === null || found?.at === undefined ? null : Number(found.at)
}

/** Flow metrics read recorded history, so they refuse a window that starts before it. */
export function assertHistory(
  earliest: number | null,
  window: { from: number }
): void {
  if (earliest === null)
    throw new MetricUnavailableError(
      'metrics/no-history',
      'No history has been recorded yet.'
    )
  if (window.from < earliest)
    throw new MetricUnavailableError(
      'metrics/no-history',
      `History starts on ${utcDate(earliest)}`
    )
}

/** One row per Issue entering or leaving the scope: `issue_id` and `ts`. */
export function scopeChangeEntries(
  input: DatasetInput,
  direction: 'added' | 'removed'
) {
  const { scope } = input
  if (scope.type !== 'project' && scope.type !== 'goal')
    throw new MetricUnavailableError(
      'metrics/invalid-request',
      'This metric needs a project or goal scope.'
    )
  const column = Prisma.raw(
    scope.type === 'project' ? 'i.project_id' : 'i.goal_id'
  )
  const eventType =
    scope.type === 'project' ? 'project-changed' : 'goal-changed'
  const common = [
    Prisma.sql`i.tenant_id = ${input.tenantId}`,
    Prisma.sql`i.deleted_at IS NULL`,
    Prisma.sql`i.archived_at IS NULL`,
    ...issueAccess(input.access),
  ]
  const moved = Prisma.sql`
    SELECT e.issue_id, e.created_at AS ts
    FROM projects_issue_events e
    JOIN projects_issues i ON i.id = e.issue_id AND i.tenant_id = e.tenant_id
    WHERE ${and([
      ...common,
      Prisma.sql`e.tenant_id = ${input.tenantId}`,
      Prisma.sql`e.type = ${eventType}`,
      direction === 'added'
        ? Prisma.sql`e.to_value = ${scope.id}`
        : Prisma.sql`e.from_value = ${scope.id}`,
      inWindow(input, Prisma.raw('e.created_at')),
    ])}`
  const own =
    direction === 'added'
      ? Prisma.sql`
    SELECT i.id AS issue_id, i.created_at AS ts
    FROM projects_issues i
    WHERE ${and([
      ...common,
      Prisma.sql`${column} = ${scope.id}`,
      inWindow(input, Prisma.raw('i.created_at')),
    ])}`
      : Prisma.sql`
    SELECT i.id AS issue_id, i.canceled_at AS ts
    FROM projects_issues i
    JOIN projects_workflow_states ws
      ON ws.id = i.workflow_state_id AND ws.tenant_id = i.tenant_id
    WHERE ${and([
      ...common,
      Prisma.sql`${column} = ${scope.id}`,
      Prisma.sql`ws.category = 'canceled'`,
      inWindow(input, Prisma.raw('i.canceled_at')),
    ])}`
  return Prisma.sql`${own} UNION ALL ${moved}`
}

export type ScopeChangeRecord = IssueRecord & { changedAt: number }

/** The rows behind the scope-added and scope-removed metrics. */
export async function listScopeChanges(
  input: DatasetInput,
  direction: 'added' | 'removed'
): Promise<ScopeChangeRecord[]> {
  const found = await prisma.$queryRaw<ScopeChangeRecord[]>(Prisma.sql`
    SELECT i.id, i.identifier, i.title, i.project_id AS "projectId",
      (SELECT p.name FROM projects_projects p
        WHERE p.id = i.project_id AND p.tenant_id = i.tenant_id) AS "projectName",
      t.ts AS "changedAt"
    FROM (${scopeChangeEntries(input, direction)}) t
    JOIN projects_issues i
      ON i.id = t.issue_id AND i.tenant_id = ${input.tenantId}
    ORDER BY t.ts DESC, i.id`)
  return found.map((row) => ({ ...row, changedAt: Number(row.changedAt) }))
}
