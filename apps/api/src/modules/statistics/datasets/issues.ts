import { Prisma } from '../../../db/generated/prisma/client.js'
import { prisma } from '../../../db/index.js'
import type { CalcInput, ReadAccess } from '../statistics.types.js'

/**
 * The Issue records behind both metrics and reports. A metric counts the rows
 * of a source and a report lists them, so the two cannot disagree.
 */

export type DatasetInput = Pick<
  CalcInput,
  'tenantId' | 'scope' | 'access' | 'now' | 'window'
>

/** Workflow categories that count as open work. */
export const OPEN_CATEGORIES = ['backlog', 'unstarted', 'started'] as const
export const WEEK_SECONDS = 7 * 24 * 60 * 60

export type IssuePredicate =
  | 'all'
  | 'open'
  | 'in-progress'
  | 'blocked'
  | 'overdue'
  | 'due-soon'
  | 'unassigned'
  | 'unestimated'
  | 'created'
  | 'completed'

export const and = (conditions: readonly Prisma.Sql[]) =>
  Prisma.join(conditions as Prisma.Sql[], ' AND ')

export function issueAccess(access: ReadAccess | null): Prisma.Sql[] {
  if (!access) return []
  const projectIds = [...access.projectIds]
  const workspace = access.allowShared
    ? Prisma.sql`i.project_id IS NULL`
    : access.teamIds !== undefined
      ? Prisma.sql`(i.project_id IS NULL AND i.team_id = ANY(${[...access.teamIds]}::text[]))`
      : Prisma.sql`FALSE`
  const conditions = [
    Prisma.sql`(i.project_id = ANY(${projectIds}::text[]) OR ${workspace})`,
  ]
  if (access.teamIds !== undefined)
    conditions.push(
      Prisma.sql`(i.team_id IS NULL OR i.team_id = ANY(${[...access.teamIds]}::text[]))`
    )
  return conditions
}

export function issueScope(scope: DatasetInput['scope']): Prisma.Sql[] {
  switch (scope.type) {
    case 'organization':
      return []
    case 'project':
      return [Prisma.sql`i.project_id = ${scope.id}`]
    case 'goal':
      return [Prisma.sql`i.goal_id = ${scope.id}`]
    case 'team':
      return [Prisma.sql`i.team_id = ${scope.id}`]
    case 'user':
      return [Prisma.sql`i.assignee_user_id = ${scope.id}`]
  }
}

const openCategory = Prisma.sql`ws.category = ANY(${[...OPEN_CATEGORIES]}::text[])`

function issuePredicate(
  predicate: IssuePredicate,
  input: DatasetInput
): { conditions: Prisma.Sql[]; dateColumn: Prisma.Sql | null } {
  const now = input.now
  switch (predicate) {
    case 'all':
      return { conditions: [], dateColumn: null }
    case 'open':
      return { conditions: [openCategory], dateColumn: null }
    case 'in-progress':
      return {
        conditions: [Prisma.sql`ws.category = 'started'`],
        dateColumn: null,
      }
    case 'blocked':
      // A "blocks" relation points from the blocker (source) to the blocked Issue (target).
      // A dependency points from the predecessor to the successor; the successor is blocked.
      return {
        conditions: [
          openCategory,
          Prisma.sql`(
            EXISTS (
              SELECT 1
              FROM projects_issue_relations r
              JOIN projects_issues blocker
                ON blocker.id = r.source_issue_id AND blocker.tenant_id = r.tenant_id
              JOIN projects_workflow_states blocker_state
                ON blocker_state.id = blocker.workflow_state_id
                AND blocker_state.tenant_id = blocker.tenant_id
              WHERE r.tenant_id = i.tenant_id
                AND r.target_issue_id = i.id
                AND r.type = 'blocks'
                AND blocker.deleted_at IS NULL
                AND blocker_state.category = ANY(${[...OPEN_CATEGORIES]}::text[])
            )
            OR EXISTS (
              SELECT 1
              FROM projects_issue_dependencies d
              JOIN projects_issues predecessor
                ON predecessor.id = d.predecessor_issue_id AND predecessor.tenant_id = d.tenant_id
              JOIN projects_workflow_states predecessor_state
                ON predecessor_state.id = predecessor.workflow_state_id
                AND predecessor_state.tenant_id = predecessor.tenant_id
              WHERE d.tenant_id = i.tenant_id
                AND d.successor_issue_id = i.id
                AND predecessor.deleted_at IS NULL
                AND predecessor_state.category = ANY(${[...OPEN_CATEGORIES]}::text[])
            )
          )`,
        ],
        dateColumn: null,
      }
    case 'overdue':
      return {
        conditions: [
          openCategory,
          Prisma.sql`i.due_date IS NOT NULL AND i.due_date < ${now}::bigint`,
        ],
        dateColumn: null,
      }
    case 'due-soon':
      return {
        conditions: [
          openCategory,
          Prisma.sql`i.due_date >= ${now}::bigint AND i.due_date < ${now + WEEK_SECONDS}::bigint`,
        ],
        dateColumn: null,
      }
    case 'unassigned':
      return {
        conditions: [openCategory, Prisma.sql`i.assignee_user_id IS NULL`],
        dateColumn: null,
      }
    case 'unestimated':
      return {
        conditions: [openCategory, Prisma.sql`i.estimate IS NULL`],
        dateColumn: null,
      }
    case 'created':
      return { conditions: [], dateColumn: Prisma.raw('i.created_at') }
    case 'completed':
      return {
        conditions: [Prisma.sql`ws.category = 'completed'`],
        dateColumn: Prisma.raw('i.completed_at'),
      }
  }
}

function withWindow(
  conditions: Prisma.Sql[],
  dateColumn: Prisma.Sql | null,
  input: DatasetInput
): Prisma.Sql[] {
  if (!dateColumn) return conditions
  if (!input.window) throw new Error('A flow metric needs a window.')
  return [
    ...conditions,
    Prisma.sql`${dateColumn} >= ${input.window.from}::bigint AND ${dateColumn} < ${input.window.to}::bigint`,
  ]
}

/** The `FROM … WHERE …` of one Issue predicate, aliased `i` with state `ws`. */
export function issueSource(
  input: DatasetInput,
  predicate: IssuePredicate,
  extra: readonly Prisma.Sql[] = []
) {
  const { conditions, dateColumn } = issuePredicate(predicate, input)
  const where = and([
    Prisma.sql`i.tenant_id = ${input.tenantId}`,
    Prisma.sql`i.deleted_at IS NULL`,
    Prisma.sql`i.archived_at IS NULL`,
    ...issueScope(input.scope),
    ...issueAccess(input.access),
    ...extra,
    ...withWindow(conditions, dateColumn, input),
  ])
  const from = Prisma.sql`
    FROM projects_issues i
    JOIN projects_workflow_states ws
      ON ws.id = i.workflow_state_id AND ws.tenant_id = i.tenant_id
    WHERE ${where}`

  return { from, dateColumn }
}

export type IssueRecord = {
  id: string
  identifier: string
  title: string
  projectId: string | null
  projectName: string | null
  status: string
  category: string
  typeKey: string
  priority: string
  assigneeUserId: string | null
  goalId: string | null
  estimate: number | null
  dueDate: number | null
  createdAt: number
  startedAt: number | null
  completedAt: number | null
}

const ISSUE_COLUMNS = Prisma.raw(`
  i.id, i.identifier, i.title, i.project_id AS "projectId",
  (SELECT p.name FROM projects_projects p
    WHERE p.id = i.project_id AND p.tenant_id = i.tenant_id) AS "projectName",
  i.status, ws.category, i.type_key AS "typeKey", i.priority,
  i.assignee_user_id AS "assigneeUserId", i.goal_id AS "goalId", i.estimate,
  i.due_date AS "dueDate", i.created_at AS "createdAt",
  i.started_at AS "startedAt", i.completed_at AS "completedAt"`)

const seconds = (value: unknown) =>
  value === null || value === undefined ? null : Number(value)

/** Normalizes the `bigint` timestamps a raw query returns. */
export function toIssueRecord(row: IssueRecord): IssueRecord {
  return {
    ...row,
    dueDate: seconds(row.dueDate),
    createdAt: Number(row.createdAt),
    startedAt: seconds(row.startedAt),
    completedAt: seconds(row.completedAt),
  }
}

export function issueRecordsSql(
  input: DatasetInput,
  predicate: IssuePredicate,
  extra: readonly Prisma.Sql[] = []
) {
  const { from } = issueSource(input, predicate, extra)
  return Prisma.sql`SELECT ${ISSUE_COLUMNS} ${from} ORDER BY i.id`
}

/** The Issues one predicate selects: the rows a metric of that predicate counts. */
export async function listIssueRecords(
  input: DatasetInput,
  predicate: IssuePredicate,
  extra: readonly Prisma.Sql[] = []
): Promise<IssueRecord[]> {
  const found = await prisma.$queryRaw<IssueRecord[]>(
    issueRecordsSql(input, predicate, extra)
  )
  return found.map(toIssueRecord)
}

export const inProjects = (projectIds: readonly string[]) =>
  Prisma.sql`i.project_id = ANY(${[...projectIds]}::text[])`

export const inGoals = (goalIds: readonly string[]) =>
  Prisma.sql`i.goal_id = ANY(${[...goalIds]}::text[])`

export type IssueBlocker = {
  issueId: string
  identifier: string
  /** False when the caller may not read the blocking Issue. */
  readable: boolean
}

/** The open blocking Issues and predecessors of the given Issues. */
export async function listIssueBlockers(
  input: Pick<DatasetInput, 'tenantId' | 'access'>,
  issueIds: readonly string[]
): Promise<IssueBlocker[]> {
  if (issueIds.length === 0) return []
  // The blocking Issue is aliased `i` so the shared access conditions apply.
  const readable = input.access
    ? and(issueAccess(input.access))
    : Prisma.sql`TRUE`
  const open = [...OPEN_CATEGORIES]
  const ids = [...issueIds]

  return prisma.$queryRaw<IssueBlocker[]>(Prisma.sql`
    SELECT r.target_issue_id AS "issueId", i.identifier, (${readable}) AS readable
    FROM projects_issue_relations r
    JOIN projects_issues i
      ON i.id = r.source_issue_id AND i.tenant_id = r.tenant_id
    JOIN projects_workflow_states s
      ON s.id = i.workflow_state_id AND s.tenant_id = i.tenant_id
    WHERE r.tenant_id = ${input.tenantId} AND r.type = 'blocks'
      AND r.target_issue_id = ANY(${ids}::text[])
      AND i.deleted_at IS NULL AND s.category = ANY(${open}::text[])
    UNION
    SELECT d.successor_issue_id AS "issueId", i.identifier, (${readable}) AS readable
    FROM projects_issue_dependencies d
    JOIN projects_issues i
      ON i.id = d.predecessor_issue_id AND i.tenant_id = d.tenant_id
    JOIN projects_workflow_states s
      ON s.id = i.workflow_state_id AND s.tenant_id = i.tenant_id
    WHERE d.tenant_id = ${input.tenantId}
      AND d.successor_issue_id = ANY(${ids}::text[])
      AND i.deleted_at IS NULL AND s.category = ANY(${open}::text[])
    ORDER BY "issueId", identifier`)
}
