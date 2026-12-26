import { Prisma } from '../../db/generated/prisma/client.js'

/**
 * The `blocked` rule of `summarizeLinks` as one statement, for a read that may
 * not wait for its Issue ids first: the ids of the Issues matching `successor`
 * (a condition on `s`) that an unreleased predecessor holds up. The evidence
 * conditions are the SQL of `EVIDENCE_WHERE`.
 */
export function blockedIssueIdsSql(tenantId: string, successor: Prisma.Sql) {
  // The tenant's own state of a status that is not `done` or `canceled`.
  const category = Prisma.sql`CASE WHEN p.status NOT IN ('done', 'canceled') THEN (
    SELECT w.category FROM projects_workflow_states w
    WHERE w.tenant_id = p.tenant_id AND w.team_id IS NULL AND w.key = p.status
      AND w.archived_at IS NULL LIMIT 1) END`
  const canceled = Prisma.sql`(p.status = 'canceled' OR COALESCE(${category} = 'canceled', FALSE))`
  const completed = Prisma.sql`(p.status IN ('done', 'canceled')
    OR COALESCE(${category} IN ('completed', 'canceled'), FALSE))`
  const link = Prisma.sql`SELECT 1 FROM work_item_development_links l
    LEFT JOIN code_pull_requests c
      ON c.tenant_id = l.tenant_id AND c.id = l.code_pull_request_id
    WHERE l.tenant_id = p.tenant_id AND l.work_item_id = p.id`
  return Prisma.sql`
    SELECT DISTINCT d.successor_issue_id AS id
    FROM projects_issue_dependencies d
    JOIN projects_issues s
      ON s.tenant_id = d.tenant_id AND s.id = d.successor_issue_id
    JOIN projects_issues p
      ON p.tenant_id = d.tenant_id AND p.id = d.predecessor_issue_id
        AND p.deleted_at IS NULL
    WHERE d.tenant_id = ${tenantId} AND ${successor}
      AND NOT ${canceled}
      AND NOT CASE d.satisfied_when
        WHEN 'merged' THEN EXISTS (${link} AND l.kind = 'pull-request'
          AND (l.state = 'merged' OR c.state = 'merged'))
        WHEN 'deployed' THEN EXISTS (${link} AND l.kind IN ('deploy', 'deployment')
          AND (l.state IS NULL OR l.state = 'succeeded'))
        WHEN 'accepted' THEN EXISTS (
          SELECT 1 FROM projects_runs r
          JOIN projects_executions e
            ON e.tenant_id = r.tenant_id AND e.run_id = r.id AND e.accepted
          WHERE r.tenant_id = p.tenant_id AND r.issue_id = p.id)
        ELSE ${completed}
      END
  `
}
