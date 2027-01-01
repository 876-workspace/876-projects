import { z } from 'zod'

import type { DecisionInboxItem } from '@876/projects/contracts'
import { decisionStatusSchema } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { ServiceResult } from '../../http/result.js'
import * as projects from '../projects/index.js'
import { withDecisionPhases } from './delivery.decision-references.js'
import { resolveEnabledTenant } from './delivery.service.js'
import { serializeDecision, type DecisionRow } from './delivery.serializers.js'

export const decisionInboxQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(200).optional(),
  /** Comma-separated Decision statuses. Defaults to `proposed`. */
  status: z
    .string()
    .trim()
    .optional()
    .transform((value) =>
      (value ? value.split(',') : ['proposed']).map((part) => part.trim())
    )
    .pipe(z.array(decisionStatusSchema).min(1)),
})

export type DecisionInboxQuery = z.infer<typeof decisionInboxQuerySchema>

const INBOX_LIMIT = 200

type ScopeRows = {
  run: { number: number; title: string; issue: { identifier: string } } | null
  plan: { title: string } | null
  phase: { number: number; title: string } | null
  /** Every phase it applies to; `phase` alone where they were not looked up. */
  phases?: readonly { number: number; title: string }[]
}

export function describeDecisionScope(
  row: {
    runId: string | null
    planId?: string | null
    phaseId?: string | null
    provenance?: string
    sourceRef?: string | null
  },
  rows: ScopeRows
): DecisionInboxItem['scope'] {
  const base = {
    runId: row.runId,
    planId: row.planId ?? null,
    phaseId: row.phaseId ?? null,
  }
  const phases = rows.phases?.length
    ? rows.phases
    : row.phaseId && rows.phase
      ? [rows.phase]
      : []
  if (phases.length)
    return {
      ...base,
      kind: 'phase',
      label:
        phases.length > 1
          ? `Phases ${phases.map((phase) => phase.number).join(', ')}`
          : `Phase ${phases[0]!.number} · ${phases[0]!.title}`,
    }
  if (row.planId && rows.plan)
    return { ...base, kind: 'plan', label: rows.plan.title }
  if (row.runId && rows.run)
    return { ...base, kind: 'run', label: rows.run.issue.identifier }
  if (row.provenance === 'git')
    return {
      ...base,
      kind: 'repository',
      label: row.sourceRef ?? 'Repository ADR',
    }
  return { ...base, kind: 'run', label: 'Unknown scope' }
}

export function describeDecisionAuthor(
  row: {
    createdByUserId: string | null
    createdByExecutionId: string | null
    provenance?: string
  },
  execution: {
    sessionTitle: string | null
    role: string
    harnessKey: string | null
  } | null
): DecisionInboxItem['author'] {
  if (row.provenance === 'git')
    return {
      kind: 'git',
      label: 'Git',
      executionId: null,
      harnessKey: null,
    }
  if (row.createdByExecutionId)
    return {
      kind: 'execution',
      label: execution?.sessionTitle?.trim() || execution?.role || 'Agent',
      executionId: row.createdByExecutionId,
      harnessKey: execution?.harnessKey ?? null,
    }
  return {
    kind: 'user',
    label: 'A person',
    executionId: null,
    harnessKey: null,
  }
}

export async function listProjectDecisions(
  organizationId: string,
  projectRef: string,
  query: DecisionInboxQuery
): Promise<ServiceResult<DecisionInboxItem[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const project = await projects.retrieve(organizationId, projectRef)
  if (project.error !== null) return { data: null, error: project.error }
  const rows = await decisionRows(
    tenant.data.id,
    {
      status: { in: query.status },
      AND: [
        projectDecisionsWhere(project.data.id),
        query.q
          ? {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { bodyMarkdown: { contains: query.q, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    },
    INBOX_LIMIT
  )
  return { data: rows, error: null }
}

/** Decisions of a Project, or made in one of its runs, plans or phases. */
export const projectDecisionsWhere = (
  projectId: string
): Prisma.DecisionWhereInput => ({
  OR: [
    { projectId },
    {
      projectId: null,
      OR: [
        { run: { projectId } },
        { plan: { projectId } },
        { phase: { projectId } },
      ],
    },
  ],
})

/** Decisions with where they were made and who proposed them, newest first. */
export async function decisionRows(
  tenantId: string,
  where: Prisma.DecisionWhereInput,
  take?: number
): Promise<DecisionInboxItem[]> {
  const rows = await prisma.decision.findMany({
    where: { ...where, tenantId },
    include: {
      run: {
        select: {
          number: true,
          title: true,
          issue: { select: { identifier: true } },
        },
      },
      plan: { select: { title: true, key: true } },
      phase: { select: { number: true, title: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(take ? { take } : {}),
  })
  const executionIds = [
    ...new Set(rows.flatMap((row) => row.createdByExecutionId ?? [])),
  ]
  const decisionIds = rows.map((row) => row.id)
  const [phased, executions, sources] = await Promise.all([
    withDecisionPhases(tenantId, rows),
    executionIds.length
      ? prisma.execution.findMany({
          where: { tenantId: tenantId, id: { in: executionIds } },
          select: { id: true, sessionTitle: true, role: true, harnessKey: true },
        })
      : Promise.resolve([]),
    decisionIds.length
      ? prisma.knowledgeSource.findMany({
          where: {
            tenantId: tenantId,
            recordType: 'decision',
            recordId: { in: decisionIds },
          },
          select: {
            id: true,
            repositoryId: true,
            path: true,
            commit: true,
            state: true,
            recordId: true,
          },
        })
      : Promise.resolve([]),
  ])
  const byId = new Map(executions.map((execution) => [execution.id, execution]))
  const sourceByDecisionId = new Map(
    sources
      .filter((src): src is typeof src & { recordId: string } => src.recordId !== null)
      .map((src) => [src.recordId, src])
  )
  const data = phased.map((row) => {
    const { run, plan, phase, phases, ...decision } = row
    const knowledgeSource = sourceByDecisionId.get(row.id)
    return {
      ...serializeDecision({
        ...decision,
        plan,
        phases,
        ...(knowledgeSource ? { knowledgeSource } : {}),
      } as unknown as DecisionRow),
      scope: describeDecisionScope(row, { run, plan, phase, phases }),
      author: describeDecisionAuthor(
        row,
        row.createdByExecutionId
          ? (byId.get(row.createdByExecutionId) ?? null)
          : null
      ),
    }
  })
  return data as DecisionInboxItem[]
}
