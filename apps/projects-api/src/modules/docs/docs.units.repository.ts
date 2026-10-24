import { createHash } from 'node:crypto'
import { z } from 'zod'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import {
  docsProjectProfileSchema,
  docsUnitSourceSchema,
  docsWriteUnitsResultSchema,
  DOCS_TEMPLATES,
  type DocsProjectProfile,
  type DocsWriteUnitsInput,
  type DocsCheckUnitsInput,
  type DocsApplyPatchInput,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { publishBatch } from './docs.area-publication.repository.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'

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
    const pages = await tx.docsPage.findMany({
      where: { tenantId, projectId, unitKey: { not: null } },
      select: {
        unitKey: true,
        unitKind: true,
        title: true,
        unitStatus: true,
        sourceAnchors: true,
      },
    })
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
  const fingerprint = fingerprintJsonContract(
    'docs-area-batch',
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
  const result = await publishBatch(
    organizationId,
    tenantId,
    projectId,
    { batchId: input.batchId, areaSessionId: '', source, patches: [] },
    fingerprint,
    {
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
        const session = await tx.docsAreaSession.create({
          data: {
            id: generateId('docsAreaSession'),
            tenantId,
            projectId,
            sourceId: src.id,
            observation: source,
            fingerprint: fingerprintJsonContract(
              'docs-source-observation',
              source
            ).fingerprint,
            topic: 'Documentation units',
            scope: input.units.flatMap((u) => u.sources.map((s) => s.path)),
            createdAt: BigInt(now),
          },
        })
        const config = await tx.docsProjectConfig.findFirst({
          where: { tenantId, projectId },
        })
        const profile = config?.profile
          ? docsProjectProfileSchema.parse(config.profile)
          : null
        const patches: DocsApplyPatchInput[] = []
        for (const unit of input.units) {
          const identity = unit.unitKey.slice(unit.kind.length + 1)
          const container =
            profile?.containers
              .filter((c) => identity.startsWith(c.path + '/'))
              .sort((a, b) => b.path.length - a.path.length)[0]?.path ??
            identity.slice(0, identity.lastIndexOf('/'))
          const containerKey = `module:${container}/index`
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
          const page = await tx.docsPage.findFirst({
            where: { tenantId, projectId, unitKey: unit.unitKey },
            include: { sections: true },
          })
          // Reference modes retain the existing software-entity binding invariant.
          const entity = await tx.softwareEntity.upsert({
            where: {
              tenantId_projectId_key: {
                tenantId,
                projectId,
                key: key(unit.unitKey),
              },
            },
            create: {
              id: generateId('softwareEntity'),
              tenantId,
              projectId,
              key: key(unit.unitKey),
              name: unit.title,
              kind: 'module',
              profile: 'generic',
              origin: 'agent',
              evidenceSource:
                unit.confidence === 'observed'
                  ? 'repository'
                  : 'agent-inference',
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
            update: {},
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
            draftedBy: { kind: 'execution', id: null },
          })
        }
        return {
          batchId: input.batchId,
          areaSessionId: session.id,
          source,
          patches,
        }
      },
      finalize: async (tx) => {
        const published = []
        for (const unit of input.units) {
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
            status: 'draft',
          })
        }
        return { published, replayed: false }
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
