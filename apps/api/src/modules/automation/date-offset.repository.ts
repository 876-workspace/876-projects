import {
  automationDateOffsetSchema,
  type AutomationDateOffset,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  computeDateOffsetTime,
  DATE_OFFSET_TRIGGER,
  dateOffsetEventId,
  dateOffsetRange,
  dateOffsetSubject,
  type DateOffsetPayload,
} from './date-offset.js'

const PAGE_SIZE = 200
const columns = {
  'issue.dueDate': Prisma.sql`r."due_date"`,
  'issue.plannedStartDate': Prisma.sql`r."planned_start_date"`,
  'issue.plannedFinishDate': Prisma.sql`r."planned_finish_date"`,
  'goal.startDate': Prisma.sql`r."start_date"`,
  'goal.targetDate': Prisma.sql`r."target_date"`,
  'project.startDate': Prisma.sql`r."start_date"`,
  'project.targetDate': Prisma.sql`r."target_date"`,
} satisfies Record<AutomationDateOffset['field'], Prisma.Sql>

type AnchorScope = {
  tenantId: string
  projectId: string | null
  teamId: string | null
  field: AutomationDateOffset['field']
}

type Anchor = {
  id: string
  projectId: string | null
  teamId: string | null
  anchor: bigint
}

export function buildDateOffsetAnchorsQuery(
  scope: AnchorScope,
  window: { from: number; to: number },
  options: { after?: string; subjectId?: string } = {}
) {
  const date = columns[scope.field]
  const subject = dateOffsetSubject(scope.field)
  const issue = subject === 'work-item'
  const project = subject === 'project'
  const table = issue
    ? Prisma.sql`"projects_issues"`
    : project
      ? Prisma.sql`"projects_projects"`
      : Prisma.sql`"projects_goals"`
  const projectId = project ? Prisma.sql`r."id"` : Prisma.sql`r."project_id"`
  const team = issue ? Prisma.sql`r."team_id"` : Prisma.sql`NULL::text`
  const eligible = issue
    ? Prisma.sql`r."deleted_at" IS NULL AND r."archived_at" IS NULL
      AND r."completed_at" IS NULL AND r."canceled_at" IS NULL
      AND s."category" NOT IN ('completed', 'canceled')
      AND (r."project_id" IS NULL OR p."id" IS NOT NULL)
      AND (r."team_id" IS NULL OR t."id" IS NOT NULL)`
    : project
      ? Prisma.sql`r."archived_at" IS NULL AND r."status" NOT IN ('completed', 'canceled')`
      : Prisma.sql`r."deleted_at" IS NULL AND r."completed_at" IS NULL
      AND r."status" = 'open' AND p."id" IS NOT NULL`
  return Prisma.sql`
    SELECT r."id", ${projectId} AS "projectId", ${team} AS "teamId", ${date} AS "anchor"
    FROM ${table} r
    ${
      project
        ? Prisma.empty
        : Prisma.sql`LEFT JOIN "projects_projects" p ON p."tenant_id" = r."tenant_id"
      AND p."id" = r."project_id" AND p."archived_at" IS NULL`
    }
    ${
      issue
        ? Prisma.sql`JOIN "projects_workflow_states" s ON s."tenant_id" = r."tenant_id"
      AND s."id" = r."workflow_state_id" AND s."archived_at" IS NULL
      LEFT JOIN "projects_teams" t ON t."tenant_id" = r."tenant_id"
        AND t."id" = r."team_id" AND t."status" = 'active'`
        : Prisma.empty
    }
    WHERE r."tenant_id" = ${scope.tenantId} AND ${eligible}
      AND ${date} >= ${BigInt(window.from)} AND ${date} <= ${BigInt(window.to)}
      ${scope.projectId === null ? Prisma.empty : Prisma.sql`AND ${projectId} = ${scope.projectId}`}
      ${scope.teamId === null ? Prisma.empty : Prisma.sql`AND ${team} = ${scope.teamId}`}
      ${options.after ? Prisma.sql`AND r."id" > ${options.after}` : Prisma.empty}
      ${options.subjectId ? Prisma.sql`AND r."id" = ${options.subjectId}` : Prisma.empty}
    ORDER BY r."id" LIMIT ${options.subjectId ? 1 : PAGE_SIZE}
  `
}

export async function scheduledAnchorIsCurrent(
  tenantId: string,
  subjectId: string,
  event: DateOffsetPayload
) {
  const rows = await prisma.$queryRaw<Anchor[]>(
    buildDateOffsetAnchorsQuery(
      {
        tenantId,
        projectId: event.projectId,
        teamId: event.teamId,
        field: event.dateOffset.field,
      },
      { from: event.anchor, to: event.anchor },
      { subjectId }
    )
  )
  return rows.some(
    (record) =>
      record.projectId === event.projectId && record.teamId === event.teamId
  )
}

export async function sweepDateOffsets(
  tenantId: string,
  organizationId: string,
  now: number
) {
  const rules = await prisma.automationRule.findMany({
    where: {
      tenantId,
      trigger: DATE_OFFSET_TRIGGER,
      enabled: true,
      deletedAt: null,
    },
    select: {
      id: true,
      projectId: true,
      teamId: true,
      dateOffset: true,
      updatedAt: true,
    },
  })
  let produced = 0
  for (const rule of rules) {
    const parsed = automationDateOffsetSchema.safeParse(rule.dateOffset)
    if (!parsed.success) continue
    const offset = parsed.data
    if (rule.teamId && dateOffsetSubject(offset.field) !== 'work-item') continue
    const updatedAt = Number(rule.updatedAt)
    const window = dateOffsetRange(now, updatedAt, offset)
    if (window.from > window.to) continue
    let after: string | undefined
    for (;;) {
      const anchors: Anchor[] = await prisma.$queryRaw<Anchor[]>(
        buildDateOffsetAnchorsQuery(
          {
            tenantId,
            projectId: rule.projectId,
            teamId: rule.teamId,
            field: offset.field,
          },
          window,
          { after }
        )
      )
      if (!anchors.length) break
      const data = anchors.map((record) => {
        const anchor = Number(record.anchor)
        const payload: DateOffsetPayload = {
          organizationId,
          projectId: record.projectId,
          teamId: record.teamId,
          ruleId: rule.id,
          ruleUpdatedAt: updatedAt,
          dateOffset: offset,
          anchor,
          scheduledAt: computeDateOffsetTime(anchor, offset),
        }
        return {
          id: dateOffsetEventId(tenantId, record.id, payload),
          tenantId,
          type: DATE_OFFSET_TRIGGER,
          subjectType: dateOffsetSubject(offset.field),
          subjectId: record.id,
          payload,
          causationDepth: 0,
          createdAt: BigInt(now),
        }
      })
      produced += (
        await prisma.automationEvent.createMany({ data, skipDuplicates: true })
      ).count
      if (anchors.length < PAGE_SIZE) break
      after = anchors.at(-1)!.id
    }
  }
  return produced
}
