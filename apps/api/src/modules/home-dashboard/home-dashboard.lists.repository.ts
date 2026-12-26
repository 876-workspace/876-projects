import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { readSections } from '../../db/json-sections.js'
import { blockedIssueIdsSql } from '../issues/index.js'
import {
  visibility,
  type Limits,
} from './home-dashboard.closed-feed.repository.js'

/** The open-Issue list and the personal list both look at this many Issues. */
export const HOME_ISSUE_LIMIT = 100
const HOME_PROJECT_READ_LIMIT = 100

export type HomeIssueRead = Pick<
  Limits,
  'readableProjectIds' | 'readableTeamIds' | 'allowUnassignedWorkspace'
> & {
  /** `none` for unassigned Issues; absent for every open Issue. */
  assignee?: string
  dueBefore: number
}

export type HomeProjectRead = {
  memberUserId?: string
  memberMembershipId?: string
  excludeIds: readonly string[]
}

export type HomeIssueRow = {
  id: string
  identifier: string
  title: string
  status: string
  priority: string
  dueDate: number | null
  startedAt: number | null
  updatedAt: number
}

export type HomeProjectRow = {
  id: string
  key: string
  name: string
  manualIdentity: unknown
  detectedIdentity: unknown
  status: string
  targetDate: number | null
  updatedAt: number
}

export type HomeLists = {
  /** False when the organization has no open workflow state. */
  hasOpenStates: boolean
  open: { total: number; dueSoon: number }
  /** The newest `HOME_ISSUE_LIMIT + 1` of the personal list. */
  mine: { total: number; rows: HomeIssueRow[]; blockedIds: Set<string> }
  projects: HomeProjectRow[]
}

const openState = Prisma.sql`s.team_id IS NULL AND s.archived_at IS NULL
  AND s.category NOT IN ('completed', 'canceled')`

function assignedTo(row: Prisma.Sql, assignee: string | undefined) {
  if (assignee === undefined) return Prisma.sql`TRUE`
  return assignee === 'none'
    ? Prisma.sql`${row}.assignee_user_id IS NULL`
    : Prisma.sql`${row}.assignee_user_id = ${assignee}`
}

function issueSections(tenantId: string, input: HomeIssueRead) {
  return {
    states: Prisma.sql`SELECT 1 AS found FROM projects_workflow_states s
      WHERE s.tenant_id = ${tenantId} AND ${openState} LIMIT 1`,
    totals: Prisma.sql`SELECT (SELECT COUNT(*) FROM open)::int AS open,
      (SELECT COUNT(*) FROM open o
        WHERE ${assignedTo(Prisma.sql`o`, input.assignee)})::int AS mine,
      (SELECT COUNT(*) FROM (
        SELECT due_date FROM open ORDER BY updated_at DESC, id DESC
        LIMIT ${HOME_ISSUE_LIMIT}
      ) newest WHERE due_date <= ${BigInt(input.dueBefore)})::int AS "dueSoon"`,
    // One more than shown: the priority order is applied before the cut.
    mine: Prisma.sql`SELECT o.id, o.identifier, o.title, o.status, o.priority,
        o.due_date AS "dueDate", o.started_at AS "startedAt",
        o.updated_at AS "updatedAt"
      FROM open o WHERE ${assignedTo(Prisma.sql`o`, input.assignee)}
      ORDER BY o.updated_at DESC, o.id DESC LIMIT ${HOME_ISSUE_LIMIT + 1}`,
    blocked: blockedIssueIdsSql(
      tenantId,
      Prisma.sql`s.deleted_at IS NULL AND s.archived_at IS NULL
        AND ${assignedTo(Prisma.sql`s`, input.assignee)}`
    ),
  }
}

/** Mirrors projects.repository.buildWhereClause for this list. */
function projectSection(tenantId: string, input: HomeProjectRead) {
  const person = []
  if (input.memberUserId)
    person.push(Prisma.sql`m.user_id = ${input.memberUserId}`)
  if (input.memberMembershipId)
    person.push(Prisma.sql`m.membership_id = ${input.memberMembershipId}`)
  const member = person.length
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM projects_project_members m
        WHERE m.tenant_id = ${tenantId} AND m.project_id = pr.id
          AND (${Prisma.join(person, ' OR ')}))`
    : Prisma.empty
  const hidden = input.excludeIds.length
    ? Prisma.sql`AND pr.id NOT IN (${Prisma.join([...input.excludeIds])})`
    : Prisma.empty
  return Prisma.sql`SELECT pr.id, pr.key, pr.name,
      pr.manual_identity AS "manualIdentity",
      pr.detected_identity AS "detectedIdentity", pr.status,
      pr.target_date AS "targetDate", pr.updated_at AS "updatedAt"
    FROM projects_projects pr
    WHERE pr.tenant_id = ${tenantId} AND pr.archived_at IS NULL ${member} ${hidden}
    ORDER BY pr.created_at DESC LIMIT ${HOME_PROJECT_READ_LIMIT}`
}

type Sections = {
  states: { found: number }
  totals: { open: number; mine: number; dueSoon: number }
  mine: HomeIssueRow
  blocked: { id: string }
  projects: HomeProjectRow
}

/**
 * The Issue lists and the Project rows of Home in one statement, with only the
 * columns the answer shows. A part that is null is not read.
 */
export async function readHomeLists(
  tenantId: string,
  issues: HomeIssueRead | null,
  projects: HomeProjectRead | null
): Promise<HomeLists> {
  const queries = {
    ...(issues ? issueSections(tenantId, issues) : {}),
    ...(projects ? { projects: projectSection(tenantId, projects) } : {}),
  }
  const common = issues
    ? Prisma.sql`WITH open AS (
        SELECT i.id, i.identifier, i.title, i.status, i.priority, i.due_date,
          i.started_at, i.updated_at, i.assignee_user_id
        FROM projects_issues i
        JOIN projects_workflow_states s
          ON s.tenant_id = i.tenant_id AND s.id = i.workflow_state_id
        WHERE i.tenant_id = ${tenantId} AND i.deleted_at IS NULL
          AND i.archived_at IS NULL AND ${openState} ${visibility(issues)}
      )`
    : Prisma.empty
  const rows = (
    Object.keys(queries).length
      ? await readSections<Sections>(prisma, queries as never, common)
      : {}
  ) as Partial<{ [Name in keyof Sections]: Sections[Name][] }>
  return {
    hasOpenStates: !issues || Boolean(rows.states?.length),
    open: {
      total: rows.totals?.[0]?.open ?? 0,
      dueSoon: rows.totals?.[0]?.dueSoon ?? 0,
    },
    mine: {
      total: rows.totals?.[0]?.mine ?? 0,
      rows: rows.mine ?? [],
      blockedIds: new Set((rows.blocked ?? []).map((row) => row.id)),
    },
    projects: rows.projects ?? [],
  }
}
