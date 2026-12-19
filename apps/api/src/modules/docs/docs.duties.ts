import type { DocsDepth, DocsGate } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import { resolveDocsPolicy } from './docs.policy.js'
import { entityCheck } from './docs.requirements.entities.js'

/** The requirement id of a documentation exception on a Run (D10). */
export const DOCS_EXCEPTION_REQUIREMENT = 'docs-exception'

export interface DocsException {
  reason: string
  recordedBy: string | null
  recordedAt: number
}

/** Paths a Run changed, from its live repository changes. */
export async function runChangedPaths(
  tenantId: string,
  runId: string
): Promise<string[]> {
  const changes = await prisma.repositoryChange.findMany({
    where: { tenantId, runId, invalidatedAt: null },
    select: { changedPaths: true },
  })
  return [
    ...new Set(
      changes.flatMap((change) =>
        Array.isArray(change.changedPaths)
          ? change.changedPaths.flatMap((item) =>
              item &&
              typeof item === 'object' &&
              'path' in item &&
              typeof item.path === 'string'
                ? [item.path]
                : []
            )
          : []
      )
    ),
  ].sort()
}

/** The documentation exception recorded on a Run, if any (D10). */
export async function runDocsException(
  tenantId: string,
  runId: string
): Promise<DocsException | null> {
  const row = await prisma.docsRequirementResolution.findFirst({
    where: { tenantId, runId, requirementId: DOCS_EXCEPTION_REQUIREMENT },
    select: { reason: true, recordedBy: true, createdAt: true },
  })
  return row
    ? {
        reason: row.reason,
        recordedBy: row.recordedBy,
        recordedAt: Number(row.createdAt),
      }
    : null
}

/**
 * The Run's required documentation changes (Phase 11) that have no draft
 * yet, by entity key. Empty when the Run changed no bound contract.
 */
export async function runUnresolvedRequiredChanges(input: {
  tenantId: string
  projectId: string
  runId: string
  depth: DocsDepth
  gate: DocsGate
}): Promise<string[]> {
  const paths = await runChangedPaths(input.tenantId, input.runId)
  if (paths.length === 0) return []
  const result = await entityCheck({
    tenantId: input.tenantId,
    projectId: input.projectId,
    paths,
    depth: input.depth,
    gate: input.gate,
    pages: [],
  })
  return result.requiredChanges
    .filter((change) => !change.satisfied)
    .map((change) => change.entityKey)
}

/**
 * Records a documentation exception on a Run (D10): its completion is no
 * longer held for missing documentation. Callers hold documentation.manage;
 * the route checks it. A second exception replaces the reason.
 */
export async function recordDocsException(
  organizationId: string,
  projectRef: string,
  runId: string,
  input: { reason: string; recordedBy: string | null }
): Promise<ServiceResult<DocsException>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const run = await prisma.run.findFirst({
    where: { tenantId: tenant.id, projectId: project.id, id: runId },
    select: { id: true },
  })
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  const now = BigInt(Math.floor(Date.now() / 1000))
  const reason = input.reason.trim()
  await prisma.docsRequirementResolution.upsert({
    where: {
      tenantId_runId_requirementId: {
        tenantId: tenant.id,
        runId: run.id,
        requirementId: DOCS_EXCEPTION_REQUIREMENT,
      },
    },
    create: {
      id: generateId('docsRequirementResolution'),
      tenantId: tenant.id,
      projectId: project.id,
      runId: run.id,
      requirementId: DOCS_EXCEPTION_REQUIREMENT,
      rule: DOCS_EXCEPTION_REQUIREMENT,
      tier: 'contract',
      path: '*',
      reason,
      recordedBy: input.recordedBy,
      createdAt: now,
    },
    update: { reason, recordedBy: input.recordedBy, createdAt: now },
  })
  return {
    data: { reason, recordedBy: input.recordedBy, recordedAt: Number(now) },
    error: null,
  }
}

export type DocsCheckState = 'success' | 'failure' | 'neutral'

/**
 * The docs status a pull request check reports (D08). Only `strict`
 * enforcement fails the check; `required` reports the same facts as neutral
 * so the hold stays on Issue completion, and other levels report nothing.
 */
export function docsCheckStatus(input: {
  enforcement: string
  unresolved: readonly string[]
  exception: DocsException | null
}): { state: DocsCheckState; description: string } | null {
  if (input.enforcement !== 'strict' && input.enforcement !== 'required')
    return null
  if (input.exception)
    return {
      state: 'success',
      description:
        `Documentation exception recorded: ${input.exception.reason}`.slice(
          0,
          140
        ),
    }
  if (input.unresolved.length === 0)
    return {
      state: 'success',
      description: 'Every changed contract has a docs draft.',
    }
  const description = `${input.unresolved.length} changed contract${input.unresolved.length === 1 ? '' : 's'} without a docs draft.`
  return {
    state: input.enforcement === 'strict' ? 'failure' : 'neutral',
    description,
  }
}

/** The docs check status of one Run, for its pull request (D08). */
export async function runDocsCheckStatus(
  organizationId: string,
  projectRef: string,
  runId: string
): Promise<
  ServiceResult<{
    object: 'projects.docs-run-status'
    runId: string
    enforcement: string
    state: DocsCheckState | null
    description: string | null
    unresolved: string[]
  }>
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const run = await prisma.run.findFirst({
    where: { tenantId: tenant.id, projectId: project.id, id: runId },
    select: { id: true },
  })
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  const policy = await resolveDocsPolicy(tenant.id, project.id)
  const [unresolved, exception] = await Promise.all([
    policy.gate === 'off'
      ? Promise.resolve([] as string[])
      : runUnresolvedRequiredChanges({
          tenantId: tenant.id,
          projectId: project.id,
          runId: run.id,
          depth: policy.depth,
          gate: policy.gate,
        }),
    runDocsException(tenant.id, run.id),
  ])
  const status = docsCheckStatus({
    enforcement: policy.enforcement,
    unresolved,
    exception,
  })
  return {
    data: {
      object: 'projects.docs-run-status',
      runId: run.id,
      enforcement: policy.enforcement,
      state: status?.state ?? null,
      description: status?.description ?? null,
      unresolved,
    },
    error: null,
  }
}
