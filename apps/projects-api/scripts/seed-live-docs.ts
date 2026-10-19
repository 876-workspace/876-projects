/**
 * M8 Live baseline seeder. Idempotent: re-running with identical content
 * writes nothing; changed section bodies publish a new revision.
 *
 * Writes, per Live entity: the SoftwareEntity stub (origin 'seed', never
 * overwritten once an agent or reviewer touches it) plus root path bindings.
 * Writes, per Live doc page: the DocsPage, its authored sections, a
 * published DocsRevision snapshotting the sections, and the page hierarchy.
 *
 * Search documents and generated sources are owned by later milestones and
 * are intentionally not written here.
 *
 * Usage:
 *   pnpm --filter @876/projects-api exec tsx scripts/seed-live-docs.ts \
 *     --org org_1 --project prj_1 --repository repo_1 \
 *     --application-key acme-app [--actor usr_1]
 *
 * Requires PROJECTS_DATABASE_URL. The application anchor must already exist
 * (M7 structural seed); the script parents `live-runtime` under it.
 */
import { createHash } from 'node:crypto'

import { prisma, disconnectDb } from '../src/db/index.js'
import { generateId } from '../src/platform/ids.js'
import { nowUnixSeconds } from '../src/platform/timestamps.js'
import * as tenants from '../src/modules/tenants/index.js'
import * as projects from '../src/modules/projects/index.js'
import * as delivery from '../src/modules/delivery/index.js'
import * as softwareRepository from '../src/modules/software/software.repository.js'
import {
  LIVE_ENTITY_SEED,
  assertLiveEntitySeedValid,
} from '../src/modules/docs/live-entities.js'
import {
  LIVE_DOC_PAGES,
  liveDocPageSyncStatus,
} from '../src/modules/docs/live-baseline.js'

function arg(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? null : (process.argv[index + 1] ?? null)
}

async function main() {
  const org = arg('org')
  const projectRef = arg('project')
  const repositoryId = arg('repository')
  const applicationKey = arg('application-key')
  const actor = arg('actor')
  if (!org || !projectRef || !repositoryId || !applicationKey) {
    console.error(
      'Usage: seed-live-docs.ts --org <id> --project <ref> --repository <id> --application-key <key> [--actor <userId>]'
    )
    process.exitCode = 2
    return
  }
  assertLiveEntitySeedValid()

  const tenant = await tenants.resolveTenant(org)
  if (!tenant) throw new Error(`Unknown organization ${org}.`)
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project) throw new Error(`Unknown project ${projectRef}.`)
  const linked = await delivery.listProjectRepositories(org, project.id)
  if (
    linked.error ||
    !linked.data.some((item) => item.repositoryId === repositoryId)
  )
    throw new Error(
      `Repository ${repositoryId} is not linked to ${projectRef}.`
    )
  const anchor = await softwareRepository.getByKey(
    tenant.id,
    project.id,
    applicationKey
  )
  if (!anchor || anchor.kind !== 'application')
    throw new Error(
      `Application anchor "${applicationKey}" is missing; run the M7 structural seed first.`
    )

  const now = BigInt(nowUnixSeconds())
  const entityIds = new Map<string, string>()
  let entitiesCreated = 0
  for (const definition of LIVE_ENTITY_SEED) {
    const parentId =
      definition.parentKey === null
        ? anchor.id
        : (entityIds.get(definition.parentKey) ?? null)
    if (!parentId)
      throw new Error(`Parent "${definition.parentKey}" was not seeded.`)
    const found = await softwareRepository.getByKey(
      tenant.id,
      project.id,
      definition.key
    )
    const entity =
      found ??
      (await softwareRepository.create({
        id: generateId('softwareEntity'),
        tenantId: tenant.id,
        projectId: project.id,
        key: definition.key,
        name: definition.name,
        aliases: [],
        kind: definition.kind,
        profile: definition.profile,
        summary: definition.summary,
        lifecycle: 'active',
        docDepth: 'stub',
        reviewState: 'proposed',
        origin: 'seed',
        evidenceSource: 'repository',
        confidence: 'medium',
        verificationState: 'inferred',
        parentEntityId: parentId,
        docPageId: null,
        clientVisible: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      }))
    if (!found) entitiesCreated += 1
    entityIds.set(definition.key, entity.id)

    for (const binding of definition.bindings) {
      const identityKey = createHash('sha256')
        .update(JSON.stringify([repositoryId, 'path', binding.locator, null]))
        .digest('hex')
      const row = await softwareRepository.upsertBinding({
        id: generateId('softwareBinding'),
        tenantId: tenant.id,
        repositoryId,
        kind: 'path',
        locator: binding.locator,
        identityKey,
        symbolName: null,
        symbolKind: null,
        language: null,
        createdAt: now,
      })
      await softwareRepository.createBindingLink({
        id: generateId('softwareBindingLink'),
        tenantId: tenant.id,
        projectId: project.id,
        bindingId: row.id,
        ownerType: 'software-entity',
        ownerId: entity.id,
        role: 'implementation',
        label: 'root:live',
        rangeStart: null,
        rangeEnd: null,
        evidenceSource: 'repository',
        confidence: 'medium',
        verificationState: 'inferred',
        observedRevision: null,
        observedContentHash: null,
        freshness: 'unverified',
        createdAt: now,
        updatedAt: now,
      })
    }
  }

  let pagesCreated = 0
  let revisionsPublished = 0
  const pageIds = new Map<string, string>()
  for (const definition of LIVE_DOC_PAGES) {
    const entityId =
      definition.entityKey === null
        ? null
        : (entityIds.get(definition.entityKey) ?? null)
    const sourceReferences = [
      ...new Set(
        definition.sections.flatMap((section) => section.sourceReferences ?? [])
      ),
    ]
    if (definition.entityKey !== null && !entityId)
      throw new Error(`Entity "${definition.entityKey}" was not seeded.`)
    const parentPageId =
      definition.parentKey === null
        ? null
        : (pageIds.get(definition.parentKey) ?? null)
    if (definition.parentKey !== null && !parentPageId)
      throw new Error(`Parent page "${definition.parentKey}" was not seeded.`)

    const found = await prisma.docsPage.findFirst({
      where: {
        tenantId: tenant.id,
        projectId: project.id,
        key: definition.key,
      },
      include: { sections: true },
    })
    if (found) {
      const metadata = {
        title: definition.title,
        summary: definition.summary,
        sourceReferences,
        entityId,
        mode: definition.mode,
        audience: definition.audience,
        parentPageId,
        navigationOrder: definition.navigationOrder,
      }
      const syncStatus = liveDocPageSyncStatus(
        found,
        metadata,
        found.sections,
        definition.sections
      )
      pageIds.set(definition.key, found.id)
      if (syncStatus === 'unchanged') continue
      if (syncStatus === 'metadata') {
        await prisma.docsPage.update({
          where: { id: found.id },
          data: { ...metadata, updatedAt: now },
        })
        continue
      }

      const revisionId = generateId('docsRevision')
      const expectedKeys = new Set(
        definition.sections.map((section) => section.key)
      )
      const preservedSections = found.sections.filter(
        (section) => !expectedKeys.has(section.key)
      )
      await prisma.docsRevision.create({
        data: {
          id: revisionId,
          tenantId: tenant.id,
          projectId: project.id,
          pageId: found.id,
          state: 'published',
          draftedByKind: 'user',
          draftedById: actor,
          createdAt: now,
          publishedAt: now,
          sections: {
            create: [
              ...definition.sections.map((section, index) => {
                const row = found.sections.find((s) => s.key === section.key)
                const unchanged =
                  row !== undefined &&
                  row.title === section.title &&
                  row.order === index &&
                  row.bodyMarkdown === section.bodyMarkdown &&
                  row.contentFormat === 'markdown'
                return {
                  id: generateId('docsRevisionSection'),
                  sectionId: row?.id ?? null,
                  key: section.key,
                  title: section.title,
                  order: index,
                  owner: 'authored',
                  bodyMarkdown: section.bodyMarkdown,
                  contentFormat: 'markdown',
                  version: unchanged ? row.version : (row?.version ?? 0) + 1,
                }
              }),
              ...preservedSections.map((section) => ({
                id: generateId('docsRevisionSection'),
                sectionId: section.id,
                key: section.key,
                title: section.title,
                order: section.order,
                owner: section.owner,
                bodyMarkdown: section.bodyMarkdown,
                contentFormat: section.contentFormat,
                version: section.version,
              })),
            ],
          },
        },
      })
      for (const [index, section] of definition.sections.entries()) {
        const row = found.sections.find((s) => s.key === section.key)
        const unchanged =
          row !== undefined &&
          row.title === section.title &&
          row.order === index &&
          row.bodyMarkdown === section.bodyMarkdown &&
          row.contentFormat === 'markdown'
        if (unchanged) continue
        if (row) {
          await prisma.docsSection.update({
            where: { id: row.id },
            data: {
              title: section.title,
              order: index,
              bodyMarkdown: section.bodyMarkdown,
              contentFormat: 'markdown',
              version: row.version + 1,
              updatedAt: now,
            },
          })
        } else {
          await prisma.docsSection.create({
            data: {
              id: generateId('docsSection'),
              tenantId: tenant.id,
              projectId: project.id,
              pageId: found.id,
              key: section.key,
              title: section.title,
              order: index,
              owner: 'authored',
              bodyMarkdown: section.bodyMarkdown,
              contentFormat: 'markdown',
              visibility: 'internal',
              version: 1,
              createdAt: now,
              updatedAt: now,
            },
          })
        }
      }
      await prisma.docsPage.update({
        where: { id: found.id },
        data: {
          ...metadata,
          publishedRevisionId: revisionId,
          updatedAt: now,
        },
      })
      revisionsPublished += 1
      continue
    }

    const pageId = generateId('docsPage')
    const revisionId = generateId('docsRevision')
    await prisma.docsPage.create({
      data: {
        id: pageId,
        tenantId: tenant.id,
        projectId: project.id,
        key: definition.key,
        title: definition.title,
        summary: definition.summary,
        sourceReferences,
        entityId,
        mode: definition.mode,
        audience: definition.audience,
        visibility: 'internal',
        lifecycle: 'active',
        parentPageId,
        navigationOrder: definition.navigationOrder,
        publishedRevisionId: revisionId,
        createdAt: now,
        updatedAt: now,
        sections: {
          create: definition.sections.map((section, index) => ({
            id: generateId('docsSection'),
            tenantId: tenant.id,
            projectId: project.id,
            key: section.key,
            title: section.title,
            order: index,
            owner: 'authored',
            bodyMarkdown: section.bodyMarkdown,
            contentFormat: 'markdown',
            visibility: 'internal',
            version: 1,
            createdAt: now,
            updatedAt: now,
          })),
        },
        revisions: {
          create: {
            id: revisionId,
            tenantId: tenant.id,
            projectId: project.id,
            state: 'published',
            draftedByKind: 'user',
            draftedById: actor,
            createdAt: now,
            publishedAt: now,
            sections: {
              create: definition.sections.map((section, index) => ({
                id: generateId('docsRevisionSection'),
                key: section.key,
                title: section.title,
                order: index,
                owner: 'authored',
                bodyMarkdown: section.bodyMarkdown,
                contentFormat: 'markdown',
                version: 1,
              })),
            },
          },
        },
      },
    })
    pageIds.set(definition.key, pageId)
    pagesCreated += 1
  }

  const docsConfig = await prisma.docsProjectConfig.findFirst({
    where: { tenantId: tenant.id, projectId: project.id },
  })
  if (!docsConfig) {
    await prisma.docsProjectConfig.create({
      data: {
        id: generateId('docsProjectConfig'),
        tenantId: tenant.id,
        projectId: project.id,
        archetypes: ['projects-app'],
        categoryGroups: [
          'Start here',
          'Product',
          'Workflows',
          'Developer',
          'AI execution',
          'Live',
          'Operations',
          'Architecture',
        ],
        updatedAt: now,
      },
    })
  }

  for (const definition of LIVE_DOC_PAGES) {
    if (definition.entityKey === null) continue
    await softwareRepository.setDocDepth(
      tenant.id,
      project.id,
      entityIds.get(definition.entityKey)!,
      'documented',
      pageIds.get(definition.key)!
    )
  }
  console.log(
    JSON.stringify({
      entitiesCreated,
      entitiesEnsured: LIVE_ENTITY_SEED.length,
      pagesCreated,
      pagesEnsured: LIVE_DOC_PAGES.length,
      revisionsPublished,
    })
  )
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => disconnectDb())
