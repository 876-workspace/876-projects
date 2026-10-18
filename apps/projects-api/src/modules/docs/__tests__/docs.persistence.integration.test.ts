import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as revisions from '../docs.revisions.repository.js'
import * as apply from '../docs.apply.repository.js'
import * as reads from '../docs.reads.repository.js'
import * as generated from '../docs.generators.repository.js'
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

    async function entity(key: string, name: string) {
      return prisma.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId,
          projectId,
          key,
          name,
          kind: 'service',
          docDepth: 'documented',
          createdAt: now,
          updatedAt: now,
        },
      })
    }

    async function labeledBinding(entityId: string, label: string) {
      const binding = await prisma.softwareBinding.create({
        data: {
          id: generateId('softwareBinding'),
          tenantId,
          kind: 'path',
          locator: 'src/presence/index.ts',
          identityKey: `presence-${randomUUID()}`,
          createdAt: now,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: generateId('softwareBindingLink'),
          tenantId,
          projectId,
          bindingId: binding.id,
          ownerType: 'software-entity',
          ownerId: entityId,
          role: 'implementation',
          label,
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

    it('shows published pages only in nav, detail and search', async () => {
      const published = await publishedPage('pub-overview', {
        title: 'Published overview',
      })
      const draft = await page('draft-overview', { title: 'Draft overview' })
      await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: draft.id,
          key: 'body',
          title: 'Draft body quetzal-match',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Unpublished words.',
          createdAt: now,
          updatedAt: now,
        },
      })

      const nav = await reads.listReaderPages(tenantId, projectId)
      expect(nav.map((row) => row.key)).toEqual(['pub-overview'])
      expect(
        await reads.getPageWithSections(tenantId, projectId, published.id)
      ).not.toBeNull()
      expect(
        await reads.getPageWithSections(tenantId, projectId, draft.id)
      ).toBeNull()

      const titled = await reads.searchDocs(tenantId, projectId, 'overview')
      expect(titled.pages.map((row) => row.id)).toEqual([published.id])
      const sectioned = await reads.searchDocs(
        tenantId,
        projectId,
        'quetzal-match'
      )
      expect(sectioned.sections).toEqual([])
    })

    it('excludes stub entities from all reader paths while allowing outlines', async () => {
      const entity = await prisma.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId,
          projectId,
          key: 'stub-feature',
          name: 'Stub feature',
          kind: 'feature',
          docDepth: 'stub',
          createdAt: now,
          updatedAt: now,
        },
      })
      const published = await publishedPage('stub-guide', {
        title: 'Unique stub guide',
        entityId: entity.id,
      })
      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([])
      expect(
        await reads.getPageWithSections(tenantId, projectId, published.id)
      ).toBeNull()
      expect(
        (await reads.searchDocs(tenantId, projectId, 'Unique stub')).pages
      ).toEqual([])
      await prisma.softwareEntity.update({
        where: { id: entity.id },
        data: { docDepth: 'outline' },
      })
      const nav = await reads.listReaderPages(tenantId, projectId)
      expect(nav.map((row) => row.id)).toEqual([published.id])
      expect(nav[0]!.entity?.docDepth).toBe('outline')
    })

    it('finds published pages through aliases', async () => {
      const published = await publishedPage('runbooks/deploy', {
        title: 'Canonical deploy guide',
      })
      const draft = await page('runbooks/staging', {
        title: 'Staging notes',
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId,
          projectId,
          alias: 'ship-it',
          pageId: published.id,
          createdAt: now,
        },
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId,
          projectId,
          alias: 'ship-it-staging',
          pageId: draft.id,
          createdAt: now,
        },
      })

      const result = await reads.searchDocs(tenantId, projectId, 'ship-it')
      expect(result.pages).toEqual([])
      expect(result.aliasPages.map((row) => row.id)).toEqual([published.id])
    })

    it('finds published pages through entity names', async () => {
      const presence = await entity('presence-service', 'Presence service')
      const published = await publishedPage('live/observer', {
        title: 'Observer guide',
        entityId: presence.id,
      })
      await page('live/scratch', {
        title: 'Scratch notes',
        entityId: presence.id,
      })

      const result = await reads.searchDocs(tenantId, projectId, 'presence')
      expect(result.pages).toEqual([])
      expect(result.entityPages.map((row) => row.id)).toEqual([published.id])
    })

    it('finds published pages through source binding labels', async () => {
      const presence = await entity('presence-service', 'Presence service')
      await labeledBinding(presence.id, 'Presence tracker')
      const published = await publishedPage('live/tracker', {
        title: 'Observer guide',
        entityId: presence.id,
      })
      await page('live/scratch', {
        title: 'Scratch notes',
        entityId: presence.id,
      })

      const result = await reads.searchDocs(tenantId, projectId, 'tracker')
      expect(result.pages).toEqual([])
      expect(result.sourcePages.map((row) => row.id)).toEqual([published.id])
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
