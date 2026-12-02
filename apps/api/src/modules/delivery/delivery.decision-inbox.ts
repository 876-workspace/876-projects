import { z } from 'zod'

import type { DecisionInboxItem } from '@876/projects/contracts'
import { decisionStatusSchema } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { ServiceResult } from '../../http/result.js'
import * as projects from '../projects/index.js'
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
  if (row.phaseId && rows.phase)
    return {
      ...base,
      kind: 'phase',
      label: `Phase ${rows.phase.number} · ${rows.phase.title}`,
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
  const projectId = project.data.id
  const rows = await prisma.decision.findMany({
    where: {
      tenantId: tenant.data.id,
      status: { in: query.status },
      ...(query.q
        ? {
            AND: {
              OR: [
                { title: { contains: query.q, mode: 'insensitive' } },
                { bodyMarkdown: { contains: query.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
      OR: [
        { projectId },
        {
          projectId: null,
          OR: [{ run: { projectId } }, { plan: { projectId } }, { phase: { projectId } }],
        },
      ],
    },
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
    take: INBOX_LIMIT,
  })
  const executionIds = [
    ...new Set(rows.flatMap((row) => row.createdByExecutionId ?? [])),
  ]
  const decisionIds = rows.map((row) => row.id)
  const [executions, sources] = await Promise.all([
    executionIds.length
      ? prisma.execution.findMany({
          where: { tenantId: tenant.data.id, id: { in: executionIds } },
          select: { id: true, sessionTitle: true, role: true, harnessKey: true },
        })
      : Promise.resolve([]),
    decisionIds.length
      ? prisma.knowledgeSource.findMany({
          where: {
            tenantId: tenant.data.id,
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
  const data = rows.map((row) => {
    const { run, plan, phase, ...decision } = row
    const knowledgeSource = sourceByDecisionId.get(row.id)
    return {
      ...serializeDecision({
        ...decision,
        plan,
        ...(knowledgeSource ? { knowledgeSource } : {}),
      } as unknown as DecisionRow),
      scope: describeDecisionScope(row, { run, plan, phase }),
      author: describeDecisionAuthor(
        row,
        row.createdByExecutionId
          ? (byId.get(row.createdByExecutionId) ?? null)
          : null
      ),
    }
  })
  return { data: data as DecisionInboxItem[], error: null }
}
