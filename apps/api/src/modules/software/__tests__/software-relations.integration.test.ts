import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { generateId } from '../../../platform/ids.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'software relation deletion cascades',
  () => {
    it('deletes incoming and outgoing cross-Project relations while preserving unrelated relations', async () => {
      const { prisma, disconnectDb } = await import('../../../db/index.js')
      const tenantId = generateId('tenant')
      const projectA = generateId('project')
      const projectB = generateId('project')
      const deletedId = generateId('softwareEntity')
      const otherId = generateId('softwareEntity')
      const survivorId = generateId('softwareEntity')
      const now = 1794528000n
      try {
        await prisma.tenant.create({
          data: {
            id: tenantId,
            organizationId: `software-relations-${randomUUID()}`,
            createdAt: now,
            updatedAt: now,
          },
        })
        await prisma.project.createMany({
          data: [
            {
              id: projectA,
              tenantId,
              key: 'INV',
              slug: 'invoice',
              name: 'Invoice',
              createdAt: now,
              updatedAt: now,
            },
            {
              id: projectB,
              tenantId,
              key: 'BILL',
              slug: 'billing',
              name: 'Billing',
              createdAt: now,
              updatedAt: now,
            },
          ],
        })
        await prisma.softwareEntity.createMany({
          data: [
            { id: deletedId, projectId: projectA },
            { id: otherId, projectId: projectB },
            { id: survivorId, projectId: projectB },
          ].map(({ id, projectId }) => ({
            id,
            projectId,
            tenantId,
            key: id,
            name: id,
            kind: 'feature',
            createdAt: now,
            updatedAt: now,
          })),
        })
        const survivorRelationId = generateId('softwareEntityRelation')
        await prisma.softwareEntityRelation.createMany({
          data: [
            {
              id: generateId('softwareEntityRelation'),
              fromEntityId: deletedId,
              toEntityId: otherId,
            },
            {
              id: generateId('softwareEntityRelation'),
              fromEntityId: otherId,
              toEntityId: deletedId,
            },
            {
              id: survivorRelationId,
              fromEntityId: otherId,
              toEntityId: survivorId,
            },
          ].map((row) => ({
            ...row,
            tenantId,
            type: 'depends-on',
            createdAt: now,
          })),
        })
        expect(
          await prisma.softwareEntityRelation.count({ where: { tenantId } })
        ).toBe(3)
        await prisma.softwareEntity.delete({ where: { id: deletedId } })
        expect(
          await prisma.softwareEntityRelation.findMany({
            where: { tenantId },
            select: { id: true },
          })
        ).toEqual([{ id: survivorRelationId }])
        expect(await prisma.softwareEntity.count({ where: { tenantId } })).toBe(
          2
        )
      } finally {
        await prisma.tenant.deleteMany({ where: { id: tenantId } })
        await disconnectDb()
      }
    })
  }
)
