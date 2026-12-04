import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/** A half-open period in Unix seconds. */
export type PlatformWindow = { from: number; to: number }

const count = async (sql: Prisma.Sql): Promise<number> => {
  const [row] = await prisma.$queryRaw<{ n: number }[]>(sql)
  return Number(row?.n ?? 0)
}

const between = (column: Prisma.Sql, window: PlatformWindow) =>
  Prisma.sql`${column} >= ${window.from}::bigint AND ${column} < ${window.to}::bigint`

/** Issues created in the window, across every organization; deleted and archived Issues are never counted. */
export const countIssuesCreated = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_issues i
      WHERE i.deleted_at IS NULL AND i.archived_at IS NULL
        AND ${between(Prisma.raw('i.created_at'), window)}`
  )

/** Projects that are planned or active and not archived, across every organization. */
export const countActiveProjects = () =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_projects p
      WHERE p.archived_at IS NULL AND p.status = ANY(${['planned', 'active']}::text[])`
  )

/** Executions created in the window. */
export const countExecutionsRecorded = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM projects_executions e
      WHERE ${between(Prisma.raw('e.created_at'), window)}`
  )

/** Organizations with an Issue event or an Execution in the window. */
export const countActiveOrganizations = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(*)::int AS n FROM (
      SELECT ev.tenant_id FROM projects_issue_events ev
        WHERE ${between(Prisma.raw('ev.created_at'), window)}
      UNION
      SELECT e.tenant_id FROM projects_executions e
        WHERE ${between(Prisma.raw('e.created_at'), window)}
    ) active`
  )

/** People with at least one Issue event in the window; agent and system actors are not people. */
export const countActiveUsers = (window: PlatformWindow) =>
  count(
    Prisma.sql`SELECT count(DISTINCT ev.actor_user_id)::int AS n FROM projects_issue_events ev
      WHERE ev.actor_user_id IS NOT NULL AND ev.actor_type = 'user'
        AND ${between(Prisma.raw('ev.created_at'), window)}`
  )
