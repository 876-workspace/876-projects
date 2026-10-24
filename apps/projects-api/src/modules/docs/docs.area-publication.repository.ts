import type { z } from 'zod'
import {
  docsAreaBatchInputSchema,
  docsAreaPrepareInputSchema,
  docsSourceEvidenceSchema,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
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
import { publishRevision } from './docs.revisions.repository.js'
import { lintPatchSections } from './docs.content-contracts.js'
import * as software from '../software/index.js'

export async function prepareSession(
  tenantId: string,
  projectId: string,
  input: z.infer<typeof docsAreaPrepareInputSchema>
) {
  return prisma.$transaction(async (tx) => {
    await resolvePublicationTx(tx, tenantId, projectId, {
      source: input.source,
      sourceId: input.sourceId,
    })
    const now = Math.floor(Date.now() / 1000)
    const fingerprint = fingerprintJsonContract(
      'docs-source-observation',
      input.source
    ).fingerprint
    const row = await tx.docsAreaSession.create({
      data: {
        id: generateId('docsAreaSession'),
        tenantId,
        projectId,
        sourceId: input.sourceId,
        observation: input.source,
        fingerprint,
        topic: input.topic,
        scope: input.scopeHints,
        orientation: input.orientation,
        createdAt: BigInt(now),
      },
    })
    return {
      id: row.id,
      sourceId: row.sourceId,
      source: input.source,
      fingerprint,
      topic: row.topic,
      scopeHints: input.scopeHints,
      orientation: row.orientation,
      createdAt: now,
    }
  })
}

async function validateBatch(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  input: z.infer<typeof docsAreaBatchInputSchema>,
  orientation: boolean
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
      'Area batch exceeds the source evidence budget.'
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
        'Area learning uses its prepare session, not an implementation Run.'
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
    if (
      orientation &&
      (key !== 'start-here' ||
        !patch.createPage ||
        patch.sections.some(
          (s) =>
            s.provenance?.scope !== 'orientation' ||
            s.provenance.reviewState !== 'unreviewed'
        ))
    )
      throw new PublicationEvidenceError(
        'Orientation creates one unreviewed start-here page.'
      )
    if (
      patch.createPage &&
      (await tx.docsPage.findFirst({ where: { projectId, key } }))
    )
      throw new PublicationEvidenceError('New page key already exists.')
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
      ).errors.length
    )
      throw new PublicationEvidenceError(
        'Batch contains invalid documentation content.'
      )
  }
}

export async function publishBatch(
  organizationId: string,
  tenantId: string,
  projectId: string,
  input: z.infer<typeof docsAreaBatchInputSchema>,
  fingerprint: string,
  unitHooks?: {
    prepare: (
      tx: Prisma.TransactionClient
    ) => Promise<z.infer<typeof docsAreaBatchInputSchema>>
    finalize: (tx: Prisma.TransactionClient) => Promise<Prisma.InputJsonObject>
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
        if (replay.requestFingerprint !== fingerprint)
          throw new PublicationEvidenceError(
            'Batch ID reused with different semantic content.'
          )
        return unitHooks
          ? { ...(replay.result as Prisma.JsonObject), replayed: true }
          : replay.result
      }
      if (unitHooks) input = await unitHooks.prepare(tx)
      const session = await tx.docsAreaSession.findFirst({
        where: { id: input.areaSessionId, tenantId, projectId },
      })
      if (!session)
        throw new PublicationEvidenceError(
          'Prepare session does not belong to this Project.'
        )
      const examined = docsSourceEvidenceSchema.parse(session.observation)
      if (examined.key !== input.source.key)
        throw new PublicationEvidenceError(
          'Completion workspace differs from the examined source.'
        )
      const unchanged =
        examined.vcs?.revision === input.source.vcs?.revision &&
        examined.worktree?.clean === true &&
        input.source.worktree?.clean === true &&
        examined.worktree.scope === input.source.worktree.scope
      const publication = await resolvePublicationTx(tx, tenantId, projectId, {
        source: examined,
        sourceId: session.sourceId,
        areaSessionId: session.id,
        completionSource: input.source,
        ...(!unchanged ? { requested: 'workspace-observation' as const } : {}),
      })
      await lockDocsHierarchy(tx, tenantId, projectId)
      await validateBatch(tx, tenantId, projectId, input, session.orientation)
      const drafts = []
      for (const patch of input.patches) {
        const result = await applyPatch(organizationId, projectId, patch, {
          tenant: { id: tenantId },
          project: { id: projectId },
          transaction: tx,
        })
        if (result.error || result.data.operation !== 'patch')
          throw new PublicationEvidenceError(
            result.error?.message ?? 'Cannot stage area patch.'
          )
        drafts.push(result.data)
      }
      for (const draft of drafts) {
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
            sourceId: session.sourceId,
            areaSessionId: session.id,
            completionSource: input.source,
            now: BigInt(Math.floor(Date.now() / 1000)),
          },
          tx
        )
        if (!result)
          throw new PublicationEvidenceError(
            'Area publication conflict; entire batch rolled back.'
          )
        const page = await tx.docsPage.findUniqueOrThrow({
          where: { id: draft.pageId },
        })
        if (page.entityId)
          await software.setEntityDocDepth(
            tenantId,
            projectId,
            page.entityId,
            'documented',
            page.id,
            tx
          )
      }
      const result = unitHooks
        ? await unitHooks.finalize(tx)
        : {
            batchId: input.batchId,
            areaSessionId: session.id,
            published: drafts.map((d) => d.pageKey),
            revisions: drafts.map((d) => d.revisionId),
            boundary: publication.boundary,
            evidence: publication.evidence,
          }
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
