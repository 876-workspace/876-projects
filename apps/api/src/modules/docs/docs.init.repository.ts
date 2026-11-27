import { createHash } from 'node:crypto'
import {
  DOCS_TEMPLATES,
  type DocsInitResult,
  type DocsUnitKind,
  type SoftwareEntityKind,
  type SoftwareProfile,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { bindingIdentityKey } from '../software/software.binding-identity.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'

export interface InitStub {
  kind: DocsUnitKind
  unitKey: string
  title: string
}
export interface InitPlan {
  entities: {
    container: string
    name: string
    key: string
    kind: SoftwareEntityKind
    profile: SoftwareProfile
    anchor: string
    parentKey?: string
    summary?: string
    attributes?: { moduleKey: string }
    stubs: InitStub[]
  }[]
  skipped: DocsInitResult['skipped']
}

/** Same derivation as docs.units.repository so unit pages share one key space. */
const pageKey = (unitKey: string) =>
  `unit-${createHash('sha256').update(unitKey).digest('hex').slice(0, 32)}`

export async function applyPlan(input: {
  tenantId: string
  projectId: string
  repositoryId: string | null
  plan: InitPlan
  dryRun: boolean
  section: { key: string; title: string; markdown: string }
}): Promise<Pick<DocsInitResult, 'entities' | 'stubs'>> {
  const { tenantId, projectId, repositoryId, dryRun } = input
  const now = Math.floor(Date.now() / 1000)
  const bigNow = BigInt(now)
  return prisma.$transaction(async (tx) => {
    if (!dryRun) await lockDocsHierarchy(tx, tenantId, projectId)
    const entities: DocsInitResult['entities'] = []
    const stubs: DocsInitResult['stubs'] = []
    const resolved = new Map<string, { id: string; key: string }>()
    for (const planned of input.plan.entities) {
      const rooted = !planned.parentKey && planned.container !== '.'
      const parent = planned.parentKey
        ? resolved.get(planned.parentKey)
        : undefined
      const key =
        planned.parentKey && parent
          ? `${parent.key}-${planned.attributes!.moduleKey}`
          : planned.key
      const identityKey = rooted
        ? bindingIdentityKey(projectId, repositoryId, 'path', planned.container)
        : null
      // An existing path binding for the container wins over key matching.
      const boundLink = identityKey
        ? await tx.softwareBindingLink.findFirst({
            where: {
              tenantId,
              projectId,
              ownerType: 'software-entity',
              binding: { identityKey },
            },
            select: { ownerId: true },
          })
        : null
      let entity = boundLink
        ? await tx.softwareEntity.findFirst({
            where: { id: boundLink.ownerId, tenantId, projectId },
          })
        : null
      entity ??= await tx.softwareEntity.findFirst({
        where: { tenantId, projectId, key },
      })
      const created = !entity
      if (!entity && !dryRun)
        entity = await tx.softwareEntity.create({
          data: {
            id: generateId('softwareEntity'),
            tenantId,
            projectId,
            key,
            name: planned.name.slice(0, 300),
            kind: planned.kind,
            profile: planned.profile,
            summary: planned.summary ?? null,
            parentEntityId: parent?.id,
            moduleKey: planned.attributes?.moduleKey ?? null,
            lifecycle: 'active',
            docDepth: 'stub',
            reviewState: 'proposed',
            origin: 'seed',
            evidenceSource: 'repository',
            confidence: 'medium',
            verificationState: 'inferred',
            createdAt: bigNow,
            updatedAt: bigNow,
          },
        })
      entities.push({
        container: planned.container,
        entityKey: entity?.key ?? key,
        kind: (entity?.kind as SoftwareEntityKind) ?? planned.kind,
        profile: (entity?.profile as SoftwareProfile) ?? planned.profile,
        created,
      })
      if (entity) resolved.set(planned.key, { id: entity.id, key: entity.key })
      if (entity && !dryRun && identityKey) {
        const binding = await tx.softwareBinding.upsert({
          where: { tenantId_identityKey: { tenantId, identityKey } },
          create: {
            id: generateId('softwareBinding'),
            tenantId,
            repositoryId,
            kind: 'path',
            locator: planned.container,
            identityKey,
            createdAt: bigNow,
          },
          update: {},
        })
        await tx.softwareBindingLink.upsert({
          where: {
            ownerType_ownerId_bindingId_role: {
              ownerType: 'software-entity',
              ownerId: entity.id,
              bindingId: binding.id,
              role: 'implementation',
            },
          },
          create: {
            id: generateId('softwareBindingLink'),
            tenantId,
            projectId,
            bindingId: binding.id,
            ownerType: 'software-entity',
            ownerId: entity.id,
            role: 'implementation',
            label: 'root:docs-init',
            evidenceSource: 'repository',
            confidence: 'medium',
            verificationState: 'inferred',
            freshness: 'unverified',
            createdAt: bigNow,
            updatedAt: bigNow,
          },
          update: {},
        })
      }
      for (const stub of planned.stubs) {
        // Policy (F08): intentionally match archived pages too so docs.init
        // skips them (created: false) instead of unarchiving them or colliding
        // on the unique (projectId, key) constraint.
        const existing = await tx.docsPage.findFirst({
          where: {
            tenantId,
            projectId,
            OR: [{ unitKey: stub.unitKey }, { key: pageKey(stub.unitKey) }],
          },
          select: { id: true },
        })
        stubs.push({ unitKey: stub.unitKey, created: !existing })
        if (existing || dryRun) continue
        const pageId = generateId('docsPage')
        await tx.docsPage.create({
          data: {
            id: pageId,
            tenantId,
            projectId,
            key: pageKey(stub.unitKey),
            title: stub.title.slice(0, 300),
            summary: null,
            entityId: entity!.id,
            mode: DOCS_TEMPLATES[stub.kind].mode,
            audience: 'developer',
            visibility: 'internal',
            unitKind: stub.kind,
            unitKey: stub.unitKey,
            unitStatus: 'stub',
            sourceAnchors: [{ path: planned.anchor }],
            createdAt: bigNow,
            updatedAt: bigNow,
          },
        })
        await tx.docsSection.create({
          data: {
            id: generateId('docsSection'),
            tenantId,
            projectId,
            pageId,
            key: input.section.key,
            title: input.section.title,
            order: 0,
            owner: 'authored',
            bodyMarkdown: input.section.markdown,
            contentFormat: 'markdown',
            version: 1,
            createdAt: bigNow,
            updatedAt: bigNow,
          },
        })
      }
    }
    return { entities, stubs }
  })
}
