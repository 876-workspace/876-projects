import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import {
  docsContractCoverageQuerySchema,
  docsOrganizationPolicyInputSchema,
  docsProjectPolicyInputSchema,
} from '@876/projects/contracts'
import { docsApplyPatchInputSchema } from '@876/projects/contracts'
import { applyPatch } from './docs.apply.js'
import {
  docsCheckUnitsInputSchema,
  docsWriteUnitsInputSchema,
} from '@876/projects/contracts'
import * as unitsService from './docs.units.js'
import { initDocs as initDocsService } from './docs.init.js'
import { upsertContracts as upsertContractsService } from './docs.contracts.js'
import {
  docsContractsInputSchema,
  docsInitInputSchema,
} from '@876/projects/contracts'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { requestModules } from '../../http/module-access.js'
import { why as readWhy } from './docs.why.js'
import { changes as readChanges } from './docs.changes.js'
import {
  undecided as readUndecided,
  proposeDecision as propose,
} from './docs.undecided.js'
import { isAgentCaller } from '../delivery/delivery.decision-approval.js'
import { docsCollectInputSchema } from '@876/projects/contracts'
import { collectReference, annotateError } from './docs.collectors.js'
import { errorAnnotationInputSchema } from '@876/projects/contracts'

import { parseRequestInput, sendProjectsResult } from '../../http/result.js'
import { getError } from '../../http/errors.js'
import {
  actorFromRequest,
  resolveProjectActor,
} from '../software/project-access.js'
import { systemMap as readSystemMap } from '../software/software.system-map.js'
import { READABLE_DOCS_PROJECT_IDS } from './docs-team-authorization.js'
import * as archiveService from './docs.archive.js'
import * as coverageService from './docs.coverage.js'
import * as dutiesService from './docs.duties.js'
import * as publicationsService from './docs.publications.js'
import * as policyService from './docs.policy.js'
import * as projectConfigService from './docs.project-config.js'
import * as mergeService from './docs.merge.js'
import * as reads from './docs.reads.js'
import * as referenceReads from './docs.reference-reads.js'
import * as pageReads from './docs.page-reads.js'
import { resolveDocsReadScope } from './docs.reads.scope.js'
import * as revisions from './docs.revisions.js'
import {
  getSessionPrincipal,
  getSessionUserId,
} from '../../http/session-auth.js'
import { approvePage } from './docs.approval.js'
import {
  bulkPagesBodySchema,
  catalogQuerySchema,
  deletePagesBodySchema,
  listPagesQuerySchema,
  mergeBodySchema,
  gapsQuerySchema,
  pageKeyQuerySchema,
  pageDetailQuerySchema,
  pageRefParamsSchema,
  projectParamsSchema,
  reviewQuerySchema,
  revisionsQuerySchema,
  searchQuerySchema,
  setMenuParamsSchema,
  publicationParamsSchema,
  setMenuQuerySchema,
} from './docs.schemas.js'
import {
  docsProjectConfigInputSchema,
  docsPublishInputSchema,
  docsStopGeneratingInputSchema,
} from '@876/projects/contracts'

export async function publish(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ revisionId: z.string().min(1) })
    .parse(req.params)
  const input = docsPublishInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await revisions.publishDraft(
      params.organizationId,
      params.projectId,
      params.revisionId,
      {
        mergeRevision: null,
        publicationBoundary: input.boundary,
        publicationRevision: input.revision,
        headRevision: input.revision,
        source: input.source,
        sourceId: input.sourceId,
      }
    )
  )
}

export async function approve(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await approvePage(
      params.organizationId,
      params.projectId,
      params.pageRef,
      getSessionPrincipal(res)?.userId ?? null,
      actorFromRequest(req, res)
    )
  )
}

async function ensureMaintainerReadScope(
  req: Request,
  res: Response,
  organizationId: string
): Promise<boolean> {
  const scope = await resolveDocsReadScope(req, res, organizationId)
  if (scope === 'maintainer') return true
  sendProjectsResult(res, {
    data: null,
    error: getError('projects/docs-approval-forbidden'),
  })
  return false
}

export async function archivePages(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = parseRequestInput(bulkPagesBodySchema, req.body ?? {})
  if (!body.data) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await archiveService.archivePages(
      params.organizationId,
      params.projectId,
      body.data.pageIds,
      getSessionPrincipal(res)?.userId ?? null,
      actorFromRequest(req, res)
    )
  )
}

export async function restorePages(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = parseRequestInput(bulkPagesBodySchema, req.body ?? {})
  if (!body.data) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await archiveService.restorePages(
      params.organizationId,
      params.projectId,
      body.data.pageIds,
      getSessionPrincipal(res)?.userId ?? null,
      actorFromRequest(req, res)
    )
  )
}

export async function deletePages(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = parseRequestInput(deletePagesBodySchema, req.body ?? {})
  if (!body.data) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await archiveService.deletePages(
      params.organizationId,
      params.projectId,
      body.data.pageIds,
      getSessionPrincipal(res)?.userId ?? null,
      { confirm: body.data.confirm, actor: actorFromRequest(req, res) }
    )
  )
}

export async function collect(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await collectReference(
      params.organizationId,
      params.projectId,
      docsCollectInputSchema.parse(req.body)
    )
  )
}

export async function annotate(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ code: z.string().min(1).max(300) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await annotateError(
      params.organizationId,
      params.projectId,
      params.code,
      errorAnnotationInputSchema.parse(req.body),
      {
        draftOnly: docsWriteIsDraftOnly(res),
        executionId:
          (res.locals as { projectsDelegation?: { executionId?: string } })
            .projectsDelegation?.executionId ?? null,
      }
    )
  )
}

export async function coverage(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await coverageService.getCoverage(params.organizationId, params.projectId)
  )
}

export async function runDocsStatus(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ runId: z.string().trim().min(1).max(200) })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await dutiesService.runDocsCheckStatus(
      params.organizationId,
      params.projectId,
      params.runId
    )
  )
}

export async function recordRunDocsException(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ runId: z.string().trim().min(1).max(200) })
    .parse(req.params)
  const body = z
    .strictObject({ reason: z.string().trim().min(10).max(2000) })
    .parse(req.body)
  const delegation = (
    res.locals as { projectsDelegation?: { executionId?: string } }
  ).projectsDelegation
  const recordedBy =
    getSessionPrincipal(res)?.userId ??
    (delegation?.executionId ? `execution:${delegation.executionId}` : null)
  return sendProjectsResult(
    res,
    await dutiesService.recordDocsException(
      params.organizationId,
      params.projectId,
      params.runId,
      { reason: body.reason, recordedBy }
    )
  )
}

export async function contractCoverage(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = docsContractCoverageQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await coverageService.getContractCoverage(
      params.organizationId,
      params.projectId,
      query
    )
  )
}

export async function why(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = z
    .object({ entity: z.string().trim().min(1).max(200) })
    .parse(req.query)
  const modules = await requestModules(req)
  return sendProjectsResult(
    res,
    await readWhy(params.organizationId, params.projectId, query.entity, {
      canReadPlans: modules?.includes('delivery') ?? false,
      actor: actorFromRequest(req, res),
    })
  )
}

export async function changes(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = z
    .strictObject({
      entity: z.string().trim().min(1).max(200).optional(),
      limit: z.coerce.number().int().min(1).max(10).optional(),
      startingAfter: z.string().trim().min(1).optional(),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await readChanges(
      params.organizationId,
      params.projectId,
      query,
      actorFromRequest(req, res)
    )
  )
}

export async function undecided(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = z
    .strictObject({
      limit: z.coerce.number().int().min(1).max(50).optional(),
      startingAfter: z.string().trim().min(1).optional(),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await readUndecided(
      params.organizationId,
      params.projectId,
      query,
      actorFromRequest(req, res)
    )
  )
}

export async function proposeDecision(req: Request, res: Response) {
  const params = projectParamsSchema
    .extend({ itemId: z.string().trim().min(1) })
    .parse(req.params)
  const result = await propose(
    params.organizationId,
    params.projectId,
    params.itemId,
    {
      agentCaller: isAgentCaller((name) => req.header(name), res.locals),
      // Only the server-verified person; `x-actor-user-id` proves nothing.
      actorUserId: getSessionUserId(res),
      verifiedPersonId: getSessionUserId(res),
      actor: actorFromRequest(req, res),
    }
  )
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsResult(
    res,
    {
      data: {
        object: 'projects.docs-proposed-decision' as const,
        decisionId: result.data.id,
        created: result.created,
      },
      error: null,
    },
    result.created ? 201 : 200
  )
}

export async function getProjectConfig(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await projectConfigService.getProjectConfig(
      params.organizationId,
      params.projectId
    )
  )
}

export async function updateProjectConfig(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = docsProjectConfigInputSchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await projectConfigService.updateProjectConfig(
      params.organizationId,
      params.projectId,
      body
    )
  )
}

export async function listNav(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = listPagesQuerySchema.parse(req.query)
  const actor = actorFromRequest(req, res)
  if (query.includeArchived) {
    if (!(await ensureMaintainerReadScope(req, res, params.organizationId)))
      return
    return sendProjectsResult(
      res,
      await reads.listNav(params.organizationId, params.projectId, {
        includeArchived: true,
        actor,
      })
    )
  }
  return sendProjectsResult(
    res,
    await reads.listNav(params.organizationId, params.projectId, { actor })
  )
}

export async function catalog(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = catalogQuerySchema.parse(req.query)
  const actor = actorFromRequest(req, res)
  if (query.includeArchived) {
    if (!(await ensureMaintainerReadScope(req, res, params.organizationId)))
      return
    return sendProjectsResult(
      res,
      await reads.readCatalog(params.organizationId, params.projectId, {
        includeArchived: true,
        actor,
      })
    )
  }
  return sendProjectsResult(
    res,
    await reads.readCatalog(params.organizationId, params.projectId, { actor })
  )
}

export async function listPublications(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await publicationsService.listPublications(
      params.organizationId,
      params.projectId
    )
  )
}

export async function retrievePublication(req: Request, res: Response) {
  const params = publicationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await publicationsService.retrievePublication(
      params.organizationId,
      params.projectId,
      params.publicationRef
    )
  )
}

export async function catalogSet(req: Request, res: Response) {
  const params = setMenuParamsSchema.parse(req.params)
  const query = setMenuQuerySchema.parse(req.query)
  const actor = actorFromRequest(req, res)
  if (query.includeArchived) {
    if (!(await ensureMaintainerReadScope(req, res, params.organizationId)))
      return
    return sendProjectsResult(
      res,
      await reads.readSetMenu(
        params.organizationId,
        params.projectId,
        params.setKey,
        query.product ?? null,
        { includeArchived: true, actor }
      )
    )
  }
  return sendProjectsResult(
    res,
    await reads.readSetMenu(
      params.organizationId,
      params.projectId,
      params.setKey,
      query.product ?? null,
      { actor }
    )
  )
}

export async function retrieveByKey(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = pageKeyQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.retrieveDetail(
      params.organizationId,
      params.projectId,
      query.key,
      {
        includePending: query.includePending,
        verifiedUserId: getSessionPrincipal(res)?.userId ?? null,
        actor: actorFromRequest(req, res),
        scope: () => resolveDocsReadScope(req, res, params.organizationId),
      }
    )
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  const query = pageDetailQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.retrieveDetail(
      params.organizationId,
      params.projectId,
      params.pageRef,
      {
        includePending: query.includePending,
        verifiedUserId: getSessionPrincipal(res)?.userId ?? null,
        actor: actorFromRequest(req, res),
        scope: () => resolveDocsReadScope(req, res, params.organizationId),
      }
    )
  )
}

const pageReadsQuerySchema = z.strictObject({
  days: z.coerce.number().int().min(1).max(400).optional(),
  pageRef: z.string().trim().min(1).max(200).optional(),
})

export async function recordPageRead(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await pageReads.recordPageRead(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.pageRef
    ),
    201
  )
}

export async function getPageReads(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = pageReadsQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await pageReads.getPageReadsSummary(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      query
    )
  )
}

export async function stopGeneratingPageKind(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await pageReads.setStoppedPageKind(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      docsStopGeneratingInputSchema.parse(req.body ?? {})
    )
  )
}

export async function listRevisions(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  const query = revisionsQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.listRevisions(
      params.organizationId,
      params.projectId,
      params.pageRef,
      query.limit ?? 25,
      actorFromRequest(req, res)
    )
  )
}

export async function reviewDraft(req: Request, res: Response) {
  const params = pageRefParamsSchema.parse(req.params)
  const query = reviewQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await revisions.getReviewDraft(
      params.organizationId,
      params.projectId,
      params.pageRef,
      query.runId
    )
  )
}

export async function merge(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = mergeBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await mergeService.reconcilePostMerge(
      params.organizationId,
      params.projectId,
      body
    )
  )
}

export async function search(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = searchQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await reads.search(
      params.organizationId,
      params.projectId,
      query.q,
      actorFromRequest(req, res)
    )
  )
}

const entityKeyQuerySchema = z.strictObject({
  key: z.string().trim().min(1).max(500),
})
const errorCodeQuerySchema = z.strictObject({
  code: z.string().trim().min(1).max(200),
})

/** One contract by entity key with its bound page (Phase 13). */
export async function retrieveEntityReference(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = entityKeyQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await referenceReads.retrieveEntityReference(
      params.organizationId,
      params.projectId,
      query.key,
      {
        verifiedUserId: getSessionPrincipal(res)?.userId ?? null,
        actor: actorFromRequest(req, res),
        scope: () => resolveDocsReadScope(req, res, params.organizationId),
      }
    )
  )
}

export async function listErrorReference(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await referenceReads.listErrorReference(
      params.organizationId,
      params.projectId
    )
  )
}

export async function retrieveErrorReference(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = errorCodeQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await referenceReads.retrieveErrorReference(
      params.organizationId,
      params.projectId,
      query.code
    )
  )
}

export async function gaps(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitsService.gaps(
      params.organizationId,
      params.projectId,
      gapsQuerySchema.parse(req.query)
    )
  )
}

export async function checkUnits(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitsService.checkUnits(
      params.organizationId,
      params.projectId,
      docsCheckUnitsInputSchema.parse(req.body)
    )
  )
}

/**
 * Whether a docs write must stay a Run draft, decided from the verified
 * caller and never from the request body (D09): a delegated worker whose
 * grant lacks `documentation.manage` writes drafts that post-merge
 * reconcile promotes.
 */
export function docsWriteIsDraftOnly(res: Response): boolean {
  const delegation = res.locals.projectsDelegation as
    | {
        claims?: {
          scopeRole?: string | null
          capabilities?: readonly string[] | null
        }
      }
    | undefined
  if (!delegation) return false
  const role = delegation.claims?.scopeRole ?? 'worker'
  if (role === 'orchestrator') return false
  const capabilities =
    delegation.claims?.capabilities ?? ROLE_CAPABILITIES.worker
  return !capabilities.includes('documentation.manage')
}

export async function writeUnits(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitsService.writeUnits(
      params.organizationId,
      params.projectId,
      docsWriteUnitsInputSchema.parse(req.body),
      { draftOnly: docsWriteIsDraftOnly(res) }
    )
  )
}

export async function patch(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await applyPatch(
      params.organizationId,
      params.projectId,
      docsApplyPatchInputSchema.parse(req.body)
    )
  )
}

export async function initDocs(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await initDocsService(
      params.organizationId,
      params.projectId,
      docsInitInputSchema.parse(req.body)
    )
  )
}

export async function upsertContracts(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await upsertContractsService(
      params.organizationId,
      params.projectId,
      docsContractsInputSchema.parse(req.body)
    )
  )
}

export async function systemMap(req: Request, res: Response) {
  const params = z
    .object({ organizationId: z.string().min(1) })
    .parse(req.params)
  const readable = (res.locals as Record<string, unknown>)[
    READABLE_DOCS_PROJECT_IDS
  ]
  const readableSet = readable instanceof Set ? (readable as Set<string>) : null
  const resolved = await resolveProjectActor(req, res)
  const actor = {
    ...resolved,
    ...(readableSet ? { readableProjectIds: readableSet } : {}),
  }
  return sendProjectsResult(
    res,
    await readSystemMap(params.organizationId, readableSet, actor)
  )
}

function policyActor(res: Response): string | null {
  const locals = res.locals as {
    projectsAuth?: { userId?: string | null }
    projectsDelegation?: { executionId?: string }
  }
  return (
    locals.projectsAuth?.userId ??
    locals.projectsDelegation?.executionId ??
    null
  )
}

const organizationParamsSchema = z.object({
  organizationId: z.string().trim().min(1),
})

export async function getOrganizationPolicy(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.retrieveOrganizationPolicy(params.organizationId)
  )
}

export async function updateOrganizationPolicy(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = parseRequestInput(docsOrganizationPolicyInputSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await policyService.updateOrganizationPolicy(
      params.organizationId,
      body.data,
      policyActor(res)
    )
  )
}

export async function getProjectPolicy(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.retrieveProjectPolicy(
      params.organizationId,
      params.projectId
    )
  )
}

export async function updateProjectPolicy(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = parseRequestInput(docsProjectPolicyInputSchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await policyService.updateProjectPolicy(
      params.organizationId,
      params.projectId,
      body.data,
      policyActor(res)
    )
  )
}

export async function getEffectivePolicy(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.retrieveEffectivePolicy(
      params.organizationId,
      params.projectId
    )
  )
}
