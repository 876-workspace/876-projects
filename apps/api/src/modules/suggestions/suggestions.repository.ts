import type { NextIssueScope } from '@876/projects/contracts'

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  issueSource,
  type DatasetInput,
} from '../statistics/datasets/issues.js'

/** How many `blocks` relations a walk follows from one Issue. */
export const MAX_BLOCK_DEPTH = 10

export type NextIssueGraphInput = {
  tenantId: string
  scope: { type: NextIssueScope; id: string }
  access: DatasetInput['access']
  /** The Core membership of the user of a `user` scope, when known. */
  membershipId: string | null
  now: number
}

/** One Issue (`root`) holding up another (`node`), at its shortest distance. */
export type BlockReachRow = {
  rootId: string
  identifier: string
  title: string
  priority: string
  projectKey: string | null
  createdAt: number
  /** True when the root is ready and may be suggested. */
  candidate: boolean
  nodeId: string
  nodeIdentifier: string
  depth: number
}

/** Issues assigned to the user, or unassigned in a Project they belong to. */
function mine(input: NextIssueGraphInput): Prisma.Sql {
  const { tenantId, membershipId } = input
  const userId = input.scope.id
  const assigned = membershipId
    ? Prisma.sql`i.assignee_user_id = ${userId} OR i.assignee_membership_id = ${membershipId}`
    : Prisma.sql`i.assignee_user_id = ${userId}`
  const member = membershipId
    ? Prisma.sql`(m.user_id = ${userId} OR m.membership_id = ${membershipId})`
    : Prisma.sql`m.user_id = ${userId}`

  return Prisma.sql`(
    ${assigned}
    OR (
      i.assignee_user_id IS NULL AND i.assignee_membership_id IS NULL
      AND i.project_id IN (
        SELECT m.project_id FROM projects_project_members m
        WHERE m.tenant_id = ${tenantId} AND ${member}
        UNION
        SELECT lp.id FROM projects_projects lp
        WHERE lp.tenant_id = ${tenantId} AND lp.lead_user_id = ${userId}
      )
    )
  )`
}

/**
 * The open `blocks` graph of a scope as one recursive query.
 *
 * The graph holds only open Issues the caller may read. Readiness looks at every
 * blocker, readable or not, so a hidden blocker still keeps an Issue back. The
 * walk keeps one row per (root, node, depth), stops when it returns to its root
 * and stops at `MAX_BLOCK_DEPTH`, so a circular dependency ends. Rows are
 * returned for ready Issues and for Issues that block themselves through others.
 */
export function blockReachSql(input: NextIssueGraphInput): Prisma.Sql {
  const { tenantId, scope, access, now } = input
  const everywhere = {
    tenantId,
    now,
    window: null,
    scope: { type: 'organization' as const },
    access: null,
  }
  // A user scope picks who may be suggested, not which work counts as unblocked.
  const graph = issueSource(
    {
      ...everywhere,
      access,
      scope:
        scope.type === 'user'
          ? { type: 'organization' }
          : { type: scope.type, id: scope.id },
    },
    'open'
  )
  // The same definition of "blocked" the issues-blocked metric counts.
  const blocked = issueSource(everywhere, 'blocked', [
    Prisma.sql`i.id IN (SELECT src FROM edges)`,
  ])
  const owned =
    scope.type === 'user' ? Prisma.sql`AND ${mine(input)}` : Prisma.empty

  return Prisma.sql`
    WITH RECURSIVE
    nodes AS (SELECT i.id, i.identifier ${graph.from}),
    edges AS (
      SELECT r.source_issue_id AS src, r.target_issue_id AS dst
      FROM projects_issue_relations r
      JOIN nodes s ON s.id = r.source_issue_id
      JOIN nodes t ON t.id = r.target_issue_id
      WHERE r.tenant_id = ${tenantId} AND r.type = 'blocks'
    ),
    walk (root, node, depth) AS (
      SELECT src, dst, 1 FROM edges
      UNION
      SELECT w.root, e.dst, w.depth + 1
      FROM walk w
      JOIN edges e ON e.src = w.node
      WHERE w.node <> w.root AND w.depth < ${MAX_BLOCK_DEPTH}::int
    ),
    reach AS (
      SELECT root, node, min(depth)::int AS depth FROM walk GROUP BY root, node
    ),
    blocked AS (SELECT i.id ${blocked.from}),
    candidates AS (
      SELECT i.id
      FROM nodes n
      JOIN projects_issues i ON i.id = n.id AND i.tenant_id = ${tenantId}
      WHERE i.id NOT IN (SELECT id FROM blocked) ${owned}
    )
    SELECT reach.root AS "rootId", i.identifier, i.title, i.priority,
      p.key AS "projectKey", i.created_at AS "createdAt",
      (c.id IS NOT NULL) AS candidate,
      reach.node AS "nodeId", n.identifier AS "nodeIdentifier", reach.depth
    FROM reach
    JOIN projects_issues i ON i.id = reach.root AND i.tenant_id = ${tenantId}
    JOIN nodes n ON n.id = reach.node
    LEFT JOIN projects_projects p
      ON p.id = i.project_id AND p.tenant_id = i.tenant_id
    LEFT JOIN candidates c ON c.id = reach.root
    WHERE c.id IS NOT NULL
      OR reach.root IN (SELECT root FROM reach WHERE root = node)`
}

export async function listBlockReach(
  input: NextIssueGraphInput
): Promise<BlockReachRow[]> {
  const found = await prisma.$queryRaw<BlockReachRow[]>(blockReachSql(input))
  return found.map((row) => ({
    ...row,
    createdAt: Number(row.createdAt),
    depth: Number(row.depth),
  }))
}
