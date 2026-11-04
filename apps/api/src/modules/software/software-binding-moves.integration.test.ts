import { createHash, randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { movePathBinding } from './software.repository.js'
import { bindingHealthReport } from './software.binding-health.js'
import { retargetPathBinding } from './software.binding-repair.repository.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'repository binding moves',
  () => {
    const tenantId = generateId('tenant')
    const projectId = generateId('project')
    const repositoryId = generateId('repository')
    const now = 1792199000n

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
    })

    it('updates path identity once and refuses a move onto an existing locator', async () => {
      const organizationId = `binding-move-${randomUUID()}`
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: now, updatedAt: now },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'BIND',
          slug: organizationId,
          name: 'Binding moves',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.repository.create({
        data: {
          id: repositoryId,
          tenantId,
          name: 'binding-move-repo',
          createdAt: now,
          updatedAt: now,
        },
      })
      const oldPath = 'src/old.ts'
      const newPath = 'src/new.ts'
      const oldBindingId = generateId('softwareBinding')
      const linkId = generateId('softwareBindingLink')
      await prisma.softwareBinding.create({
        data: {
          id: oldBindingId,
          tenantId,
          repositoryId,
          kind: 'path',
          locator: oldPath,
          identityKey: createHash('sha256')
            .update(JSON.stringify([repositoryId, 'path', oldPath, null]))
            .digest('hex'),
          createdAt: now,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: linkId,
          tenantId,
          projectId,
          bindingId: oldBindingId,
          ownerType: 'software-entity',
          ownerId: 'entity-1',
          role: 'implementation',
          createdAt: now,
          updatedAt: now,
        },
      })

      const moved = await prisma.$transaction((tx) =>
        movePathBinding(tx, oldBindingId, linkId, oldPath, newPath, now + 1n)
      )
      expect(moved).toBe(true)
      expect(
        await prisma.softwareBinding.findUniqueOrThrow({
          where: { id: oldBindingId },
        })
      ).toMatchObject({
        locator: newPath,
        identityKey: createHash('sha256')
          .update(JSON.stringify([repositoryId, 'path', newPath, null]))
          .digest('hex'),
      })
      expect(
        await prisma.softwareBindingLink.findUniqueOrThrow({
          where: { id: linkId },
        })
      ).toMatchObject({ freshness: 'current', freshnessReason: 'path-moved' })

      const sharedLinkId = generateId('softwareBindingLink')
      await prisma.softwareBindingLink.create({
        data: {
          id: sharedLinkId,
          tenantId,
          projectId,
          bindingId: oldBindingId,
          ownerType: 'software-entity',
          ownerId: 'entity-shared',
          role: 'implementation',
          freshness: 'needs-review',
          createdAt: now,
          updatedAt: now,
        },
      })
      expect(
        await prisma.$transaction((tx) =>
          movePathBinding(
            tx,
            oldBindingId,
            sharedLinkId,
            oldPath,
            newPath,
            now + 1n
          )
        )
      ).toBe(true)
      expect(
        await prisma.softwareBindingLink.findUniqueOrThrow({
          where: { id: sharedLinkId },
        })
      ).toMatchObject({ freshness: 'current', freshnessReason: 'path-moved' })

      const collisionPath = 'src/collision.ts'
      const oldAgain = generateId('softwareBinding')
      const collision = generateId('softwareBinding')
      await prisma.softwareBinding.createMany({
        data: [
          {
            id: oldAgain,
            tenantId,
            repositoryId,
            kind: 'path',
            locator: 'src/again.ts',
            identityKey: `old-${randomUUID()}`,
            createdAt: now,
          },
          {
            id: collision,
            tenantId,
            repositoryId,
            kind: 'path',
            locator: collisionPath,
            identityKey: `target-${randomUUID()}`,
            createdAt: now,
          },
        ],
      })
      const refused = await prisma.$transaction((tx) =>
        movePathBinding(
          tx,
          oldAgain,
          linkId,
          'src/again.ts',
          collisionPath,
          now + 2n
        )
      )
      expect(refused).toBe(false)
      expect(
        await prisma.softwareBinding.findUniqueOrThrow({
          where: { id: oldAgain },
        })
      ).toMatchObject({ locator: 'src/again.ts' })
      expect(
        await prisma.softwareBinding.count({
          where: {
            tenantId,
            repositoryId,
            kind: 'path',
            locator: collisionPath,
          },
        })
      ).toBe(1)

      const concurrentTarget = 'src/concurrent.ts'
      const oldBindingIds = [
        generateId('softwareBinding'),
        generateId('softwareBinding'),
      ]
      const linkIds = [
        generateId('softwareBindingLink'),
        generateId('softwareBindingLink'),
      ]
      await prisma.softwareBinding.createMany({
        data: oldBindingIds.map((id, index) => ({
          id,
          tenantId,
          repositoryId,
          kind: 'path',
          locator: `src/concurrent-${index}.ts`,
          identityKey: `concurrent-${randomUUID()}`,
          createdAt: now,
        })),
      })
      await prisma.softwareBindingLink.createMany({
        data: oldBindingIds.map((bindingId, index) => ({
          id: linkIds[index]!,
          tenantId,
          projectId,
          bindingId,
          ownerType: 'software-entity',
          ownerId: `entity-concurrent-${index}`,
          role: 'implementation',
          createdAt: now,
          updatedAt: now,
        })),
      })
      const concurrent = await Promise.all(
        oldBindingIds.map((bindingId, index) =>
          prisma.$transaction((tx) =>
            movePathBinding(
              tx,
              bindingId,
              linkIds[index]!,
              `src/concurrent-${index}.ts`,
              concurrentTarget,
              now + 3n
            )
          )
        )
      )
      expect(concurrent.sort()).toEqual([false, true])
      expect(
        await prisma.softwareBinding.count({
          where: {
            tenantId,
            repositoryId,
            kind: 'path',
            locator: concurrentTarget,
          },
        })
      ).toBe(1)

      expect(
        await retargetPathBinding({
          tenantId,
          projectId,
          entityId: 'wrong-owner',
          linkId: sharedLinkId,
          locator: 'src/repaired.ts',
          now: now + 4n,
        })
      ).toBeNull()
      const repaired = await retargetPathBinding({
        tenantId,
        projectId,
        entityId: 'entity-shared',
        linkId: sharedLinkId,
        locator: 'src/repaired.ts',
        now: now + 4n,
      })
      expect(repaired).toMatchObject({
        freshness: 'needs-review',
        freshnessReason: 'retargeted',
        verifiedAt: null,
        observedRevision: null,
      })
      expect(
        await prisma.softwareBinding.findUniqueOrThrow({
          where: { id: oldBindingId },
        })
      ).toMatchObject({ locator: newPath })
      expect(
        await prisma.softwareBinding.findUniqueOrThrow({
          where: { id: repaired!.bindingId },
        })
      ).toMatchObject({ locator: 'src/repaired.ts' })
    })
  }
)

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'periodic binding health',
  () => {
    const DAY = 86_400

    it('counts aging stale links and orphaned zero-target bindings', async () => {
      const tenantId = generateId('tenant')
      const projectId = generateId('project')
      const repositoryId = generateId('repository')
      const organizationId = `binding-health-${randomUUID()}`
      const realNow = BigInt(Math.floor(Date.now() / 1000))
      const staleAt = realNow - BigInt(40 * DAY)
      const orphanedBinding = generateId('softwareBinding')
      const survivingBinding = generateId('softwareBinding')
      try {
        const baseline = await bindingHealthReport()

        await prisma.tenant.create({
          data: {
            id: tenantId,
            organizationId,
            createdAt: staleAt,
            updatedAt: staleAt,
          },
        })
        await prisma.project.create({
          data: {
            id: projectId,
            tenantId,
            key: 'BINDHEALTH',
            slug: organizationId,
            name: 'Binding health',
            createdAt: staleAt,
            updatedAt: staleAt,
          },
        })
        await prisma.repository.create({
          data: {
            id: repositoryId,
            tenantId,
            name: 'binding-health-repo',
            createdAt: staleAt,
            updatedAt: staleAt,
          },
        })
        await prisma.softwareBinding.createMany({
          data: [
            {
              id: orphanedBinding,
              tenantId,
              repositoryId,
              kind: 'path',
              locator: 'src/deleted-path.ts',
              identityKey: `orphan-${randomUUID()}`,
              createdAt: staleAt,
            },
            {
              id: survivingBinding,
              tenantId,
              repositoryId,
              kind: 'path',
              locator: 'src/moved-path.ts',
              identityKey: `surviving-${randomUUID()}`,
              createdAt: staleAt,
            },
          ],
        })
        await prisma.softwareBindingLink.createMany({
          data: [
            {
              id: generateId('softwareBindingLink'),
              tenantId,
              projectId,
              bindingId: orphanedBinding,
              ownerType: 'software-entity',
              ownerId: 'entity-orphan',
              role: 'implementation',
              freshness: 'needs-review',
              freshnessReason: 'deleted',
              verifiedAt: staleAt,
              createdAt: staleAt,
              updatedAt: staleAt,
            },
            {
              id: generateId('softwareBindingLink'),
              tenantId,
              projectId,
              bindingId: survivingBinding,
              ownerType: 'software-entity',
              ownerId: 'entity-surviving',
              role: 'implementation',
              freshness: 'needs-review',
              freshnessReason: 'deleted',
              createdAt: staleAt,
              updatedAt: staleAt,
            },
            {
              id: generateId('softwareBindingLink'),
              tenantId,
              projectId,
              bindingId: survivingBinding,
              ownerType: 'software-entity',
              ownerId: 'entity-surviving',
              role: 'reference',
              freshness: 'current',
              verifiedAt: realNow,
              verifiedByKind: 'repository-observation',
              createdAt: realNow,
              updatedAt: realNow,
            },
          ],
        })

        const report = await bindingHealthReport()
        // Exact per-fixture deltas against the pre-scan baseline keep the
        // assertion honest even though the scan is intentionally cross-tenant.
        expect(report.scanned - baseline.scanned).toBe(2)
        expect(
          report.reasonCounts.deleted - (baseline.reasonCounts.deleted ?? 0)
        ).toBe(2)
        expect(report.agingOver30Days - baseline.agingOver30Days).toBe(2)
        expect(
          report.freshnessCounts.needsReview -
            baseline.freshnessCounts.needsReview
        ).toBe(2)
        // The surviving binding has one re-verified link, so it stays out
        // of the orphan count.
        expect(report.orphanedBindings - baseline.orphanedBindings).toBe(1)
      } finally {
        await prisma.tenant.deleteMany({ where: { id: tenantId } })
      }
    })
  }
)

afterAll(disconnectDb)
