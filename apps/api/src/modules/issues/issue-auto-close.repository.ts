import type {
  IssueAutoCloseInput,
  IssueAutoClosePolicy,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { toDbUnixSeconds } from '../../platform/timestamps.js'

type Scope = { tenantId: string; teamId: string }
export type AutoCloseCandidate = Scope & {
  id: string
  identifier: string
  organizationId: string
  revision: number
  policyRevision: number
  destinationStateId: string
  destinationKey: string
}

const DAY = 86_400
// Scope, priority, estimates, assignments, comments and workflow transitions are
// human/product signals. Derived counters, notifications, daemon heartbeats and generic row mtimes are not.
const activityTypes = [
  'status-changed',
  'reopened',
  'properties-changed',
  'priority-changed',
  'project-changed',
  'goal-changed',
  'cycle-changed',
  'work-kind-changed',
  'task-list-changed',
  'issue.team_changed',
  'relation-added',
  'restored',
]
export const isOpenCategory = (category: string) =>
  ['backlog', 'unstarted', 'started'].includes(category)
export const isClosedCategory = (category: string) =>
  category === 'completed' || category === 'canceled'

export async function getAutoClosePolicy(
  scope: Scope
): Promise<IssueAutoClosePolicy> {
  const row = await prisma.teamIssueAutoClosePolicy.findUnique({
    where: { tenantId_teamId: scope },
  })
  return {
    revision: row?.revision ?? 0,
    policy:
      row?.days != null && row.destinationStateId
        ? {
            days: row.days,
            eligibleStateIds: row.eligibleStateIds,
            destinationStateId: row.destinationStateId,
          }
        : null,
  }
}

export async function saveAutoClosePolicy(
  scope: Scope,
  policy: IssueAutoCloseInput | null,
  expectedRevision: number,
  now: number
) {
  const data = {
    days: policy?.days ?? null,
    eligibleStateIds: policy?.eligibleStateIds ?? [],
    destinationStateId: policy?.destinationStateId ?? null,
    updatedAt: toDbUnixSeconds(now),
  }
  if (expectedRevision === 0) {
    const created = await prisma.teamIssueAutoClosePolicy.createMany({
      data: { ...scope, ...data },
      skipDuplicates: true,
    })
    return created.count ? 1 : null
  }
  const result = await prisma.teamIssueAutoClosePolicy.updateMany({
    where: { ...scope, revision: expectedRevision },
    data: { ...data, revision: { increment: 1 } },
  })
  return result.count ? expectedRevision + 1 : null
}

export function staleIssueSelection({
  now,
  scope,
  proposed,
  id,
}: {
  now: number
  scope?: Scope
  proposed?: IssueAutoCloseInput
  id?: string
}) {
  const days = proposed
    ? Prisma.sql`${proposed.days}::bigint`
    : Prisma.sql`rule.days`
  const origins = proposed
    ? Prisma.sql`${proposed.eligibleStateIds}::text[]`
    : Prisma.sql`rule.eligible_state_ids`
  const destination = proposed
    ? Prisma.sql`${proposed.destinationStateId}`
    : Prisma.sql`rule.destination_state_id`
  const cutoff = Prisma.sql`${now}::bigint - (${days}) * ${DAY}::bigint`
  return Prisma.sql`
    SELECT i.id, i.identifier, i.tenant_id AS "tenantId", i.team_id AS "teamId",
      tenant.organization_id AS "organizationId", i.revision,
      coalesce(rule.revision, 0) AS "policyRevision",
      dest.id AS "destinationStateId", dest.key AS "destinationKey"
    FROM projects_issues i
    JOIN projects_tenants tenant ON tenant.id = i.tenant_id
    JOIN projects_teams t ON t.id = i.team_id AND t.tenant_id = i.tenant_id AND t.status = 'active'
    LEFT JOIN projects_team_issue_auto_close_policies rule ON rule.tenant_id = t.tenant_id AND rule.team_id = t.id
    JOIN projects_workflow_states state ON state.tenant_id = i.tenant_id AND state.id = i.workflow_state_id
    JOIN projects_workflow_states dest ON dest.tenant_id = i.tenant_id AND dest.id = (${destination})
    LEFT JOIN projects_projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id
    LEFT JOIN projects_cycles c ON c.tenant_id = i.tenant_id AND c.id = i.cycle_id AND c.deleted_at IS NULL
    WHERE ${days} IS NOT NULL AND i.archived_at IS NULL AND i.deleted_at IS NULL
      AND (i.project_id IS NULL OR (p.status IN ('completed','canceled') AND p.visibility = 'organization'))
      AND (c.id IS NULL OR c.completed_at IS NOT NULL)
      AND (i.due_date IS NULL OR i.due_date <= ${now}::bigint)
      AND i.created_at <= (${cutoff})
      AND state.archived_at IS NULL AND state.category IN ('backlog', 'unstarted', 'started')
      AND state.id = ANY(${origins})
      AND dest.archived_at IS NULL AND dest.category IN ('completed', 'canceled')
      AND (dest.team_id = t.id OR (dest.team_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM projects_workflow_states team_state
        WHERE team_state.tenant_id = i.tenant_id AND team_state.team_id = i.team_id AND team_state.archived_at IS NULL
      )))
      AND NOT EXISTS (
        SELECT 1 FROM projects_issue_events e
        WHERE e.tenant_id = i.tenant_id AND e.issue_id = i.id AND e.created_at > (${cutoff})
          AND e.type = ANY(${activityTypes}::text[])
          AND (e.actor_type IN ('user', 'agent') OR e.actor_user_id IS NOT NULL)
      )
      AND NOT EXISTS (
        SELECT 1 FROM projects_comments x
        WHERE x.tenant_id = i.tenant_id AND x.issue_id = i.id AND x.deleted_at IS NULL
          AND (x.actor_type IN ('user','agent') OR x.author_user_id IS NOT NULL)
          AND GREATEST(x.created_at, x.updated_at) > (${cutoff})
      )
      AND NOT EXISTS (
        SELECT 1 FROM projects_issues child
        LEFT JOIN projects_workflow_states child_state ON child_state.tenant_id = child.tenant_id AND child_state.id = child.workflow_state_id
        WHERE child.tenant_id = i.tenant_id AND child.parent_issue_id = i.id AND child.deleted_at IS NULL
          AND (child_state.category IS NULL OR child_state.category NOT IN ('completed','canceled'))
      )
      AND NOT EXISTS (
        SELECT 1 FROM projects_change_order_issues item
        JOIN projects_change_orders change ON change.tenant_id = item.tenant_id AND change.id = item.change_order_id
        WHERE item.tenant_id = i.tenant_id AND item.issue_id = i.id
          AND change.status NOT IN ('declined','withdrawn','expired','closed')
      )
      ${scope ? Prisma.sql`AND i.tenant_id = ${scope.tenantId} AND i.team_id = ${scope.teamId}` : Prisma.empty}
      ${id ? Prisma.sql`AND i.id = ${id}` : Prisma.empty}
  `
}

export async function previewAutoClose(
  scope: Scope,
  policy: IssueAutoCloseInput,
  now: number
) {
  const base = staleIssueSelection({ now, scope, proposed: policy })
  const [result] = await prisma.$queryRaw<
    { eligible: number; sample: Array<{ identifier: string }> }[]
  >(Prisma.sql`
    WITH matching AS (${base})
    SELECT count(*)::int AS eligible,
      (SELECT coalesce(json_agg(sample), '[]'::json) FROM (
        SELECT identifier FROM matching ORDER BY identifier LIMIT 10
      ) sample) AS sample
    FROM matching
  `)
  return {
    checkedAt: now,
    eligible: result?.eligible ?? 0,
    sample: result?.sample ?? [],
  }
}

export function autoCloseCandidates(now: number, limit: number) {
  return prisma.$queryRaw<AutoCloseCandidate[]>(Prisma.sql`
    SELECT * FROM (
      SELECT candidates.*, row_number() OVER (PARTITION BY candidates."tenantId" ORDER BY candidates.id) AS turn
      FROM (${staleIssueSelection({ now })}) candidates
    ) fair ORDER BY turn, "tenantId", id LIMIT ${limit}
  `)
}

export async function stillAutoCloseEligible(
  tx: Prisma.TransactionClient,
  candidate: AutoCloseCandidate,
  now: number
) {
  await tx.$queryRaw`SELECT team_id FROM projects_team_issue_auto_close_policies
    WHERE tenant_id = ${candidate.tenantId} AND team_id = ${candidate.teamId} FOR SHARE`
  const [match] = await tx.$queryRaw<AutoCloseCandidate[]>(
    staleIssueSelection({ now, scope: candidate, id: candidate.id })
  )
  return (
    match?.policyRevision === candidate.policyRevision &&
    match.destinationStateId === candidate.destinationStateId &&
    match.destinationKey === candidate.destinationKey
  )
}
