import { createHash } from 'node:crypto'
import { z } from 'zod'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import {
  DOCS_DEPTHS,
  docsProjectProfileSchema,
  docsUnitSourceSchema,
  docsWriteUnitsResultSchema,
  DOCS_TEMPLATES,
  missingDocsFields,
  type DocsDepth,
  type DocsProjectProfile,
  type DocsWriteUnitsInput,
  type DocsCheckUnitsInput,
  type DocsApplyPatchInput,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { getError } from '../../http/errors.js'
import { publishBatch } from './docs.unit-publication.repository.js'
import { resolveUnitEntity, unitContainerPath } from './docs.unit-entity.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import { resolveForProject } from '../preferences/index.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import { lintUnitWarnings } from './docs.content-contracts.js'

function parseDocsDepth(value: unknown): DocsDepth {
  return typeof value === 'string' &&
    (DOCS_DEPTHS as readonly string[]).includes(value)
    ? (value as DocsDepth)
    : 'standard'
}

const key = (value: string) =>
  `unit-${createHash('sha256').update(value).digest('hex').slice(0, 32)}`
export async function checkState(
  tenantId: string,
  projectId: string,
  input: DocsCheckUnitsInput
) {
  return prisma.$transaction(async (tx) => {
    if (input.profile) {
      await tx.docsProjectConfig.upsert({
        where: { tenantId_projectId: { tenantId, projectId } },
        create: {
          id: generateId('docsProjectConfig'),
          tenantId,
          projectId,
          profile: input.profile,
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
        update: {},
      })
      // Conditional update preserves the first profile even across concurrent checks.
      await tx.docsProjectConfig.updateMany({
        where: { tenantId, projectId, profile: { equals: Prisma.DbNull } },
        data: { profile: input.profile },
      })
    }
    const config = await tx.docsProjectConfig.findFirst({
      where: { tenantId, projectId },
    })
    const rawPages = await tx.docsPage.findMany({
      where: { tenantId, projectId, unitKey: { not: null } },
      select: {
        unitKey: true,
        unitKind: true,
        title: true,
        unitStatus: true,
        sourceAnchors: true,
        entityId: true,
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
        revisions: {
          where: { state: 'draft', awaitingApproval: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            sections: {
              where: { key: 'fields' },
              select: { bodyMarkdown: true },
            },
          },
        },
      },
    })
    const pages = rawPages.map(({ sections, revisions, ...page }) => ({
      ...page,
      fields: parseFieldsMarkdown(
        revisions?.[0]?.sections?.[0]?.bodyMarkdown ??
          sections?.[0]?.bodyMarkdown ??
          null
      ),
    }))
    return {
      profile: config?.profile
        ? (docsProjectProfileSchema.parse(config.profile) as DocsProjectProfile)
        : null,
      repoWrites: config?.repoWrites ?? false,
      pages,
    }
  })
}

export async function writeBatch(
  organizationId: string,
  tenantId: string,
  projectId: string,
  input: DocsWriteUnitsInput
) {
  const preferences = await resolveForProject(organizationId, projectId, [
    'docs.approval',
    'docs.depth',
  ])
  const approvalEnabled =
    (preferences ?? []).find((preference) => preference.key === 'docs.approval')
      ?.value === 'on'
  const depth = parseDocsDepth(
    (preferences ?? []).find((preference) => preference.key === 'docs.depth')
      ?.value
  )
  const fingerprint = fingerprintJsonContract(
    'docs-unit-batch',
    input
  ).fingerprint
  const now = Math.floor(Date.now() / 1000)
  const source = {
    key: 'docs-units',
    rootPath: null,
    vcs: null,
    worktree: null,
    trust: 'client-observed' as const,
    observedAt: now,
  }
  const accepted: DocsWriteUnitsInput['units'] = []
  const errors: Array<{
    unitKey: string
    code: string
    message: string
    httpStatus: number
  }> = []
  const result = await publishBatch(
    organizationId,
    tenantId,
    projectId,
    { batchId: input.batchId, source, patches: [] },
    fingerprint,
    {
      approvalEnabled,
      prepare: async (tx) => {
        await lockDocsHierarchy(tx, tenantId, projectId)
        const src = await tx.projectSource.upsert({
          where: {
            tenantId_projectId_key: { tenantId, projectId, key: source.key },
          },
          create: {
            id: generateId('projectSource'),
            tenantId,
            projectId,
            key: source.key,
            kind: 'workspace',
            observation: source,
            lastObservedAt: BigInt(now),
          },
          update: { observation: source, lastObservedAt: BigInt(now) },
        })
        const config = await tx.docsProjectConfig.findFirst({
          where: { tenantId, projectId },
        })
        const profile = config?.profile
          ? docsProjectProfileSchema.parse(config.profile)
          : null
        const patches: DocsApplyPatchInput[] = []
        const resourceEntities = new Map<string, string>()
        // Resolve resources first so methods can refer to resources in this batch.
        const orderedUnits = [...input.units].sort(
          (a, b) =>
            Number(b.kind === 'sdk-resource') -
            Number(a.kind === 'sdk-resource')
        )
        for (const unit of orderedUnits) {
          const identity = unit.unitKey.slice(unit.kind.length + 1)
          const container = unitContainerPath(identity, profile)
          const containerKey = `module:${container}/index`
          const page = await tx.docsPage.findFirst({
            where: { tenantId, projectId, unitKey: unit.unitKey },
            include: { sections: true },
          })
          const dot = identity.lastIndexOf('.')
          const entity = page?.entityId
            ? { id: page.entityId }
            : await resolveUnitEntity(tx, {
                tenantId,
                projectId,
                now,
                entityKey: key(unit.unitKey),
                unit,
                profile,
                resourceEntityId:
                  dot < 0
                    ? undefined
                    : resourceEntities.get(identity.slice(0, dot)),
              })
          if (!entity) {
            const error = getError('projects/docs-unit-owner-not-found')
            errors.push({
              unitKey: unit.unitKey,
              code: error.code,
              message: error.message,
              httpStatus: error.httpStatus,
            })
            continue
          }
          if (page && !page.entityId)
            await tx.docsPage.update({
              where: { id: page.id },
              data: { entityId: entity.id },
            })
          accepted.push(unit)
          if (unit.kind === 'sdk-resource')
            resourceEntities.set(identity, entity.id)
          let parent = await tx.docsPage.findFirst({
            where: { tenantId, projectId, unitKey: containerKey },
          })
          if (!parent && unit.unitKey !== containerKey)
            parent = await tx.docsPage.create({
              data: {
                id: generateId('docsPage'),
                tenantId,
                projectId,
                key: key(containerKey),
                title: container,
                summary: `Documentation for ${container}`.slice(0, 160),
                mode: 'explanation',
                audience: 'developer',
                unitKind: 'module',
                unitKey: containerKey,
                unitStatus: 'stub',
                createdAt: BigInt(now),
                updatedAt: BigInt(now),
              },
            })
          const sources = unit.sources.map(({ path, symbol, hash }) => ({
            sourceId: src.id,
            path,
            ...(symbol ? { symbol } : {}),
            ...(hash ? { revision: hash } : {}),
          }))
          const sections = [
            {
              heading: 'Structured fields',
              markdown:
                '```json\n' + JSON.stringify(unit.fields, null, 2) + '\n```',
            },
            ...unit.sections,
          ].map((section, order) => {
            const sectionKey = order === 0 ? 'fields' : `section-${order}`
            return {
              key: sectionKey,
              title: section.heading,
              order,
              owner: 'authored' as const,
              bodyMarkdown: section.markdown,
              contentFormat: 'markdown' as const,
              expectedVersion:
                page?.sections.find((s) => s.key === sectionKey)?.version ??
                null,
              provenance: {
                origin:
                  unit.confidence === 'observed'
                    ? ('code-derived' as const)
                    : ('agent-inferred' as const),
                trust: 'client-observed' as const,
                sources,
                verifiedAt: now,
                scope: 'area' as const,
                reviewState: 'unreviewed' as const,
              },
            }
          })
          patches.push({
            operation: 'patch',
            ...(page
              ? {
                  pageRef: page.id,
                  expectedStructureVersion: page.structureVersion,
                }
              : {
                  createPage: {
                    key: key(unit.unitKey),
                    title: unit.title,
                    summary: unit.summary,
                    entityId: entity.id,
                    mode: DOCS_TEMPLATES[unit.kind].mode,
                    audience: 'developer',
                    visibility: 'internal',
                    parentPageId: parent?.id,
                  },
                }),
            sections,
            runId: null,
            ...(input.executionId ? { executionId: input.executionId } : {}),
            draftedBy: { kind: 'execution', id: input.executionId ?? null },
          })
        }
        return {
          batchId: input.batchId,
          sourceId: src.id,
          source,
          patches,
        }
      },
      finalize: async (tx) => {
        const published = []
        for (const unit of accepted) {
          const target = await tx.docsPage.findFirstOrThrow({
            where: {
              tenantId,
              projectId,
              OR: [{ unitKey: unit.unitKey }, { key: key(unit.unitKey) }],
            },
          })
          const page = await tx.docsPage.update({
            where: { id: target.id },
            data: {
              title: unit.title,
              summary: unit.summary,
              unitKind: unit.kind,
              unitKey: unit.unitKey,
              unitStatus: 'draft',
              sourceAnchors: unit.sources,
            },
          })
          published.push({
            unitKey: unit.unitKey,
            pageId: page.id,
            status: approvalEnabled ? 'awaiting-approval' : 'draft',
            missingFields: missingDocsFields(unit.kind, unit.fields, depth),
            warnings: lintUnitWarnings(unit),
          })
        }
        return {
          published,
          errors,
          replayed: false,
          approvalEnabled,
          depth,
        }
      },
    }
  )
  return docsWriteUnitsResultSchema.parse(result)
}
export function anchors(
  value: unknown
): z.infer<typeof docsUnitSourceSchema>[] {
  return zAnchors(value)
}
function zAnchors(value: unknown) {
  return Array.isArray(value)
    ? value.flatMap((v) => {
        const parsed = docsUnitSourceSchema.safeParse(v)
        return parsed.success ? [parsed.data] : []
      })
    : []
}
