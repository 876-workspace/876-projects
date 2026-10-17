import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'docs domain persistence',
  () => {
    let tenantId: string
    let projectId: string
    const now = 1792199000n

    beforeEach(async () => {
      tenantId = generateId('tenant')
      projectId = generateId('project')
      const org = `docs-${randomUUID()}`
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: org,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'DOCS',
          slug: org,
          name: 'Docs',
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    async function page(key = 'live-overview') {
      return prisma.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          key,
          title: 'Live overview',
          mode: 'overview',
          audience: 'developer',
          createdAt: now,
          updatedAt: now,
        },
      })
    }

    it('stores pages, sections, drafts, history, and aliases without Wiki', async () => {
      const created = await page()
      const first = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'body',
          title: 'Body',
          order: 0,
          owner: 'authored',
          bodyMarkdown: '# Live',
          createdAt: now,
          updatedAt: now,
        },
      })
      const revision = await prisma.docsRevision.create({
        data: {
          id: generateId('docsRevision'),
          tenantId,
          projectId,
          pageId: created.id,
          draftedByKind: 'execution',
          draftedById: 'agex_test_1',
          createdAt: now,
          sections: {
            create: {
              id: generateId('docsRevisionSection'),
              sectionId: first.id,
              key: first.key,
              title: first.title,
              order: first.order,
              owner: first.owner,
              bodyMarkdown: first.bodyMarkdown,
              version: first.version,
            },
          },
        },
        include: { sections: true },
      })
      expect(revision.state).toBe('draft')
      expect(revision.sections).toHaveLength(1)

      await prisma.docsPage.update({
        where: { id: created.id },
        data: { publishedRevisionId: revision.id },
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId,
          projectId,
          alias: 'wiki/live-overview',
          pageId: created.id,
          createdAt: now,
        },
      })

      const history = await prisma.docsRevision.findMany({
        where: { pageId: created.id },
        orderBy: { createdAt: 'asc' },
      })
      expect(history.map((entry) => entry.state)).toEqual(['draft'])
      const resolved = await prisma.docsAlias.findUnique({
        where: { projectId_alias: { projectId, alias: 'wiki/live-overview' } },
      })
      expect(resolved?.pageId).toBe(created.id)
    })

    it('guards section updates by expected version', async () => {
      const created = await page()
      const target = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'reference',
          title: 'Reference',
          order: 1,
          owner: 'generated-openapi',
          createdAt: now,
          updatedAt: now,
        },
      })

      const updated = await prisma.docsSection.update({
        where: { id_version: { id: target.id, version: 1 } },
        data: { bodyMarkdown: 'v2', version: { increment: 1 } },
      })
      expect(updated.version).toBe(2)

      await expect(
        prisma.docsSection.update({
          where: { id_version: { id: target.id, version: 1 } },
          data: { bodyMarkdown: 'stale' },
        })
      ).rejects.toMatchObject({ code: 'P2025' })
    })

    it('resolves obligations through attestations', async () => {
      const created = await page()
      const obligation = await prisma.docsObligation.create({
        data: {
          id: generateId('docsObligation'),
          tenantId,
          projectId,
          runId: 'imprun_test_1',
          entityId: 'swent_test_1',
          pageId: created.id,
          tier: 2,
          impactKind: 'binding',
          sourceRevision: 'abc123',
          reason: 'Live runtime source changed',
          createdAt: now,
        },
      })
      await prisma.docsAttestation.create({
        data: {
          id: generateId('docsAttestation'),
          tenantId,
          projectId,
          obligationId: obligation.id,
          sectionKeys: ['body'],
          reason: 'Reviewed, no change needed',
          sourceRevision: 'abc123',
          actorKind: 'execution',
          actorId: 'agex_test_1',
          createdAt: now,
        },
      })
      const resolved = await prisma.docsObligation.update({
        where: { id: obligation.id },
        data: { state: 'attested', resolvedAt: now },
        include: { attestation: true },
      })
      expect(resolved.state).toBe('attested')
      expect(resolved.attestation?.reason).toBe('Reviewed, no change needed')
    })
  }
)
