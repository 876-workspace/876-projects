import type { StatusUpdateFeedQuery } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

type FeedScope = {
  tenantId: string
  userId: string
  unrestricted: boolean
  projectIds: readonly string[]
  teamIds?: readonly string[]
  readInitiatives: boolean
}
type FeedCursor = { publishedAt: bigint; ordinal: bigint }

export type FeedRow = {
  id: string
  subjectId: string
  subjectType: 'project' | 'initiative'
  subjectName: string
  publishedAt: bigint
  ordinal: bigint
  health: string
  excerpt: string
  followed: boolean
  directlyFollowed: boolean
  body: string | null
  contentFormat: string
}

/** Rebuild visibility on every read. A parent Initiative cannot carry updates into the
 * feed if any of its Projects (including descendant Projects) is now private to the viewer. */
export function visibleFeedSubjects(scope: FeedScope) {
  const {
    tenantId,
    userId,
    unrestricted,
    projectIds,
    readInitiatives,
    teamIds,
  } = scope
  return Prisma.sql`
    WITH RECURSIVE
    visible_projects AS (
      SELECT p.id, p.name FROM projects_projects p
      WHERE p.tenant_id = ${tenantId} AND p.archived_at IS NULL
        AND (${unrestricted}::boolean OR p.id = ANY(${[...projectIds]}::text[]))
    ),
    candidate_initiatives AS (
      SELECT x.id, x.name, x.parent_initiative_id, x.lead_team_id
      FROM projects_initiatives x
      WHERE ${readInitiatives}::boolean AND x.tenant_id = ${tenantId} AND x.archived_at IS NULL
        ${teamIds ? Prisma.sql`AND (x.lead_team_id IS NULL OR x.lead_team_id = ANY(${[...teamIds]}::text[]))` : Prisma.empty}
    ),
    descendants(root_id, id) AS (
      SELECT id, id FROM candidate_initiatives
      UNION
      SELECT d.root_id, x.id FROM descendants d
      JOIN projects_initiatives x ON x.tenant_id = ${tenantId} AND x.parent_initiative_id = d.id AND x.archived_at IS NULL
    ),
    visible_initiatives AS (
      SELECT x.* FROM candidate_initiatives x
      WHERE NOT EXISTS (
        SELECT 1 FROM descendants d
        JOIN projects_initiative_projects ip ON ip.tenant_id = ${tenantId} AND ip.initiative_id = d.id
        JOIN projects_projects actual ON actual.tenant_id = ${tenantId} AND actual.id = ip.project_id
        WHERE d.root_id = x.id
          AND NOT (${unrestricted}::boolean OR actual.id = ANY(${[...projectIds]}::text[]))
      )
      ${
        teamIds
          ? Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM descendants d
        JOIN projects_initiatives child ON child.tenant_id = ${tenantId} AND child.id = d.id
        WHERE d.root_id = x.id AND child.lead_team_id IS NOT NULL
          AND NOT child.lead_team_id = ANY(${[...teamIds]}::text[])
      )`
          : Prisma.empty
      }
    ),
    followed_initiatives(id) AS (
      SELECT i.id FROM visible_initiatives i JOIN projects_followers f
        ON f.tenant_id = ${tenantId} AND f.user_id = ${userId}
        AND f.subject_type = 'initiative' AND f.subject_id = i.id AND NOT f.unsubscribed
      UNION
      SELECT i.id FROM visible_initiatives i JOIN followed_initiatives parent ON i.parent_initiative_id = parent.id
      WHERE NOT EXISTS (
        SELECT 1 FROM projects_followers f WHERE f.tenant_id = ${tenantId} AND f.user_id = ${userId}
          AND f.subject_type = 'initiative' AND f.subject_id = i.id AND f.unsubscribed
      )
    ),
    inherited_projects AS (
      SELECT DISTINCT p.id FROM followed_initiatives ancestry
      JOIN projects_initiative_projects link
        ON link.initiative_id = ancestry.id AND link.tenant_id = ${tenantId}
      JOIN visible_projects p ON p.id = link.project_id
    ),
    subjects AS (
      SELECT p.id, p.name, 'project' AS kind,
        CASE WHEN f.unsubscribed IS TRUE THEN false
          ELSE f.id IS NOT NULL OR inherited.id IS NOT NULL END AS follow,
        coalesce(NOT f.unsubscribed, false) AS "directlyFollowed",
        NULL::text AS lead_team_id
      FROM visible_projects p LEFT JOIN projects_followers f
        ON f.tenant_id = ${tenantId} AND f.user_id = ${userId} AND f.subject_type = 'project' AND f.subject_id = p.id
      LEFT JOIN inherited_projects inherited ON inherited.id = p.id
      UNION ALL
      SELECT i.id, i.name, 'initiative' AS kind, ancestry.id IS NOT NULL AS follow,
        coalesce(NOT f.unsubscribed, false) AS "directlyFollowed", i.lead_team_id
      FROM visible_initiatives i
      LEFT JOIN followed_initiatives ancestry ON ancestry.id = i.id
      LEFT JOIN projects_followers f
        ON f.tenant_id = ${tenantId} AND f.user_id = ${userId} AND f.subject_type = 'initiative' AND f.subject_id = i.id
    )
  `
}

export function feedQuery(
  scope: FeedScope,
  query: StatusUpdateFeedQuery,
  extra: {
    cursor?: FeedCursor
    updateId?: string
    from?: number
    before?: number
  } = {}
) {
  return Prisma.sql`
    ${visibleFeedSubjects(scope)}
    SELECT u.id, s.id AS "subjectId", s.name AS "subjectName", s.kind AS "subjectType",
      u.health, u.published_at AS "publishedAt", u.ordinal, left(u.body, 400) AS excerpt,
      s.follow AS followed, s."directlyFollowed", u.content_format AS "contentFormat",
      ${extra.updateId ? Prisma.sql`u.body` : Prisma.sql`NULL::text`} AS body
    FROM projects_status_updates u JOIN subjects s ON s.id = u.subject_id AND s.kind = u.subject_type
    WHERE u.tenant_id = ${scope.tenantId} AND u.published_at IS NOT NULL AND u.deleted_at IS NULL
      ${query.mode === 'following' ? Prisma.sql`AND s.follow` : Prisma.empty}
      ${query.health ? Prisma.sql`AND u.health = ${query.health}` : Prisma.empty}
      ${
        query.projectId
          ? Prisma.sql`AND (
        (s.kind = 'project' AND s.id = ${query.projectId}) OR
        (s.kind = 'initiative' AND EXISTS (
          SELECT 1 FROM projects_initiative_projects related
          JOIN visible_projects p ON p.id = related.project_id
          WHERE related.tenant_id = ${scope.tenantId} AND related.initiative_id = s.id AND p.id = ${query.projectId}
        ))
      )`
          : Prisma.empty
      }
      ${
        query.teamId
          ? Prisma.sql`AND (
        (s.kind = 'initiative' AND s.lead_team_id = ${query.teamId}) OR
        (s.kind = 'project' AND EXISTS (
          SELECT 1 FROM projects_project_teams relation
          WHERE relation.tenant_id = ${scope.tenantId} AND relation.project_id = s.id AND relation.team_id = ${query.teamId}
        ))
      )`
          : Prisma.empty
      }
      ${extra.updateId ? Prisma.sql`AND u.id = ${extra.updateId}` : Prisma.empty}
      ${extra.cursor ? Prisma.sql`AND (u.published_at, u.ordinal) < (${extra.cursor.publishedAt}, ${extra.cursor.ordinal})` : Prisma.empty}
      ${extra.from !== undefined ? Prisma.sql`AND u.published_at >= ${extra.from}::bigint` : Prisma.empty}
      ${extra.before !== undefined ? Prisma.sql`AND u.published_at < ${extra.before}::bigint` : Prisma.empty}
    ORDER BY u.published_at DESC, u.ordinal DESC
    LIMIT ${extra.updateId ? 1 : query.limit + 1}
  `
}

export const selectFeed = (...args: Parameters<typeof feedQuery>) =>
  prisma.$queryRaw<FeedRow[]>(feedQuery(...args))

export async function subjectCanBeFollowed(
  scope: FeedScope,
  kind: string,
  id: string
) {
  const [result] = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    ${visibleFeedSubjects(scope)}
    SELECT id FROM subjects WHERE kind = ${kind} AND id = ${id} LIMIT 1
  `)
  return Boolean(result)
}
