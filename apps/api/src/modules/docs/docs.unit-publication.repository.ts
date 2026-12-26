import type {
  DocsApplyPatchInput,
  DocsSourceEvidence,
} from '@876/projects/contracts'
import { docsWriteUnitsResultSchema } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  lockDocsHierarchy,
  canReparentPage,
} from './docs.hierarchy.repository.js'
import {
  resolvePublicationTx,
  PublicationEvidenceError,
} from './docs.publication.repository.js'
import { applyPatch } from './docs.apply.js'
import {
  publishRevision,
  discardRevision,
} from './docs.revisions.repository.js'
import { lintPatchSections } from './docs.content-contracts.js'

type UnitBatch = {
  batchId: string
  sourceId?: string
  source: DocsSourceEvidence
  patches: DocsApplyPatchInput[]
}

async function validateBatch(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  input: UnitBatch
) {
  const targets = new Set<string>()
  const sourceIds = [
    ...new Set(
      input.patches.flatMap((patch) =>
        patch.sections.flatMap(
          (section) =>
            section.provenance?.sources.flatMap((source) =>
              source.sourceId ? [source.sourceId] : []
            ) ?? []
        )
      )
    ),
  ]
  if (sourceIds.length > 50)
    throw new PublicationEvidenceError(
      'Unit batch exceeds the source evidence budget.'
    )
  const ownedSources = new Set(
    (
      await tx.projectSource.findMany({
        where: { tenantId, projectId, id: { in: sourceIds } },
        select: { id: true },
      })
    ).map((source) => source.id)
  )
  for (const patch of input.patches) {
    if (patch.runId)
      throw new PublicationEvidenceError(
        'Unit publication does not use an implementation Run.'
      )
    const page = patch.pageRef
      ? await tx.docsPage.findFirst({
          where: {
            tenantId,
            projectId,
            OR: [{ id: patch.pageRef }, { key: patch.pageRef }],
          },
        })
      : null
    const key = patch.createPage?.key ?? page?.key
    if (!key || targets.has(key))
      throw new PublicationEvidenceError(
        'Batch targets must resolve to distinct Project pages.'
      )
    targets.add(key)
    if (page && page.archivedAt != null)
      throw new PublicationEvidenceError(
        'Cannot write to an archived documentation page. Restore or delete it first.'
      )
    if (patch.createPage) {
      const existingByKey = await tx.docsPage.findFirst({
        where: { tenantId, projectId, key },
        select: { id: true, archivedAt: true },
      })
      if (existingByKey)
        throw new PublicationEvidenceError(
          existingByKey.archivedAt != null
            ? 'An archived documentation page already uses this key. Restore or delete it first.'
            : 'New page key already exists.'
        )
    }
    if (patch.pageRef && !page)
      throw new PublicationEvidenceError('Page must belong to this Project.')
    const parentId =
      patch.parentPageId !== undefined
        ? patch.parentPageId
        : patch.createPage?.parentPageId
    if (
      parentId &&
      !(await canReparentPage(
        tx,
        tenantId,
        projectId,
        page?.id ?? '',
        parentId
      ))
    )
      throw new PublicationEvidenceError('Invalid parent hierarchy.')
    const sections = page
      ? await tx.docsSection.findMany({
          where: { pageId: page.id },
          include: { generatedSource: true },
        })
      : []
    let structural = parentId !== undefined
    for (const section of patch.sections) {
      const provenance = section.provenance
      if (
        !provenance ||
        !provenance.sources.length ||
        provenance.trust === 'provider-verified'
      )
        throw new PublicationEvidenceError(
          'Learning sections require authored evidence.'
        )
      for (const source of provenance.sources)
        if (source.sourceId && !ownedSources.has(source.sourceId))
          throw new PublicationEvidenceError(
            'Section source must belong to this Project.'
          )
      const live = sections.find((s) =>
        section.sectionId ? s.id === section.sectionId : s.key === section.key
      )
      if (
        section.owner.startsWith('generated-') ||
        live?.owner.startsWith('generated-') ||
        live?.generatedSource?.generator === 'error-catalog'
      )
        throw new PublicationEvidenceError(
          'Generated ownership cannot be changed by learning.'
        )
      if (
        (live && live.version !== section.expectedVersion) ||
        (section.sectionId && !live)
      )
        throw new PublicationEvidenceError('Section version conflict.')
      if (
        !live ||
        live.order !== section.order ||
        live.key !== section.key ||
        section.remove
      )
        structural = true
    }
    if (
      page &&
      structural &&
      patch.expectedStructureVersion !== page.structureVersion
    )
      throw new PublicationEvidenceError('Structure version conflict.')
    if (
      lintPatchSections(
        patch.sections
          .filter((s) => !s.remove)
          .map((s) => ({
            key: s.key,
            title: s.title,
            bodyMarkdown: s.bodyMarkdown,
          }))
      ).errors.some((e) => e.code !== 'empty-section')
    )
      throw new PublicationEvidenceError(
        'Batch contains invalid documentation content.'
      )
  }
}

const DRAFT_NEEDS_RUN =
  'Draft documentation needs a Run; start your session on the Run first.'

async function resolveDraftRunTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string | null
): Promise<{ runId: string; executionId: string }> {
  const execution = executionId
    ? await tx.execution.findFirst({
        where: { tenantId, id: executionId },
        select: { runId: true },
      })
    : null
  if (!executionId || !execution?.runId)
    throw new PublicationEvidenceError(DRAFT_NEEDS_RUN)
  return { runId: execution.runId, executionId }
}

export async function publishBatch(
  organizationId: string,
  tenantId: string,
  projectId: string,
  input: UnitBatch,
  fingerprint: string,
  unitHooks: {
    approvalEnabled: boolean
    /**
     * Set from the verified caller (D09): a delegated worker without
     * `documentation.manage`. Staged revisions stay Run drafts that
     * post-merge reconcile promotes, never published here.
     */
    draftOnly?: boolean
    /** The verified Execution behind a draft-only write. */
    executionId?: string | null
    prepare: (tx: Prisma.TransactionClient) => Promise<UnitBatch>
    finalize: (
      tx: Prisma.TransactionClient,
      drafts: Array<{ pageId: string; revisionId: string }>
    ) => Promise<Prisma.InputJsonObject>
  }
) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + ':batch:' + input.batchId}))`
      )
      const replay = await tx.docsPublicationBatch.findUnique({
        where: {
          tenantId_projectId_batchId: {
            tenantId,
            projectId,
            batchId: input.batchId,
          },
        },
      })
      if (replay) {
        const result = docsWriteUnitsResultSchema.safeParse(replay.result)
        if (!result.success)
          throw new PublicationEvidenceError(
            'This batch was already processed, but its stored result cannot be replayed. Inspect the documentation pages before using a new batch ID.'
          )
        // Old all-refused batches have no revisions to protect.
        if (
          result.data.published.length === 0 &&
          result.data.errors.length > 0
        ) {
          await tx.docsPublicationBatch.delete({ where: { id: replay.id } })
        } else {
          if (replay.requestFingerprint !== fingerprint)
            throw new PublicationEvidenceError(
              'Batch ID reused with different semantic content.'
            )
          return { ...result.data, replayed: true }
        }
      }
      input = await unitHooks.prepare(tx)
      const examined = input.source
      const publication = await resolvePublicationTx(tx, tenantId, projectId, {
        source: examined,
        sourceId: input.sourceId,
        requested: 'workspace-observation',
      })
      await lockDocsHierarchy(tx, tenantId, projectId)
      await validateBatch(tx, tenantId, projectId, input)
      const draftRun = unitHooks.draftOnly
        ? await resolveDraftRunTx(tx, tenantId, unitHooks.executionId ?? null)
        : null
      const drafts = []
      for (const patch of input.patches) {
        if (patch.pageRef) {
          const pending = await tx.docsRevision.findMany({
            where: {
              tenantId,
              projectId,
              page: { OR: [{ id: patch.pageRef }, { key: patch.pageRef }] },
              state: 'draft',
              awaitingApproval: true,
            },
          })
          for (const revision of pending)
            await discardRevision(tenantId, projectId, revision.id, tx)
        }
        const result = await applyPatch(organizationId, projectId, patch, {
          tenant: { id: tenantId },
          project: { id: projectId },
          transaction: tx,
        })
        if (result.error || result.data.operation !== 'patch')
          throw new PublicationEvidenceError(
            result.error?.message ?? 'Cannot stage unit patch.'
          )
        drafts.push(result.data)
      }
      for (const draft of drafts) {
        if (unitHooks.approvalEnabled || draftRun) {
          // Approval wins when on; otherwise a draft-only write stays a Run
          // draft with its runId so reconcilePostMerge promotes it.
          await tx.docsRevision.update({
            where: { id: draft.revisionId },
            data: {
              state: 'draft',
              awaitingApproval: unitHooks.approvalEnabled,
              runId: draftRun?.runId ?? null,
              ...(draftRun ? { executionId: draftRun.executionId } : {}),
              publicationBoundary: publication.boundary,
              publicationRevision: publication.revision,
              publicationEvidence: publication.evidence,
            },
          })
          continue
        }
        const result = await publishRevision(
          tenantId,
          projectId,
          draft.pageId,
          draft.revisionId,
          {
            mergeRevision: null,
            publicationBoundary: publication.boundary,
            publicationRevision: publication.revision,
            source: examined,
            sourceId: input.sourceId,
            completionSource: input.source,
            now: BigInt(Math.floor(Date.now() / 1000)),
          },
          tx
        )
        if (!result)
          throw new PublicationEvidenceError(
            'Unit publication conflict; entire batch rolled back.'
          )
      }
      const result = await unitHooks.finalize(tx, drafts)
      // Refusals must commit for escalation, but only a write reserves the ID.
      if (drafts.length === 0) return result
      await tx.docsPublicationBatch.create({
        data: {
          id: generateId('docsPublicationBatch'),
          tenantId,
          projectId,
          batchId: input.batchId,
          requestFingerprint: fingerprint,
          result,
          createdAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      })
      return result
    },
    { timeout: 30000 }
  )
}
