import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as revisions from '../docs.revisions.repository.js'
import * as apply from '../docs.apply.repository.js'
import * as reads from '../docs.reads.repository.js'
import * as generated from '../docs.generators.repository.js'
import * as projectConfig from '../docs.project-config.js'
import * as plans from '../../plans/plans.service.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'docs domain persistence',
  () => {
    let tenantId: string
    let projectId: string
    let organizationId: string
    const now = 1792199000n

    beforeEach(async () => {
      tenantId = generateId('tenant')
      projectId = generateId('project')
      const org = `docs-${randomUUID()}`
      organizationId = org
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

    async function page(key = 'live-overview', overrides = {}) {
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
          ...overrides,
        },
      })
    }

    async function publishedPage(key: string, overrides = {}) {
      return page(key, {
        publishedRevisionId: generateId('docsRevision'),
        ...overrides,
      })
    }

    it('stores one project-owned, composable Docs category configuration', async () => {
      const config = await prisma.docsProjectConfig.create({
        data: {
          id: generateId('docsProjectConfig'),
          tenantId,
          projectId,
          archetypes: ['api-first', 'sdk'],
          categoryGroups: [
            'Start here',
            'Guides',
            'API reference',
            'Events and webhooks',
            'Errors',
            'Changelog',
            'Install',
            'Quickstart',
            'Migration',
          ],
          updatedAt: now,
        },
      })
      expect(config.archetypes).toEqual(['api-first', 'sdk'])
      expect(config.categoryGroups).toHaveLength(9)
      expect(
        await prisma.docsProjectConfig.findMany({
          where: { tenantId, projectId },
        })
      ).toHaveLength(1)
    })

    it('reads the project default and persists selected category archetypes through the Docs service', async () => {
      const initial = await projectConfig.getProjectConfig(
        organizationId,
        projectId
      )
      expect(initial.error).toBeNull()
      expect(initial.data?.archetypes).toEqual([])
      const saved = await projectConfig.updateProjectConfig(
        organizationId,
        projectId,
        { archetypes: ['api-first', 'sdk'] }
      )
      expect(saved.error).toBeNull()
      expect(saved.data?.categoryGroups).toContain('API reference')
      expect(saved.data?.categoryGroups).toContain('Migration')
      const readback = await projectConfig.getProjectConfig(
        organizationId,
        projectId
      )
      expect(readback.data?.archetypes).toEqual(['api-first', 'sdk'])
      const invalid = await projectConfig.updateProjectConfig(
        organizationId,
        projectId,
        { archetypes: [] }
      )
      expect(invalid.error?.code).toBe('projects/invalid-request')
    })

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
          alias: 'live/overview',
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
        where: { projectId_alias: { projectId, alias: 'live/overview' } },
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

    it('serializes competing publications and refuses a stale section snapshot', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'body',
          title: 'Body',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'initial',
          createdAt: now,
          updatedAt: now,
        },
      })
      const drafts = await Promise.all(
        ['a', 'b'].map(async (body) => {
          const draft = await revisions.createDraft(
            {
              id: generateId('docsRevision'),
              tenantId,
              projectId,
              pageId: created.id,
              runId: `run_${body}`,
              draftedByKind: 'user',
              draftedById: 'usr_test',
              createdAt: now,
            },
            [
              {
                id: generateId('docsRevisionSection'),
                sectionId: section.id,
                key: 'body',
                title: 'Body',
                order: 0,
                owner: 'authored',
                bodyMarkdown: body,
                version: 2,
              },
            ]
          )
          if (!draft) throw new Error('Draft fixture failed')
          return draft
        })
      )
      const published = await Promise.all(
        drafts.map((draft) =>
          revisions.publishRevision(
            tenantId,
            projectId,
            created.id,
            draft.revision.id,
            { mergeRevision: 'merged', now: now + 1n }
          )
        )
      )
      const winners = published.filter((value) => value !== null)
      expect(winners).toHaveLength(1)
      expect(
        await prisma.docsSection.findUnique({ where: { id: section.id } })
      ).toMatchObject({
        version: 2,
        bodyMarkdown: winners[0]!.sections[0]!.bodyMarkdown,
      })
      expect(
        await prisma.docsPage.findUnique({ where: { id: created.id } })
      ).toMatchObject({ publishedRevisionId: winners[0]!.revision.id })
      const stored = await prisma.docsRevision.findMany({
        where: { pageId: created.id },
      })
      expect(stored.map((row) => row.state).sort()).toEqual([
        'draft',
        'published',
      ])
    })

    it('rejects duplicate draft creation within one Run', async () => {
      const created = await page()
      const results = await Promise.all(
        [1, 2].map(() =>
          revisions.createDraft(
            {
              id: generateId('docsRevision'),
              tenantId,
              projectId,
              pageId: created.id,
              runId: 'run_same',
              draftedByKind: 'user',
              draftedById: 'usr_test',
              createdAt: now,
            },
            []
          )
        )
      )
      expect(results.filter((value) => value !== null)).toHaveLength(1)
      expect(
        await prisma.docsRevision.count({
          where: { pageId: created.id, runId: 'run_same', state: 'draft' },
        })
      ).toBe(1)
    })

    it('merges concurrent paragraph edits and publishes complete revision snapshots', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'body',
          title: 'Body',
          order: 0,
          owner: 'authored',
          contentFormat: 'markdown',
          bodyMarkdown: 'first\n\nsecond\n\nthird',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'unchanged',
          title: 'Unchanged',
          order: 1,
          owner: 'authored',
          contentFormat: 'markdown',
          bodyMarkdown: 'Retained context',
          createdAt: now,
          updatedAt: now,
        },
      })
      const drafts = await Promise.all(
        ['FIRST\n\nsecond\n\nthird', 'first\n\nsecond\n\nTHIRD'].map(
          (body, index) =>
            revisions.createDraft(
              {
                id: generateId('docsRevision'),
                tenantId,
                projectId,
                pageId: created.id,
                runId: `merge_${index}`,
                draftedByKind: 'user',
                createdAt: now,
              },
              [
                {
                  id: generateId('docsRevisionSection'),
                  sectionId: section.id,
                  key: section.key,
                  title: section.title,
                  order: 0,
                  owner: 'authored',
                  contentFormat: 'markdown',
                  bodyMarkdown: body,
                  version: 2,
                },
              ]
            )
        )
      )
      expect(drafts.every((draft) => draft?.sections.length === 2)).toBe(true)
      const results = await Promise.all(
        drafts.map((draft) =>
          revisions.publishRevision(
            tenantId,
            projectId,
            created.id,
            draft!.revision.id,
            { mergeRevision: 'merge', now: now + 1n }
          )
        )
      )
      expect(results.every((result) => result !== null)).toBe(true)
      expect(
        await prisma.docsSection.findUnique({ where: { id: section.id } })
      ).toMatchObject({
        bodyMarkdown: 'FIRST\n\nsecond\n\nTHIRD',
        version: 3,
      })
      const published = await prisma.docsRevision.findFirstOrThrow({
        where: { pageId: created.id, state: 'published' },
        include: { sections: true },
      })
      expect(published.sections.map((row) => row.key).sort()).toEqual([
        'body',
        'unchanged',
      ])
      expect(
        await prisma.docsPublication.count({ where: { pageId: created.id } })
      ).toBe(2)
    })

    it('requires explicit repair for overlapping paragraph edits instead of merging', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'body',
          title: 'Body',
          order: 0,
          owner: 'authored',
          contentFormat: 'markdown',
          bodyMarkdown: 'first\n\nsecond\n\nthird',
          createdAt: now,
          updatedAt: now,
        },
      })
      const [draftA, draftB] = await Promise.all(
        ['first\n\nsecond-A\n\nthird', 'first\n\nsecond-B\n\nthird'].map(
          (body, index) =>
            revisions.createDraft(
              {
                id: generateId('docsRevision'),
                tenantId,
                projectId,
                pageId: created.id,
                runId: `overlap_${index}`,
                draftedByKind: 'user',
                createdAt: now,
              },
              [
                {
                  id: generateId('docsRevisionSection'),
                  sectionId: section.id,
                  key: section.key,
                  title: section.title,
                  order: 0,
                  owner: 'authored',
                  contentFormat: 'markdown',
                  bodyMarkdown: body,
                  version: 2,
                },
              ]
            )
        )
      )
      const winner = await revisions.publishRevision(
        tenantId,
        projectId,
        created.id,
        draftA!.revision.id,
        { mergeRevision: 'overlap-a', now: now + 1n }
      )
      expect(winner).not.toBeNull()
      // The loser re-runs the three-way merge against a version that moved
      // since its base: both sides touched the same paragraph, so the
      // publication refuses and leaves the debt explicit.
      const loser = await revisions.publishRevision(
        tenantId,
        projectId,
        created.id,
        draftB!.revision.id,
        { mergeRevision: 'overlap-b', now: now + 2n }
      )
      expect(loser).toBeNull()
      expect(
        await prisma.docsSection.findUnique({ where: { id: section.id } })
      ).toMatchObject({
        bodyMarkdown: 'first\n\nsecond-A\n\nthird',
        version: 2,
      })
      expect(
        await prisma.docsPublication.count({ where: { pageId: created.id } })
      ).toBe(1)
    })

    it('serializes simultaneous structure reorders so the loser publishes nothing', async () => {
      const created = await page()
      const keys = ['alpha', 'beta', 'gamma']
      const sections = await Promise.all(
        keys.map((key, order) =>
          prisma.docsSection.create({
            data: {
              id: generateId('docsSection'),
              tenantId,
              projectId,
              pageId: created.id,
              key,
              title: key,
              order,
              owner: 'authored',
              contentFormat: 'markdown',
              bodyMarkdown: `${key} prose`,
              createdAt: now,
              updatedAt: now,
            },
          })
        )
      )
      const reorderPatch = (
        section: (typeof sections)[number],
        order: number
      ) => ({
        id: generateId('docsRevisionSection'),
        sectionId: section.id,
        key: section.key,
        title: section.title,
        order,
        owner: 'authored',
        contentFormat: 'markdown',
        bodyMarkdown: section.bodyMarkdown,
        version: 2,
      })
      const draft = (orders: number[], label: string) =>
        revisions.createDraft(
          {
            id: generateId('docsRevision'),
            tenantId,
            projectId,
            pageId: created.id,
            runId: `reorder_${label}`,
            draftedByKind: 'user',
            createdAt: now,
          },
          orders.map((order, index) => reorderPatch(sections[index], order)),
          1
        )
      // reverse: gamma, beta, alpha — rotate: alpha, gamma, beta
      const [draftReverse, draftRotate] = await Promise.all([
        draft([2, 1, 0], 'reverse'),
        draft([0, 2, 1], 'rotate'),
      ])
      const results = await Promise.all(
        [draftReverse, draftRotate].map((candidate, index) =>
          revisions.publishRevision(
            tenantId,
            projectId,
            created.id,
            candidate!.revision.id,
            { mergeRevision: `reorder-${index}`, now: now + 1n }
          )
        )
      )
      expect(results.filter(Boolean)).toHaveLength(1)
      const page_ = await prisma.docsPage.findUniqueOrThrow({
        where: { id: created.id },
      })
      expect(page_.structureVersion).toBe(2)
      const live = await prisma.docsSection.findMany({
        where: { pageId: created.id },
        orderBy: { order: 'asc' },
      })
      expect(live.map((row) => row.key)).toEqual(
        results[0] !== null
          ? ['gamma', 'beta', 'alpha']
          : ['alpha', 'gamma', 'beta']
      )
    })

    it('publishes two independent section edits concurrently without conflicting', async () => {
      const created = await page()
      const sections = await Promise.all(
        [
          { key: 'alpha', title: 'Alpha', body: 'alpha prose' },
          { key: 'beta', title: 'Beta', body: 'beta prose' },
        ].map((spec) =>
          prisma.docsSection.create({
            data: {
              id: generateId('docsSection'),
              tenantId,
              projectId,
              pageId: created.id,
              key: spec.key,
              title: spec.title,
              order: spec.key === 'alpha' ? 0 : 1,
              owner: 'authored',
              contentFormat: 'markdown',
              bodyMarkdown: spec.body,
              createdAt: now,
              updatedAt: now,
            },
          })
        )
      )
      const [draftA, draftB] = await Promise.all(
        [
          {
            ...sections[0]!,
            bodyMarkdown: 'alpha prose updated',
            version: 2,
          },
          {
            ...sections[1]!,
            bodyMarkdown: 'beta prose updated',
            version: 2,
          },
        ].map((section, index) =>
          revisions.createDraft(
            {
              id: generateId('docsRevision'),
              tenantId,
              projectId,
              pageId: created.id,
              runId: `independent_${index}`,
              draftedByKind: 'user',
              createdAt: now,
            },
            [
              {
                id: generateId('docsRevisionSection'),
                sectionId: section.id,
                key: section.key,
                title: section.title,
                order: section.order,
                owner: section.owner,
                contentFormat: section.contentFormat,
                bodyMarkdown: section.bodyMarkdown,
                version: 2,
              },
            ]
          )
        )
      )
      const results = await Promise.all(
        [draftA, draftB].map((draft, index) =>
          revisions.publishRevision(
            tenantId,
            projectId,
            created.id,
            draft!.revision.id,
            { mergeRevision: `independent-${index}`, now: now + 1n }
          )
        )
      )
      expect(results.every((result) => result !== null)).toBe(true)
      const live = await prisma.docsSection.findMany({
        where: { pageId: created.id },
        orderBy: { order: 'asc' },
      })
      expect(
        live.map((row) => [row.key, row.version, row.bodyMarkdown] as const)
      ).toEqual([
        ['alpha', 2, 'alpha prose updated'],
        ['beta', 2, 'beta prose updated'],
      ])
    })

    it('publishes a complete generated snapshot and creates no revision for unchanged source', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'reference',
          title: 'Reference',
          order: 0,
          owner: 'generated-tool-registry',
          bodyMarkdown: 'Old reference',
          createdAt: now,
          updatedAt: now,
        },
      })
      const input = {
        tenantId,
        projectId,
        bodyMarkdown: 'Current reference',
        version: 2,
        sourceFingerprint: 'fingerprint',
        verifiedRevision: 'default-sha',
        verifiedAt: now,
        updatedAt: now,
        generator: 'mcp-tool-registry',
        generatorVersion: '1',
        generatedSourceId: generateId('docsGeneratedSource'),
        rendererKey: 'mcp-tool-registry',
        snapshotJson: { tools: [{ name: 'docs_context' }] },
      }
      await generated.refreshSection(section.id, input)
      await generated.refreshSection(section.id, input)
      expect(
        (
          await prisma.docsSearchDocument.findMany({
            where: { sectionId: section.id },
          })
        ).map((row) => row.body)
      ).toEqual(['tools name docs_context'])
      expect(
        (
          await reads.searchDocs(tenantId, projectId, 'docs_context')
        ).sections.map((row) => row.id)
      ).toEqual([section.id])
      expect(
        await prisma.docsRevision.count({ where: { pageId: created.id } })
      ).toBe(1)
      const revision = await prisma.docsRevision.findFirstOrThrow({
        where: { pageId: created.id },
        include: { sections: true },
      })
      expect(revision).toMatchObject({
        state: 'published',
        draftedByKind: 'generator',
        mergeRevision: 'default-sha',
      })
      expect(revision.sections).toHaveLength(1)
      expect(revision.sections[0]).toMatchObject({
        key: 'reference',
        version: 2,
        bodyMarkdown: 'Current reference',
      })
      expect(
        await prisma.docsGeneratedSource.findUnique({
          where: { sectionId: section.id },
        })
      ).toMatchObject({
        snapshotJson: input.snapshotJson,
        rendererKey: 'mcp-tool-registry',
      })
    })

    it('treats a rendererKey-only change as a no-op presentation update', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'reference',
          title: 'Reference',
          order: 0,
          owner: 'generated-tool-registry',
          bodyMarkdown: 'Current reference',
          version: 2,
          sourceFingerprint: 'fingerprint',
          verifiedRevision: 'default-sha',
          verifiedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsGeneratedSource.create({
        data: {
          id: generateId('docsGeneratedSource'),
          tenantId,
          projectId,
          sectionId: section.id,
          generator: 'mcp-tool-registry',
          generatorVersion: '1',
          snapshotJson: { tools: [{ name: 'docs_context' }] },
          rendererKey: 'mcp-tool-registry',
          sourceFingerprint: 'fingerprint',
          verifiedSha: 'default-sha',
          lastRefreshedAt: now,
        },
      })
      // Only the presentation renderer moved: canonical machine truth is
      // unchanged, so no publication may be created for it.
      await generated.refreshSection(section.id, {
        tenantId,
        projectId,
        bodyMarkdown: 'Current reference',
        version: 2,
        sourceFingerprint: 'fingerprint',
        verifiedRevision: 'default-sha',
        verifiedAt: now,
        updatedAt: now,
        generator: 'mcp-tool-registry',
        generatorVersion: '1',
        generatedSourceId: generateId('docsGeneratedSource'),
        rendererKey: 'mcp-tool-registry-v2',
        snapshotJson: { tools: [{ name: 'docs_context' }] },
      })
      expect(
        await prisma.docsRevision.count({ where: { pageId: created.id } })
      ).toBe(0)
      expect(
        await prisma.docsGeneratedSource.findUnique({
          where: { sectionId: section.id },
        })
      ).toMatchObject({ rendererKey: 'mcp-tool-registry' })
    })

    it('removes stale section search documents when the section is deleted', async () => {
      const created = await publishedPage('search-deletion')
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'bound',
          title: 'Bound',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Plain prose also indexes',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsSearchDocument.create({
        data: {
          id: generateId('docsSearchDocument'),
          tenantId,
          projectId,
          pageId: created.id,
          sectionId: section.id,
          title: section.title,
          body: 'items name unique_structured_token',
          updatedAt: now,
        },
      })
      expect(
        (await reads.searchDocs(tenantId, projectId, 'unique_structured_token'))
          .sections
      ).toHaveLength(1)
      const removed = await apply.upsertDraftSections(
        null,
        {
          id: generateId('docsRevision'),
          tenantId,
          projectId,
          pageId: created.id,
          draftedByKind: 'user',
          createdAt: now,
        },
        [
          {
            id: generateId('docsRevisionSection'),
            sectionId: section.id,
            key: section.key,
            title: section.title,
            order: 0,
            owner: 'authored',
            bodyMarkdown: section.bodyMarkdown,
            removed: true,
            version: 2,
          },
        ],
        1
      )
      await revisions.publishRevision(
        tenantId,
        projectId,
        created.id,
        removed!.revision.id,
        { mergeRevision: 'index-cleanup', now }
      )
      expect(
        await prisma.docsSearchDocument.count({
          where: { projectId, sectionId: section.id },
        })
      ).toBe(0)
      expect(
        (await reads.searchDocs(tenantId, projectId, 'unique_structured_token'))
          .sections
      ).toHaveLength(0)
    })

    it('renames and removes authored sections through guarded draft publications', async () => {
      const created = await page()
      const section = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: created.id,
          key: 'before',
          title: 'Durable behavior',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Software rules survive section renaming.',
          createdAt: now,
          updatedAt: now,
        },
      })
      const patch = (key: string, version: number, removed = false) => ({
        id: generateId('docsRevisionSection'),
        sectionId: section.id,
        key,
        title: section.title,
        order: version - 1,
        owner: 'authored',
        bodyMarkdown: section.bodyMarkdown,
        version,
        removed,
      })
      const revision = () => ({
        id: generateId('docsRevision'),
        tenantId,
        projectId,
        pageId: created.id,
        draftedByKind: 'user',
        createdAt: now,
      })
      expect(
        await apply.upsertDraftSections(null, revision(), [patch('after', 2)])
      ).toBeNull()
      const renamed = await apply.upsertDraftSections(
        null,
        revision(),
        [patch('after', 2)],
        1
      )
      expect(renamed).not.toBeNull()
      const published = await revisions.publishRevision(
        tenantId,
        projectId,
        created.id,
        renamed!.revision.id,
        { mergeRevision: 'rename-sha', now }
      )
      expect(published!.sections.map((row) => row.key)).toEqual(['after'])
      expect(
        await prisma.docsSection.findUnique({ where: { id: section.id } })
      ).toMatchObject({ key: 'after', version: 2, order: 1 })
      expect(
        await prisma.docsPage.findUnique({ where: { id: created.id } })
      ).toMatchObject({ structureVersion: 2 })
      expect(
        await apply.upsertDraftSections(
          null,
          revision(),
          [patch('after', 3, true)],
          1
        )
      ).toBeNull()
      const removed = await apply.upsertDraftSections(
        null,
        revision(),
        [patch('after', 3, true)],
        2
      )
      const final = await revisions.publishRevision(
        tenantId,
        projectId,
        created.id,
        removed!.revision.id,
        { mergeRevision: 'remove-sha', now }
      )
      expect(final!.sections).toEqual([])
      expect(
        await prisma.docsSection.count({ where: { pageId: created.id } })
      ).toBe(0)
      expect(
        await prisma.docsPage.findUnique({ where: { id: created.id } })
      ).toMatchObject({ structureVersion: 3 })
      expect(
        await revisions.publishRevision(
          tenantId,
          projectId,
          created.id,
          removed!.revision.id,
          { mergeRevision: 'replay', now }
        )
      ).toBeNull()
    })

    it('serializes concurrent reparenting and rejects cycles without changing stable keys', async () => {
      const a = await page('root-a')
      const b = await page('root-b')
      const draft = (pageId: string, parentPageId: string) =>
        apply.upsertDraftSections(
          null,
          {
            id: generateId('docsRevision'),
            tenantId,
            projectId,
            pageId,
            reparent: true,
            parentPageId,
            draftedByKind: 'user',
            createdAt: now,
          },
          [],
          1
        )
      const da = await draft(a.id, b.id)
      const db = await draft(b.id, a.id)
      const results = await Promise.all([
        revisions.publishRevision(tenantId, projectId, a.id, da!.revision.id, {
          mergeRevision: 'a',
          now,
        }),
        revisions.publishRevision(tenantId, projectId, b.id, db!.revision.id, {
          mergeRevision: 'b',
          now,
        }),
      ])
      expect(results.filter(Boolean)).toHaveLength(1)
      const pages = await prisma.docsPage.findMany({
        where: { tenantId, projectId },
        orderBy: { key: 'asc' },
      })
      expect(pages.map((row) => row.key)).toEqual(['root-a', 'root-b'])
      expect(pages.filter((row) => row.parentPageId !== null)).toHaveLength(1)
      expect(pages.map((row) => row.structureVersion).sort()).toEqual([1, 2])
    })

    it('requires the structure version when adding a section', async () => {
      const created = await page()
      const result = await apply.upsertDraftSections(
        null,
        {
          id: generateId('docsRevision'),
          tenantId,
          projectId,
          pageId: created.id,
          runId: 'structure',
          draftedByKind: 'user',
          createdAt: now,
        },
        [
          {
            id: generateId('docsRevisionSection'),
            key: 'added',
            title: 'Added',
            order: 0,
            owner: 'authored',
            version: 1,
          },
        ]
      )
      expect(result).toBeNull()
      expect(
        await prisma.docsRevision.count({ where: { pageId: created.id } })
      ).toBe(0)
    })

    it('finds Plan body text in Plans search and excludes it from Docs search', async () => {
      const phrase = 'uniquely searchable implementation intention'
      const result = await plans.create(organizationId, projectId, {
        title: 'Scope',
        kind: 'exploration',
        body: phrase,
        authorUserId: 'usr_search',
      })
      if (result.error) throw new Error(result.error.message)
      const found = await plans.list(organizationId, projectId, {
        q: phrase,
        limit: 20,
      })
      expect(found.data!.items.map((plan) => plan.id)).toEqual([result.data.id])
      const absent = await plans.list(organizationId, projectId, {
        q: 'never present here',
        limit: 20,
      })
      expect(absent.data!.items).toEqual([])
      const docs = await reads.searchDocs(tenantId, projectId, phrase)
      expect(docs).toEqual({
        pages: [],
        aliasPages: [],
        entityPages: [],
        sourcePages: [],
        sections: [],
      })
    })

    it('reuses one draft when concurrent patches add distinct sections', async () => {
      const created = await page()
      const results = await Promise.all(
        ['overview', 'reference'].map((key) =>
          apply.upsertDraftSections(
            null,
            {
              id: generateId('docsRevision'),
              tenantId,
              projectId,
              pageId: created.id,
              runId: 'run_same',
              draftedByKind: 'user',
              draftedById: 'usr_test',
              createdAt: now,
            },
            [
              {
                id: generateId('docsRevisionSection'),
                key,
                title: key,
                order: 0,
                owner: 'authored',
                bodyMarkdown: key,
                version: 1,
              },
            ],
            1
          )
        )
      )
      expect(results.every((value) => value !== null)).toBe(true)
      expect(new Set(results.map((value) => value?.revision.id)).size).toBe(1)
      const stored = await prisma.docsRevision.findMany({
        where: { pageId: created.id },
        include: { sections: true },
      })
      expect(stored).toHaveLength(1)
      expect(stored[0]!.sections.map((row) => row.key).sort()).toEqual([
        'overview',
        'reference',
      ])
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

    it('rejects non-documentation page modes at the storage layer', async () => {
      await expect(page('work-plan', { mode: 'plan' })).rejects.toMatchObject({
        code: 'P2039',
      })
      await expect(
        page('work-report', { mode: 'report' })
      ).rejects.toMatchObject({ code: 'P2039' })
      const overview = await page('real-overview', { mode: 'overview' })
      expect(overview.mode).toBe('overview')
    })

    it('keeps plan text out of Docs search', async () => {
      const published = await publishedPage('quokka-guide', {
        title: 'Quokka solvency procedures',
      })
      await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: published.id,
          key: 'responsibility',
          title: 'Responsibility',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Quokkas reconcile marsupial ledgers nightly.',
          createdAt: now,
          updatedAt: now,
        },
      })
      const created = await plans.create(organizationId, projectId, {
        title: 'Zephyr tranches underwriting',
        kind: 'exploration',
        body: 'Zephyr tranches settle on unseen rails.',
        authorUserId: 'usr_human',
      })
      expect(created.error).toBeNull()

      const docsHit = await reads.searchDocs(tenantId, projectId, 'quokka')
      expect(docsHit.pages.map((row) => row.id)).toEqual([published.id])

      const planMiss = await reads.searchDocs(tenantId, projectId, 'zephyr')
      expect(planMiss.pages).toEqual([])
      expect(planMiss.aliasPages).toEqual([])
      expect(planMiss.entityPages).toEqual([])
      expect(planMiss.sourcePages).toEqual([])
      expect(planMiss.sections).toEqual([])
    })
  }
)
