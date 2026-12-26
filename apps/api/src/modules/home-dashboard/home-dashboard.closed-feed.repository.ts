import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { CompletedScope, RecentlyCompleted } from '@876/projects/contracts'

export const CLOSED_WINDOW_SECONDS = 86400
/** Used when a day is too quiet to fill the card. */
export const QUIET_WINDOW_SECONDS = 604800

export type Limits = {
  tenantId: string
  now: number
  scope: CompletedScope
  userId?: string | null
  membershipId?: string | null
  readableProjectIds?: readonly string[]
  readableTeamIds?: readonly string[]
  /** Teams the viewer belongs to; they widen "For you" and "My projects". */
  memberTeamIds?: readonly string[]
  allowUnassignedWorkspace?: boolean
  /** How far back to read; 24 hours unless given. */
  windowSeconds?: RecentlyCompleted['windowSeconds']
}

type Rollup = Extract<RecentlyCompleted['rows'][number], { type: 'rollup' }>

/** Identity columns are returned raw; the service resolves them. */
export type ClosedFeedProject = {
  id: string
  key: string
  name: string
  manualIdentity: unknown
  detectedIdentity: unknown
}

export type ClosedFeedRow = {
  id: string
  identifier: string
  title: string
  completedAt: number
  project: ClosedFeedProject | null
  goal: Rollup['goal']
  team: RecentlyCompleted['rows'][number]['attribution']['team']
  personId: string | null
  runCreatedByUserId: string | null
  launchModelKey?: string | null
  modelKey: string | null
  canonicalModelKey: string | null
  rawModelIdentifier: string | null
  harnessKey: string | null
  closedByAgent?: boolean
}

export type ClosedFeedData = {
  counts: Pick<RecentlyCompleted['counts'], 'issues' | 'agents' | 'people'>
  issues: ClosedFeedRow[]
}

export function membership(column: Prisma.Sql, values: readonly string[]) {
  return values.length
    ? Prisma.sql`${column} IN (${Prisma.join([...values])})`
    : Prisma.sql`FALSE`
}

/** Mirrors issues.repository.buildWhereClause for tenant, readable project/team and live rows. */
export function visibility(
  input: Pick<
    Limits,
    'readableProjectIds' | 'readableTeamIds' | 'allowUnassignedWorkspace'
  >
) {
  const teamMatch = membership(
    Prisma.sql`i.team_id`,
    input.readableTeamIds ?? []
  )
  const projectMatch = membership(
    Prisma.sql`i.project_id`,
    input.readableProjectIds ?? []
  )
  const constraints = []
  if (input.readableProjectIds !== undefined) {
    const workspace =
      input.allowUnassignedWorkspace !== false
        ? Prisma.sql`i.project_id IS NULL`
        : Prisma.sql`i.project_id IS NULL AND ${teamMatch}`
    constraints.push(Prisma.sql`(${projectMatch} OR (${workspace}))`)
  }
  if (input.readableTeamIds !== undefined) {
    constraints.push(
      input.readableProjectIds === undefined
        ? teamMatch
        : Prisma.sql`(i.team_id IS NULL OR ${teamMatch})`
    )
  }
  return constraints.length
    ? Prisma.sql`AND ${Prisma.join(constraints, ' AND ')}`
    : Prisma.empty
}

/** Assigned to the viewer, closed by them, or closed from a Run they started. */
export function mine({ userId }: Limits) {
  return userId
    ? Prisma.sql`(a.assignee_user_id = ${userId} OR a.person_id = ${userId}
        OR a.run_created_by_user_id = ${userId})`
    : Prisma.sql`FALSE`
}

/**
 * Projects the viewer is on, directly or through a member Team. `row` names a
 * relation with `tenant_id` and `project_id`.
 */
export function myProjects(input: Limits, row = Prisma.sql`a`) {
  const member = []
  if (input.userId) member.push(Prisma.sql`m.user_id = ${input.userId}`)
  if (input.membershipId)
    member.push(Prisma.sql`m.membership_id = ${input.membershipId}`)
  const direct = member.length
    ? Prisma.sql`EXISTS (
      SELECT 1 FROM projects_project_members m
      WHERE m.tenant_id = ${row}.tenant_id AND m.project_id = ${row}.project_id
        AND (${Prisma.join(member, ' OR ')})
    )`
    : Prisma.sql`FALSE`
  if (!input.memberTeamIds?.length) return direct
  return Prisma.sql`(${direct} OR EXISTS (
      SELECT 1 FROM projects_project_teams t
      WHERE t.tenant_id = ${row}.tenant_id AND t.project_id = ${row}.project_id
        AND ${membership(Prisma.sql`t.team_id`, input.memberTeamIds)}
    ))`
}

/**
 * The chosen view, over attributed rows: "Mine" needs the closer and the Run.
 * It only narrows what `visibility` already allowed.
 */
function viewFilter(input: Limits) {
  const { scope } = input
  if (scope === 'everyone') return Prisma.empty
  if (scope === 'mine') return Prisma.sql`WHERE ${mine(input)}`
  if (scope === 'projects') return Prisma.sql`WHERE ${myProjects(input)}`
  if (scope === 'for-you')
    return Prisma.sql`WHERE (${mine(input)}
      OR ${membership(Prisma.sql`a.team_id`, input.memberTeamIds ?? [])}
      OR ${myProjects(input)})`
  return Prisma.sql`WHERE a.team_id = ${scope.slice('team:'.length)}`
}

export function closerProjection(input: Prisma.Sql) {
  return Prisma.sql`
    SELECT i.*, CASE WHEN ev.actor_type = 'user' THEN COALESCE(ev.actor_id, ev.actor_user_id) END AS person_id,
      (ev.actor_type = 'agent' OR e.id IS NOT NULL) IS TRUE AS closed_by_agent,
      e.model_key, e.canonical_model_key, e.raw_model_identifier, e.harness_key,
      launch.resolved_model AS launch_model_key,
      run.created_by_user_id AS run_created_by_user_id
    FROM ${input} i
    LEFT JOIN LATERAL (
      SELECT a.actor_id, a.actor_type, a.actor_user_id
      FROM projects_issue_events a
      WHERE a.tenant_id = i.tenant_id AND a.issue_id = i.id
        AND a.type = 'closed' AND a.created_at <= i.completed_at
      ORDER BY a.created_at DESC, a.ordinal DESC
      LIMIT 1
    ) ev ON TRUE
    LEFT JOIN LATERAL (
      -- Three lookups, each by its own index. As one condition joined by OR,
      -- every close rechecks all executions without an issue.
      SELECT c.id
      FROM (
        SELECT 0 AS step, x.id, x.finished_at
        FROM projects_executions x
        WHERE ev.actor_type <> 'user'
          AND x.tenant_id = i.tenant_id AND x.id = ev.actor_id
        UNION ALL
        SELECT 1, x.id, x.finished_at
        FROM projects_executions x
        WHERE ev.actor_type = 'system' AND ev.actor_id = 'run-finalize'
          AND x.tenant_id = i.tenant_id AND x.assigned_issue_id = i.id
          AND x.status = 'completed' AND x.finished_at <= i.completed_at
        UNION ALL
        SELECT 1, x.id, x.finished_at
        FROM projects_runs r
        JOIN projects_executions x ON x.tenant_id = r.tenant_id AND x.run_id = r.id
        WHERE ev.actor_type = 'system' AND ev.actor_id = 'run-finalize'
          AND r.tenant_id = i.tenant_id AND r.issue_id = i.id
          AND x.assigned_issue_id IS NULL
          AND x.status = 'completed' AND x.finished_at <= i.completed_at
      ) c
      ORDER BY c.step, c.finished_at DESC NULLS LAST, c.id DESC
      LIMIT 1
    ) matched ON TRUE
    LEFT JOIN LATERAL (
      -- A finalize close whose agent worked under another assignment: the
      -- issue's own newest agent event names the execution.
      SELECT x.id
      FROM projects_issue_events a
      JOIN projects_executions x ON x.tenant_id = a.tenant_id AND x.id = a.actor_id
      WHERE matched.id IS NULL
        AND ev.actor_type = 'system' AND ev.actor_id = 'run-finalize'
        AND a.tenant_id = i.tenant_id AND a.issue_id = i.id
        AND a.actor_type = 'agent' AND a.created_at <= i.completed_at
      ORDER BY a.created_at DESC, a.ordinal DESC
      LIMIT 1
    ) fallback ON TRUE
    LEFT JOIN projects_executions e
      ON e.tenant_id = i.tenant_id AND e.id = COALESCE(matched.id, fallback.id)
    LEFT JOIN projects_runs run
      ON run.tenant_id = i.tenant_id AND run.id = e.run_id
    LEFT JOIN projects_execution_launch_provenance launch
      ON launch.tenant_id = i.tenant_id AND launch.execution_id = e.id
  `
}

/** The project joined as `p`, with the identity columns returned raw. */
export const projectJson = Prisma.sql`CASE WHEN p.id IS NOT NULL THEN jsonb_build_object(
  'id', p.id, 'key', p.key, 'name', p.name,
  'manualIdentity', p.manual_identity, 'detectedIdentity', p.detected_identity
) END`

/** The team joined as `t`. */
export const teamJson = Prisma.sql`CASE WHEN t.id IS NOT NULL THEN jsonb_build_object(
  'id', t.id, 'name', t.name, 'icon', t.icon, 'color', t.color
) END`

/** Who and what closed the attributed issue `a`, as `jsonb_build_object` pairs. */
export const closeFields = Prisma.sql`'runCreatedByUserId', a.run_created_by_user_id,
  'personId', a.person_id, 'modelKey', a.model_key, 'launchModelKey', a.launch_model_key,
  'canonicalModelKey', a.canonical_model_key,
  'rawModelIdentifier', a.raw_model_identifier, 'harnessKey', a.harness_key`

/** One SQL snapshot: counts and rows read the same attributed closes. */
export async function readClosedFeed(input: Limits): Promise<ClosedFeedData> {
  const [data] = await prisma.$queryRaw<ClosedFeedData[]>(Prisma.sql`
    WITH eligible AS NOT MATERIALIZED (
      SELECT i.id, i.tenant_id, i.identifier, i.title, i.completed_at, i.project_id,
        i.goal_id, i.team_id, i.assignee_user_id
      FROM projects_issues i
      JOIN projects_workflow_states s ON s.tenant_id = i.tenant_id AND s.id = i.workflow_state_id
      WHERE i.tenant_id = ${input.tenantId} AND i.deleted_at IS NULL AND i.archived_at IS NULL
        AND i.completed_at IS NOT NULL AND i.completed_at <= ${BigInt(input.now)}
        AND s.category = 'completed' ${visibility(input)}
    ), windowed AS (
      SELECT * FROM eligible WHERE completed_at > ${BigInt(input.now - (input.windowSeconds ?? CLOSED_WINDOW_SECONDS))}
    ), attributed AS (
      SELECT a.* FROM (${closerProjection(Prisma.sql`windowed`)}) a ${viewFilter(input)}
    ), counted AS (
      SELECT jsonb_build_object(
        'issues', COUNT(*), 'agents', COUNT(*) FILTER (WHERE closed_by_agent),
        'people', COUNT(*) FILTER (WHERE person_id IS NOT NULL)
      ) AS counts FROM attributed
    )
    SELECT counts, COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'identifier', a.identifier, 'title', a.title, 'completedAt', a.completed_at,
        'project', ${projectJson},
        'goal', CASE WHEN g.id IS NOT NULL THEN jsonb_build_object('id', g.id, 'key', g.key, 'name', g.name) END,
        'team', ${teamJson},
        'closedByAgent', a.closed_by_agent,
        ${closeFields}
      ) ORDER BY a.completed_at DESC, a.id DESC)
      FROM attributed a
      LEFT JOIN projects_projects p ON p.tenant_id = a.tenant_id AND p.id = a.project_id
      -- A goal is named only inside the project the viewer's issue belongs to.
      LEFT JOIN projects_goals g ON g.tenant_id = a.tenant_id AND g.id = a.goal_id
        AND g.project_id = a.project_id AND g.deleted_at IS NULL
      LEFT JOIN projects_teams t ON t.tenant_id = a.tenant_id AND t.id = a.team_id
    ), '[]'::jsonb) AS issues FROM counted
  `)
  if (!data) throw new Error('Closed issue aggregate returned no snapshot.')
  return data
}
