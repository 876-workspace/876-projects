import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { CompletedScope, RecentlyCompleted } from '@876/projects/contracts'

export const CLOSED_WINDOW_SECONDS = 86400
const MAX_CLOSED_ISSUES = 200

type Limits = {
  tenantId: string
  now: number
  scope: CompletedScope
  userId?: string | null
  membershipId?: string | null
  readableProjectIds?: readonly string[]
  readableTeamIds?: readonly string[]
  allowUnassignedWorkspace?: boolean
}

export type ClosedFeedRow = {
  id: string
  identifier: string
  title: string
  completedAt: number
  project: RecentlyCompleted['rows'][number]['project']
  personId: string | null
  launchModelKey?: string | null
  modelKey: string | null
  canonicalModelKey: string | null
  rawModelIdentifier: string | null
  harnessKey: string | null
}

export type ClosedFeedData = {
  counts: RecentlyCompleted['counts']
  issues: ClosedFeedRow[]
}

function membership(column: Prisma.Sql, values: readonly string[]) {
  return values.length
    ? Prisma.sql`${column} IN (${Prisma.join([...values])})`
    : Prisma.sql`FALSE`
}

/** Mirrors issues.repository.buildWhereClause for tenant, readable project/team and live rows. */
function visibility(input: Limits) {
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
  if (input.scope === 'mine') {
    constraints.push(
      input.userId
        ? Prisma.sql`i.assignee_user_id = ${input.userId}`
        : Prisma.sql`FALSE`
    )
  }
  if (input.scope === 'projects') {
    const member = []
    if (input.userId) member.push(Prisma.sql`m.user_id = ${input.userId}`)
    if (input.membershipId)
      member.push(Prisma.sql`m.membership_id = ${input.membershipId}`)
    constraints.push(
      member.length
        ? Prisma.sql`EXISTS (
      SELECT 1 FROM projects_project_members m
      WHERE m.tenant_id = i.tenant_id AND m.project_id = i.project_id
        AND (${Prisma.join(member, ' OR ')})
    )`
        : Prisma.sql`FALSE`
    )
  }
  return constraints.length
    ? Prisma.sql`AND ${Prisma.join(constraints, ' AND ')}`
    : Prisma.empty
}

function closerProjection(input: Prisma.Sql) {
  return Prisma.sql`
    SELECT i.*, CASE WHEN ev.actor_type = 'user' THEN COALESCE(ev.actor_id, ev.actor_user_id) END AS person_id,
      (ev.actor_type = 'agent' OR e.id IS NOT NULL) IS TRUE AS closed_by_agent,
      e.model_key, e.canonical_model_key, e.raw_model_identifier, e.harness_key,
      launch.resolved_model AS launch_model_key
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
      SELECT x.id, x.model_key, x.canonical_model_key, x.raw_model_identifier, x.harness_key
      FROM projects_executions x
      WHERE x.tenant_id = i.tenant_id AND (
        (ev.actor_type <> 'user' AND x.id = ev.actor_id)
        OR (ev.actor_type = 'system' AND ev.actor_id = 'run-finalize'
          AND x.status = 'completed' AND x.finished_at <= i.completed_at
          AND (x.assigned_issue_id = i.id OR (x.assigned_issue_id IS NULL AND EXISTS (
            SELECT 1 FROM projects_runs r
            WHERE r.tenant_id = x.tenant_id AND r.id = x.run_id AND r.issue_id = i.id
          )))
        )
      )
      ORDER BY (x.id = ev.actor_id) DESC, x.finished_at DESC NULLS LAST, x.id DESC
      LIMIT 1
    ) e ON TRUE
    LEFT JOIN projects_execution_launch_provenance launch
      ON launch.tenant_id = i.tenant_id AND launch.execution_id = e.id
  `
}

/** One SQL snapshot: the count branch is independent of the 200-row preview. */
export async function readClosedFeed(input: Limits): Promise<ClosedFeedData> {
  const [data] = await prisma.$queryRaw<ClosedFeedData[]>(Prisma.sql`
    WITH eligible AS NOT MATERIALIZED (
      SELECT i.id, i.tenant_id, i.identifier, i.title, i.completed_at, i.project_id
      FROM projects_issues i
      JOIN projects_workflow_states s ON s.tenant_id = i.tenant_id AND s.id = i.workflow_state_id
      WHERE i.tenant_id = ${input.tenantId} AND i.deleted_at IS NULL AND i.archived_at IS NULL
        AND i.completed_at IS NOT NULL AND i.completed_at <= ${BigInt(input.now)}
        AND s.category = 'completed' ${visibility(input)}
    ), recent AS (
      SELECT * FROM eligible ORDER BY completed_at DESC, id DESC LIMIT ${MAX_CLOSED_ISSUES}
    ), day AS (
      SELECT * FROM eligible WHERE completed_at >= ${BigInt(input.now - CLOSED_WINDOW_SECONDS)}
    ), counted AS (
      SELECT jsonb_build_object(
        'total', COUNT(*), 'agents', COUNT(*) FILTER (WHERE closed_by_agent),
        'people', COUNT(*) FILTER (WHERE person_id IS NOT NULL)
      ) AS counts FROM (${closerProjection(Prisma.sql`day`)}) attributed
    )
    SELECT counts, COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'identifier', a.identifier, 'title', a.title, 'completedAt', a.completed_at,
        'project', CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name) END,
        'personId', a.person_id, 'modelKey', a.model_key, 'launchModelKey', a.launch_model_key, 'canonicalModelKey', a.canonical_model_key,
        'rawModelIdentifier', a.raw_model_identifier, 'harnessKey', a.harness_key
      ) ORDER BY a.completed_at DESC, a.id DESC)
      FROM (${closerProjection(Prisma.sql`recent`)}) a
      LEFT JOIN projects_projects p ON p.tenant_id = a.tenant_id AND p.id = a.project_id
    ), '[]'::jsonb) AS issues FROM counted
  `)
  if (!data) throw new Error('Closed issue aggregate returned no snapshot.')
  return data
}
