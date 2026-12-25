import { createIssueInTransaction } from '../issues/index.js'
import { convertSavedView } from '../list-views/index.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nullableToDbUnixSeconds } from '../../platform/timestamps.js'
import type { MaterializePlan } from './templates.materialize.js'
import type {
  ProjectTemplateRow,
  ProjectTemplateVersionRow,
} from './templates.serializers.js'

export type TemplateTransaction = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$extends' | '$on' | '$transaction' | '$use'
>

export type IssueTemplateRow = ProjectTemplateRow & { teamId: string | null }

export async function teamExists(
  tenantId: string,
  teamId: string
): Promise<boolean> {
  return (await prisma.team.count({ where: { tenantId, id: teamId } })) > 0
}

export async function retrieveIssueTemplate(
  tenantId: string,
  id: string
): Promise<IssueTemplateRow | null> {
  return prisma.projectTemplate.findFirst({
    where: { tenantId, id, kind: 'issue', deletedAt: null },
  }) as unknown as Promise<IssueTemplateRow | null>
}

export async function listIssueTemplates(
  tenantId: string,
  teamId?: string
): Promise<IssueTemplateRow[]> {
  return prisma.projectTemplate.findMany({
    where: {
      tenantId,
      kind: 'issue',
      deletedAt: null,
      ...(teamId ? { OR: [{ teamId: null }, { teamId }] } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  }) as unknown as Promise<IssueTemplateRow[]>
}

export type TeamIssueTemplateDefaultsRow = {
  tenantId: string
  teamId: string
  enabled: boolean
  memberTemplateId: string | null
  nonMemberTemplateId: string | null
  updatedAt: bigint | number
}

export async function retrieveTeamIssueTemplateDefaults(
  tenantId: string,
  teamId: string
): Promise<TeamIssueTemplateDefaultsRow | null> {
  return prisma.teamIssueTemplateDefaults.findUnique({
    where: { tenantId_teamId: { tenantId, teamId } },
  })
}

export async function putTeamIssueTemplateDefaults(
  tenantId: string,
  teamId: string,
  data: {
    enabled: boolean
    memberTemplateId: string | null
    nonMemberTemplateId: string | null
    updatedAt: bigint
  }
): Promise<TeamIssueTemplateDefaultsRow> {
  return prisma.teamIssueTemplateDefaults.upsert({
    where: { tenantId_teamId: { tenantId, teamId } },
    create: { tenantId, teamId, ...data },
    update: data,
  })
}

export async function deleteIssueTemplate(
  tenantId: string,
  id: string,
  now: bigint
): Promise<boolean> {
  const result = await prisma.projectTemplate.updateMany({
    where: { tenantId, id, kind: 'issue', deletedAt: null },
    data: { deletedAt: now, updatedAt: now },
  })
  return result.count > 0
}

export async function createIssueTemplate(params: {
  id: string
  tenantId: string
  teamId: string | null
  name: string
  description: string | null
  definition: unknown
  versionId: string
  now: bigint
}): Promise<IssueTemplateRow> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.projectTemplate.create({
      data: {
        id: params.id,
        tenantId: params.tenantId,
        key: params.id,
        kind: 'issue',
        teamId: params.teamId,
        name: params.name,
        description: params.description,
        definition: params.definition as never,
        createdAt: params.now,
        updatedAt: params.now,
      },
    })
    await tx.projectTemplateVersion.create({
      data: {
        id: params.versionId,
        tenantId: params.tenantId,
        templateId: params.id,
        version: 1,
        definition: params.definition as never,
        createdAt: params.now,
      },
    })
    return row as unknown as IssueTemplateRow
  })
}

export async function updateIssueTemplate(
  tenantId: string,
  id: string,
  params: {
    name?: string
    description?: string | null
    definition?: unknown
    versionId: string
    now: bigint
  }
): Promise<IssueTemplateRow> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.projectTemplate.findFirst({
      where: { tenantId, id, kind: 'issue', deletedAt: null },
    })
    if (!existing) throw new TemplateMissingError()
    const version = existing.currentVersion + 1
    await tx.projectTemplateVersion.create({
      data: {
        id: params.versionId,
        tenantId,
        templateId: id,
        version,
        definition: (params.definition ?? existing.definition) as never,
        createdAt: params.now,
      },
    })
    const row = await tx.projectTemplate.update({
      where: { id },
      data: {
        ...(params.name !== undefined ? { name: params.name } : {}),
        ...(params.description !== undefined
          ? { description: params.description }
          : {}),
        ...(params.definition !== undefined
          ? { definition: params.definition as never }
          : {}),
        currentVersion: version,
        updatedAt: params.now,
      },
    })
    return row as unknown as IssueTemplateRow
  })
}

export type ProjectTemplateAudience = {
  workspace: boolean
  teamIds?: readonly string[]
}

export async function listTemplates(
  tenantId: string,
  audience?: ProjectTemplateAudience
): Promise<ProjectTemplateRow[]> {
  const rows = await prisma.projectTemplate.findMany({
    where: {
      tenantId, kind: 'project', deletedAt: null,
      ...(audience ? {
        OR: [
          ...(audience.workspace ? [{ teamId: null }] : []),
          ...(audience.teamIds === undefined
            ? [{ teamId: { not: null } }]
            : [{ teamId: { in: [...audience.teamIds] } }]),
        ],
      } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  })
  return rows as unknown as ProjectTemplateRow[]
}

export async function retrieveTemplate(
  tenantId: string,
  id: string
): Promise<ProjectTemplateRow | null> {
  const row = await prisma.projectTemplate.findFirst({
    where: { tenantId, id, kind: 'project', deletedAt: null },
  })
  return row as unknown as ProjectTemplateRow | null
}

export async function retrieveTemplateByKey(
  tenantId: string,
  key: string,
  teamId: string | null
): Promise<ProjectTemplateRow | null> {
  const row = await prisma.projectTemplate.findFirst({
    where: { tenantId, key, teamId, kind: 'project', deletedAt: null },
  })
  return row as unknown as ProjectTemplateRow | null
}

export async function createTemplate(params: {
  id: string
  tenantId: string
  teamId?: string | null
  key: string
  name: string
  description: string | null
  definition: unknown
  sourceProjectId: string | null
  versionId: string
  createdAt: bigint
  updatedAt: bigint
}): Promise<ProjectTemplateRow> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.projectTemplate.create({
      data: {
        id: params.id,
        tenantId: params.tenantId,
        key: params.key,
        teamId: params.teamId ?? null,
        name: params.name,
        description: params.description,
        currentVersion: 1,
        definition: params.definition as never,
        sourceProjectId: params.sourceProjectId,
        createdAt: params.createdAt,
        updatedAt: params.updatedAt,
      },
    })
    await tx.projectTemplateVersion.create({
      data: {
        id: params.versionId,
        tenantId: params.tenantId,
        templateId: params.id,
        version: 1,
        definition: params.definition as never,
        createdAt: params.createdAt,
      },
    })
    return row as unknown as ProjectTemplateRow
  })
}

export async function updateTemplate(
  tenantId: string,
  id: string,
  params: {
    name?: string
    description?: string | null
    definition?: unknown
    versionId: string
    updatedAt: bigint
  }
): Promise<ProjectTemplateRow> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.projectTemplate.findFirst({
      where: { tenantId, id, kind: 'project', deletedAt: null },
    })
    if (!existing) throw new TemplateMissingError()
    const nextVersion = existing.currentVersion + 1
    const definition = params.definition ?? existing.definition
    await tx.projectTemplateVersion.create({
      data: {
        id: params.versionId,
        tenantId,
        templateId: id,
        version: nextVersion,
        definition: definition as never,
        createdAt: params.updatedAt,
      },
    })
    const row = await tx.projectTemplate.update({
      where: { id },
      data: {
        ...(params.name !== undefined ? { name: params.name } : {}),
        ...(params.description !== undefined
          ? { description: params.description }
          : {}),
        ...(params.definition !== undefined
          ? { definition: params.definition as never }
          : {}),
        currentVersion: nextVersion,
        updatedAt: params.updatedAt,
      },
    })
    return row as unknown as ProjectTemplateRow
  })
}

export class TemplateMissingError extends Error {}

export async function softDeleteTemplate(
  tenantId: string,
  id: string,
  params: { deletedAt: bigint; deletedBy: string | null; reason: string | null }
): Promise<void> {
  await prisma.projectTemplate.updateMany({
    where: { tenantId, id, kind: 'project', deletedAt: null },
    data: {
      deletedAt: params.deletedAt,
      deletedBy: params.deletedBy,
      deletionReason: params.reason,
      updatedAt: params.deletedAt,
    },
  })
}

export async function listTemplateVersions(
  tenantId: string,
  templateId: string
): Promise<ProjectTemplateVersionRow[]> {
  const rows = await prisma.projectTemplateVersion.findMany({
    where: { tenantId, templateId },
    orderBy: { version: 'desc' },
  })
  return rows as unknown as ProjectTemplateVersionRow[]
}

export async function findInstantiation(
  tenantId: string,
  templateId: string,
  idempotencyKey: string
): Promise<{ projectId: string; templateVersion: number } | null> {
  const row = await prisma.projectTemplateInstantiation.findFirst({
    where: { tenantId, templateId, idempotencyKey },
    select: { projectId: true, templateVersion: true },
  })
  return row
}

export type InstantiateProjectInput = {
  teamId?: string | null
  members?: readonly { userId: string; membershipId: string }[]
  name: string
  key: string
  slug: string
  description: string | null
  status: string
  health: string
  updateCadence?: string
  startDate: number | null
  targetDate: number | null
  defaultWorkItemTypeId: string | null
}

export type InstantiateBillingInput = {
  billingMethod?: string
  currency?: string
  fixedFeeAmount?: number | null
}

export type InstantiateTransactionInput = {
  tenantId: string
  project: InstantiateProjectInput
  plan: MaterializePlan
  billing: InstantiateBillingInput
  templateId: string | null
  templateVersion: number | null
  idempotencyKey: string | null
  now: bigint
}

export type InstantiateTransactionResult = {
  projectId: string
  replayed: boolean
}

/**
 * Materializes one planned project copy inside a single database
 * transaction. Callers validate every catalog reference before invoking
 * this function, so a failure here rolls back the whole copy instead of
 * leaving a partially written project behind.
 */
export async function instantiateInTransaction(
  input: InstantiateTransactionInput
): Promise<InstantiateTransactionResult> {
  return prisma.$transaction(async (tx) => {
    if (input.idempotencyKey !== null && input.templateId !== null) {
      const replay = await tx.projectTemplateInstantiation.findFirst({
        where: {
          tenantId: input.tenantId,
          templateId: input.templateId,
          idempotencyKey: input.idempotencyKey,
        },
        select: { projectId: true },
      })
      if (replay) return { projectId: replay.projectId, replayed: true }
    }

    const projectId = generateId('project')
    await tx.project.create({
      data: {
        id: projectId,
        tenantId: input.tenantId,
        name: input.project.name,
        key: input.project.key,
        slug: input.project.slug,
        description: input.project.description,
        status: input.project.status,
        ...(input.project.teamId ? { visibility: 'private' } : {}),
        health: input.project.health,
        updateCadence: input.project.updateCadence ?? 'off',
        startDate: nullableToDbUnixSeconds(input.project.startDate),
        targetDate: nullableToDbUnixSeconds(input.project.targetDate),
        nextIssueNumber: 1,
        defaultWorkItemTypeId: input.project.defaultWorkItemTypeId,
        position: 0,
        createdAt: input.now,
        updatedAt: input.now,
      },
    })

    if (input.project.teamId) {
      await tx.projectTeam.create({
        data: {
          id: generateId('projectTeam'),
          tenantId: input.tenantId,
          projectId,
          teamId: input.project.teamId,
          role: 'lead',
          createdAt: input.now,
        },
      })
    }

    if (input.project.members?.length) {
      await tx.projectMember.createMany({
        data: input.project.members.map(({ userId, membershipId }) => ({
          id: generateId('projectMember'),
          tenantId: input.tenantId,
          projectId,
          userId,
          membershipId,
          role: 'member',
          createdAt: input.now,
        })),
      })
    }

    if (input.plan.projectLabelIds.length > 0) {
      await tx.entityLabel.createMany({
        data: [...new Set(input.plan.projectLabelIds)].map((labelId) => ({
          id: generateId('entityLabel'),
          tenantId: input.tenantId,
          subjectType: 'project',
          subjectId: projectId,
          labelId,
          createdAt: input.now,
        })),
        skipDuplicates: true,
      })
    }

    for (const pin of input.plan.pinnedResources) {
      await tx.resourcePin.create({
        data: {
          id: generateId('resourcePin'),
          tenantId: input.tenantId,
          subjectType: 'project',
          subjectId: projectId,
          kind: 'external-link',
          targetType: null,
          targetId: null,
          url: pin.url,
          title: pin.title,
          position: pin.position,
          actor: { type: 'system', id: 'project-template' },
          createdByUserId: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      })
    }

    for (const { position, ...view } of input.plan.defaultSavedViews) {
      const row = {
        ...view,
        id: generateId('savedView'),
        tenantId: input.tenantId,
        scopeType: 'project',
        scopeId: projectId,
        visibility: 'shared',
        ownerUserId: 'system:template',
        createdAt: input.now,
        updatedAt: input.now,
      }
      // These lists read list views; the others still read the older table.
      if (['issue', 'project', 'initiative'].includes(view.subjectType)) {
        const converted = convertSavedView(row)
        if (!converted.data) continue
        await tx.projectsListView.create({
          data: {
            ...converted.data,
            definition: converted.data.definition as never,
          },
        })
        continue
      }
      await tx.savedView.create({
        data: {
          ...row,
          filters: view.filters as never,
          display: view.display as never,
          position,
        },
      })
    }

    for (const [fieldIndex, field] of input.plan.customFields.entries()) {
      const existing = await tx.customField.findFirst({
        where: { tenantId: input.tenantId, key: field.key },
        select: { id: true },
      })
      if (existing) continue
      await tx.customField.create({
        data: {
          id: generateId('customField'),
          tenantId: input.tenantId,
          key: field.key,
          label: field.label,
          fieldType: field.fieldType,
          options:
            field.options.length > 0 ? (field.options as never) : undefined,
          required: field.required,
          description: field.description,
          position: fieldIndex,
          createdAt: input.now,
          updatedAt: input.now,
          types: {
            createMany: {
              data: field.workItemTypeIds.map((typeId) => ({ typeId })),
            },
          },
        },
      })
    }

    const goalIdByGoal: Array<string | null> = []
    for (const plannedGoal of input.plan.goals) {
      const goal = await tx.goal.create({
        data: {
          id: generateId('goal'),
          tenantId: input.tenantId,
          projectId,
          key: plannedGoal.key,
          name: plannedGoal.name,
          description: plannedGoal.description,
          status: 'open',
          startDate: nullableToDbUnixSeconds(plannedGoal.start),
          targetDate: nullableToDbUnixSeconds(plannedGoal.end),
          position: plannedGoal.position,
          createdAt: input.now,
          updatedAt: input.now,
        },
      })
      goalIdByGoal.push(goal.id)
    }

    const taskListIdByIndex: Array<string | null> = []
    for (const list of input.plan.taskLists) {
      const taskList = await tx.taskList.create({
        data: {
          id: generateId('taskList'),
          tenantId: input.tenantId,
          projectId,
          goalId:
            list.goalIndex === null
              ? null
              : (goalIdByGoal[list.goalIndex] ?? null),
          name: list.name,
          description: list.description,
          startDate: nullableToDbUnixSeconds(list.start),
          targetDate: nullableToDbUnixSeconds(list.end),
          position: list.position,
          createdAt: input.now,
          updatedAt: input.now,
        },
      })
      taskListIdByIndex.push(taskList.id)
    }

    const issueIdByPlanIndex: string[] = []
    for (const item of input.plan.workItems) {
      const issueId = generateId('issue')
      await createIssueInTransaction(
        tx,
        {
          id: issueId,
          tenantId: input.tenantId,
          projectId,
          ...(input.project.teamId ? { teamId: input.project.teamId } : {}),
          title: item.title,
          description: item.description,
          status: item.stateKey,
          workflowStateId: item.workflowStateId,
          typeKey: item.typeKey,
          workItemTypeId: item.workItemTypeId,
          goalId:
            item.goalIndex === null
              ? null
              : (goalIdByGoal[item.goalIndex] ?? null),
          taskListId:
            item.taskListIndex === null
              ? null
              : (taskListIdByIndex[item.taskListIndex] ?? null),
          priority: item.priority,
          parentIssueId:
            item.parentPlanIndex === null
              ? null
              : (issueIdByPlanIndex[item.parentPlanIndex] ?? null),
          estimate: item.estimate,
          dueDate: nullableToDbUnixSeconds(item.dueDate),
          plannedStartDate: nullableToDbUnixSeconds(item.plannedStart),
          plannedFinishDate: nullableToDbUnixSeconds(item.plannedFinish),
          plannedDurationMinutes: item.plannedDurationMinutes,
          position: item.position,
          createdAt: input.now,
          updatedAt: input.now,
        },
        { type: 'system', id: 'project-template' }
      )
      issueIdByPlanIndex.push(issueId)
      if (item.labelIds.length > 0) {
        await tx.issueLabel.createMany({
          data: item.labelIds.map((labelId) => ({
            tenantId: input.tenantId,
            issueId,
            labelId,
          })),
        })
      }
    }

    for (const link of input.plan.dependencies) {
      const predecessorIssueId = issueIdByPlanIndex[link.fromPlanIndex]
      const successorIssueId = issueIdByPlanIndex[link.toPlanIndex]
      if (!predecessorIssueId || !successorIssueId) continue
      await tx.issueDependency.create({
        data: {
          id: generateId('issueDependency'),
          tenantId: input.tenantId,
          predecessorIssueId,
          successorIssueId,
          type: link.type,
          lagMinutes: link.lagMinutes,
          createdAt: input.now,
        },
      })
    }

    if (input.billing.billingMethod !== undefined) {
      await tx.projectBilling.create({
        data: {
          id: generateId('projectBilling'),
          tenantId: input.tenantId,
          projectId,
          billingMethod: input.billing.billingMethod,
          currency: input.billing.currency ?? 'USD',
          billingCustomerId: null,
          fixedFeeAmount: input.billing.fixedFeeAmount ?? null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      })
    }

    for (const budget of input.plan.budgets) {
      await tx.budget.create({
        data: {
          id: generateId('budget'),
          tenantId: input.tenantId,
          projectId,
          scope: budget.scope,
          goalId:
            budget.goalIndex === null
              ? null
              : (goalIdByGoal[budget.goalIndex] ?? null),
          userId: null,
          amountMinor: budget.amountMinor,
          hours: budget.hours,
          thresholdPercent: budget.thresholdPercent,
          periodStart: nullableToDbUnixSeconds(budget.periodStart),
          periodEnd: nullableToDbUnixSeconds(budget.periodEnd),
          createdAt: input.now,
          updatedAt: input.now,
        },
      })
    }

    if (
      input.idempotencyKey !== null &&
      input.templateId !== null &&
      input.templateVersion !== null
    ) {
      await tx.projectTemplateInstantiation.create({
        data: {
          id: generateId('projectTemplateInstantiation'),
          tenantId: input.tenantId,
          templateId: input.templateId,
          templateVersion: input.templateVersion,
          idempotencyKey: input.idempotencyKey,
          projectId,
          createdAt: input.now,
        },
      })
    }

    return { projectId, replayed: false }
  })
}
