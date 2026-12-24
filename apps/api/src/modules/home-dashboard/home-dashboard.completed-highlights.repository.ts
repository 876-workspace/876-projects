import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { RecentlyCompleted } from '@876/projects/contracts'
import {
  closeFields,
  closerProjection,
  membership,
  mine,
  myProjects,
  projectJson,
  teamJson,
  visibility,
  type ClosedFeedProject,
  type ClosedFeedRow,
  type Limits,
} from './home-dashboard.closed-feed.repository.js'

/** One of a goal's completed issues, with who and what closed it. */
export type GoalCloseRow = Omit<ClosedFeedRow, 'project' | 'goal' | 'team'>

export type CompletedGoalRow = {
  id: string
  key: string
  name: string
  completedAt: number
  project: ClosedFeedProject
  team: RecentlyCompleted['rows'][number]['attribution']['team']
  issues: GoalCloseRow[]
}

export type CompletedReleaseRow = {
  id: string
  name: string
  version: string
  completedAt: number
  project: ClosedFeedProject
  /** The person who released it, else who approved it. */
  personId: string | null
}

export type CompletedHighlights = {
  goals: CompletedGoalRow[]
  releases: CompletedReleaseRow[]
}

type HighlightLimits = Omit<Limits, 'windowSeconds'> & {
  windowSeconds: RecentlyCompleted['windowSeconds']
}

/** Goals and releases live in one project; only readable ones are read. */
function readableProject(column: Prisma.Sql, input: Limits) {
  return input.readableProjectIds === undefined
    ? Prisma.empty
    : Prisma.sql`AND ${membership(column, input.readableProjectIds)}`
}

/**
 * The chosen view for a goal or release. It matches through its own owner,
 * team and project, or through any of its completed issues (`attributed`).
 */
function highlightView(
  input: Limits,
  highlight: {
    row: Prisma.Sql
    issues: Prisma.Sql
    owner: Prisma.Sql
    team: Prisma.Sql | null
  }
) {
  const { scope } = input
  const issue = (condition: Prisma.Sql) =>
    Prisma.sql`EXISTS (SELECT 1 FROM attributed a
      WHERE ${highlight.issues} AND ${condition})`
  const inTeams = (teamIds: readonly string[]) =>
    highlight.team
      ? Prisma.sql`(${membership(highlight.team, teamIds)}
          OR ${issue(membership(Prisma.sql`a.team_id`, teamIds))})`
      : issue(membership(Prisma.sql`a.team_id`, teamIds))
  const isMine = input.userId
    ? Prisma.sql`(${highlight.owner} = ${input.userId} OR ${issue(mine(input))})`
    : Prisma.sql`FALSE`

  if (scope === 'everyone') return Prisma.empty
  if (scope === 'mine') return Prisma.sql`AND ${isMine}`
  if (scope === 'projects')
    return Prisma.sql`AND ${myProjects(input, highlight.row)}`
  if (scope === 'for-you')
    return Prisma.sql`AND (${isMine}
      OR ${inTeams(input.memberTeamIds ?? [])}
      OR ${myProjects(input, highlight.row)})`
  return Prisma.sql`AND ${inTeams([scope.slice('team:'.length)])}`
}

/** A record's completed issues the viewer can read, with their closers. */
function issueCtes(input: Limits, match: Prisma.Sql) {
  return Prisma.sql`
    eligible AS NOT MATERIALIZED (
      SELECT i.id, i.tenant_id, i.title, i.identifier, i.completed_at, i.project_id,
        i.goal_id, i.release_id, i.team_id, i.assignee_user_id
      FROM projects_issues i
      JOIN projects_workflow_states s ON s.tenant_id = i.tenant_id AND s.id = i.workflow_state_id
      JOIN found h ON h.tenant_id = i.tenant_id AND ${match}
      WHERE i.tenant_id = ${input.tenantId} AND i.deleted_at IS NULL AND i.archived_at IS NULL
        AND i.completed_at IS NOT NULL AND i.completed_at <= ${BigInt(input.now)}
        AND s.category = 'completed' ${visibility(input)}
    ), attributed AS (${closerProjection(Prisma.sql`eligible`)})`
}

async function readCompletedGoals(
  input: HighlightLimits
): Promise<CompletedGoalRow[]> {
  const teamReadable =
    input.readableTeamIds === undefined
      ? Prisma.empty
      : Prisma.sql`AND ${membership(Prisma.sql`t.id`, input.readableTeamIds)}`
  return prisma.$queryRaw<CompletedGoalRow[]>(Prisma.sql`
    WITH found AS (
      SELECT g.id, g.tenant_id, g.project_id, g.key, g.name, g.team_id,
        g.owner_user_id, g.completed_at
      FROM projects_goals g
      WHERE g.tenant_id = ${input.tenantId} AND g.status = 'completed' AND g.deleted_at IS NULL
        AND g.completed_at > ${BigInt(input.now - input.windowSeconds)}
        AND g.completed_at <= ${BigInt(input.now)}
        ${readableProject(Prisma.sql`g.project_id`, input)}
    ), ${issueCtes(input, Prisma.sql`h.id = i.goal_id AND h.project_id = i.project_id`)}
    SELECT g.id, g.key, g.name, g.completed_at::float8 AS "completedAt",
      ${projectJson} AS project, ${teamJson} AS team,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', a.id, 'identifier', a.identifier, 'title', a.title, 'completedAt', a.completed_at,
          ${closeFields}
        ) ORDER BY a.completed_at DESC, a.id DESC)
        FROM attributed a WHERE a.goal_id = g.id
      ), '[]'::jsonb) AS issues
    FROM found g
    JOIN projects_projects p ON p.tenant_id = g.tenant_id AND p.id = g.project_id
    -- A team the viewer cannot read is never named.
    LEFT JOIN projects_teams t ON t.tenant_id = g.tenant_id AND t.id = g.team_id ${teamReadable}
    WHERE TRUE ${highlightView(input, {
      row: Prisma.sql`g`,
      issues: Prisma.sql`a.goal_id = g.id`,
      owner: Prisma.sql`g.owner_user_id`,
      team: Prisma.sql`g.team_id`,
    })}
    ORDER BY g.completed_at DESC, g.id DESC
  `)
}

async function readCompletedReleases(
  input: HighlightLimits
): Promise<CompletedReleaseRow[]> {
  return prisma.$queryRaw<CompletedReleaseRow[]>(Prisma.sql`
    WITH found AS (
      SELECT r.id, r.tenant_id, r.project_id, r.name, r.version, r.released_at,
        CASE WHEN ev.actor_type = 'user' AND ev.actor_id IS NOT NULL
          THEN ev.actor_id ELSE r.approved_by_user_id END AS person_id
      FROM projects_releases r
      LEFT JOIN LATERAL (
        SELECT e.actor_type, e.actor_id
        FROM projects_activity_events e
        WHERE e.tenant_id = r.tenant_id AND e.entity_type = 'project' AND e.entity_id = r.project_id
          AND e.event_type = 'release.status_changed'
          AND e.metadata->>'releaseId' = r.id AND e.metadata->>'to' = 'released'
        ORDER BY e.created_at DESC, e.ordinal DESC
        LIMIT 1
      ) ev ON TRUE
      WHERE r.tenant_id = ${input.tenantId} AND r.status = 'released'
        AND r.released_at > ${BigInt(input.now - input.windowSeconds)}
        AND r.released_at <= ${BigInt(input.now)}
        ${readableProject(Prisma.sql`r.project_id`, input)}
    ), ${issueCtes(input, Prisma.sql`h.id = i.release_id AND h.project_id = i.project_id`)}
    SELECT r.id, r.name, r.version, r.released_at::float8 AS "completedAt",
      r.person_id AS "personId", ${projectJson} AS project
    FROM found r
    JOIN projects_projects p ON p.tenant_id = r.tenant_id AND p.id = r.project_id
    WHERE TRUE ${highlightView(input, {
      row: Prisma.sql`r`,
      issues: Prisma.sql`a.release_id = r.id`,
      owner: Prisma.sql`r.person_id`,
      team: null,
    })}
    ORDER BY r.released_at DESC, r.id DESC
  `)
}

/**
 * Completed goals and published releases in the window and view. A type whose
 * module is off is not read.
 */
export async function readCompletedHighlights(
  input: HighlightLimits,
  modules: { goals: boolean; releases: boolean }
): Promise<CompletedHighlights> {
  const [goals, releases] = await Promise.all([
    modules.goals ? readCompletedGoals(input) : [],
    modules.releases ? readCompletedReleases(input) : [],
  ])
  return { goals, releases }
}
