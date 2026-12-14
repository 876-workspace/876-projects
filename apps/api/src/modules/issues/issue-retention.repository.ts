import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { toDbUnixSeconds } from '../../platform/timestamps.js'

const DAY = 86_400
type Target = { tenantId: string; teamId: string }

export const getPolicy = ({ tenantId, teamId }: Target) =>
  prisma.team.findFirst({
    where: { tenantId, id: teamId, status: 'active' },
    select: { issueArchiveRetentionDays: true },
  })

export const setPolicy = (
  { tenantId, teamId }: Target,
  days: number | null,
  expectedDays: number | null,
  now: number
) =>
  prisma.team.updateMany({
    where: {
      tenantId,
      id: teamId,
      status: 'active',
      issueArchiveRetentionDays: expectedDays,
    },
    data: { issueArchiveRetentionDays: days, updatedAt: toDbUnixSeconds(now) },
  })

export type EligibleIssue = {
  id: string
  tenantId: string
  organizationId: string
}

/** Shared selector. Terminal status is authoritative; stale timestamps on reopened work never qualify. */
export function eligibleIssueQuery({
  now,
  target,
  previewDays,
  id,
}: {
  now: number
  target?: Target
  previewDays?: number
  id?: string
}) {
  const days =
    previewDays === undefined
      ? Prisma.sql`t.issue_archive_retention_days`
      : Prisma.sql`${previewDays}::bigint`
  const cutoff = Prisma.sql`${now}::bigint - (${days}) * ${DAY}::bigint`
  const terminalAt = Prisma.sql`CASE WHEN w.category = 'completed' THEN i.completed_at ELSE i.canceled_at END`
  return Prisma.sql`
    SELECT i.id, i.tenant_id AS "tenantId", tenant.organization_id AS "organizationId"
    FROM projects_issues i
    JOIN projects_teams t ON t.id = i.team_id AND t.tenant_id = i.tenant_id
    JOIN projects_tenants tenant ON tenant.id = i.tenant_id
    JOIN projects_workflow_states w ON w.id = i.workflow_state_id AND w.tenant_id = i.tenant_id
    LEFT JOIN projects_cycles c
      ON c.id = i.cycle_id AND c.tenant_id = i.tenant_id AND c.deleted_at IS NULL
    WHERE t.status = 'active'
      AND ${days} IS NOT NULL
      AND i.archived_at IS NULL AND i.deleted_at IS NULL
      AND w.category IN ('completed', 'canceled')
      AND (${terminalAt}) <= (${cutoff})
      AND i.updated_at <= (${cutoff})
      -- Protect all still-open Cycles. Restart the retention window after Cycle completion.
      AND (c.id IS NULL OR c.completed_at <= (${cutoff}))
      -- Includes manual restore events, and future activity families written through Issue Events.
      AND NOT EXISTS (
        SELECT 1 FROM projects_issue_events e WHERE e.tenant_id = i.tenant_id AND e.issue_id = i.id
          AND e.created_at > (${cutoff})
      )
      AND NOT EXISTS (
        SELECT 1 FROM projects_comments x WHERE x.tenant_id = i.tenant_id AND x.issue_id = i.id
          AND GREATEST(x.created_at, x.updated_at, x.deleted_at) > (${cutoff})
      )
      ${target ? Prisma.sql`AND i.tenant_id = ${target.tenantId} AND i.team_id = ${target.teamId}` : Prisma.empty}
      ${id ? Prisma.sql`AND i.id = ${id}` : Prisma.empty}
  `
}

export async function eligibleCount(target: Target, days: number, now: number) {
  const [row] = await prisma.$queryRaw<{ n: number }[]>(
    Prisma.sql`SELECT count(*)::int AS n FROM (${eligibleIssueQuery({ now, target, previewDays: days })}) eligible`
  )
  return row?.n ?? 0
}

export function selectEligible(now: number, limit: number) {
  return prisma.$queryRaw<EligibleIssue[]>(Prisma.sql`
    SELECT id, "tenantId", "organizationId"
    FROM (SELECT available.*, row_number() OVER (PARTITION BY available."tenantId" ORDER BY available.id) AS turn
          FROM (${eligibleIssueQuery({ now })}) available) eligible
    ORDER BY turn, "tenantId", id LIMIT ${limit}
  `)
}

export async function isStillEligible(
  tx: Prisma.TransactionClient,
  candidate: EligibleIssue,
  teamId: string,
  now: number
) {
  // Lock the chosen policy after locking the Issue. Disabling a Team policy races safely with this job.
  await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${candidate.tenantId}
    AND id = ${teamId} FOR SHARE`
  const [match] = await tx.$queryRaw<EligibleIssue[]>(
    eligibleIssueQuery({
      now,
      target: { tenantId: candidate.tenantId, teamId },
      id: candidate.id,
    })
  )
  return Boolean(match)
}
