import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as reads from '../docs.reads.repository.js'
import * as generated from '../docs.generators.repository.js'

describe.runIf(process.env.PROJECTS_DOCS_DB_TESTS === '1')(
  'Docs reader policy isolation',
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

    it('keeps archived pages out of navigation, direct detail, and search', async () => {
      const archived = await publishedPage('archived-guide', {
        title: 'Archived quetzal handbook',
        lifecycle: 'archived',
      })

      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([])
      expect(
        await reads.getPageWithSections(tenantId, projectId, archived.id)
      ).toBeNull()
      expect(
        await reads.searchDocs(tenantId, projectId, 'quetzal')
      ).toMatchObject({
        pages: [],
        aliasPages: [],
        entityPages: [],
        sourcePages: [],
        sections: [],
      })
    })

    it('keeps customer-visible pages and sections out of the internal reader and search', async () => {
      const customerPage = await publishedPage('customer/guide', {
        visibility: 'customer',
        title: 'quartz customer account guide',
      })
      const internalPage = await publishedPage('internal/guide', {
        title: 'Internal account guide',
      })
      const customerSection = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: internalPage.id,
          key: 'customer-details',
          title: 'Customer details',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'quartz private billing details',
          visibility: 'customer',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsSearchDocument.create({
        data: {
          id: generateId('docsSearchDocument'),
          tenantId,
          projectId,
          pageId: internalPage.id,
          sectionId: customerSection.id,
          title: customerSection.title,
          body: 'quartz private billing details',
          updatedAt: now,
        },
      })

      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([
        expect.objectContaining({ id: internalPage.id }),
      ])
      expect(
        await reads.getPageWithSections(tenantId, projectId, customerPage.id)
      ).toBeNull()
      const detail = await reads.getPageWithSections(
        tenantId,
        projectId,
        internalPage.id
      )
      expect(detail?.sections).toEqual([])
      const pageSearch = await reads.searchDocs(
        tenantId,
        projectId,
        'quartz customer account'
      )
      expect(pageSearch.pages).toEqual([])
      expect(pageSearch.sections).toEqual([])
      const sectionSearch = await reads.searchDocs(
        tenantId,
        projectId,
        'quartz private billing'
      )
      expect(sectionSearch.sections).toEqual([])
    })

    it('does not read a published page through another project scope', async () => {
      const otherProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId,
          key: 'OTHER',
          slug: `other-${randomUUID()}`,
          name: 'Other project',
          createdAt: now,
          updatedAt: now,
        },
      })
      const pageId = generateId('docsPage')
      await prisma.docsPage.create({
        data: {
          id: pageId,
          tenantId,
          projectId: otherProjectId,
          key: 'private-needle',
          title: 'Cross-project private needle',
          mode: 'reference',
          audience: 'developer',
          publishedRevisionId: generateId('docsRevision'),
          createdAt: now,
          updatedAt: now,
        },
      })

      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([])
      expect(
        await reads.getPageWithSections(tenantId, projectId, pageId)
      ).toBeNull()
      expect(
        await reads.searchDocs(tenantId, projectId, 'private-needle')
      ).toMatchObject({
        pages: [],
        aliasPages: [],
        entityPages: [],
        sourcePages: [],
        sections: [],
      })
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

    /**
     * One published page whose title, section body, indexed search document,
     * alias, entity name and binding label all share the token, so a single
     * needle exercises every search source group. The generated reference
     * section also indexes a structured-only key that is absent from every
     * column-level text field, isolating the docsSearchDocument path. All
     * rows are created inside the requested scope; search results therefore
     * title-match first and dedupe keeps the later groups empty.
     */
    async function equippedPublishedPage(
      scope: { tenantId: string; projectId: string },
      pageKey: string,
      token: string
    ) {
      const boundEntity = await prisma.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          key: `${token}-entity`,
          name: `${token} service`,
          kind: 'service',
          docDepth: 'documented',
          createdAt: now,
          updatedAt: now,
        },
      })
      const binding = await prisma.softwareBinding.create({
        data: {
          id: generateId('softwareBinding'),
          tenantId: scope.tenantId,
          kind: 'path',
          locator: `src/${token}/index.ts`,
          identityKey: `${token}-${randomUUID()}`,
          createdAt: now,
        },
      })
      await prisma.softwareBindingLink.create({
        data: {
          id: generateId('softwareBindingLink'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          bindingId: binding.id,
          ownerType: 'software-entity',
          ownerId: boundEntity.id,
          role: 'implementation',
          label: `${token} tracker`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const created = await prisma.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          key: pageKey,
          title: `${token} guide`,
          mode: 'overview',
          audience: 'developer',
          createdAt: now,
          updatedAt: now,
        },
      })
      const reference = await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          pageId: created.id,
          key: 'reference',
          title: 'Reference',
          order: 0,
          owner: 'generated-tool-registry',
          bodyMarkdown: 'Current reference',
          createdAt: now,
          updatedAt: now,
        },
      })
      await generated.refreshSection(reference.id, {
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        bodyMarkdown: 'Current reference',
        version: 2,
        sourceFingerprint: `${token}-fingerprint`,
        verifiedRevision: `${token}-sha`,
        verifiedAt: now,
        updatedAt: now,
        generator: 'mcp-tool-registry',
        generatorVersion: '1',
        generatedSourceId: generateId('docsGeneratedSource'),
        rendererKey: 'mcp-tool-registry',
        snapshotJson: { tools: [{ name: `${token}-uplink` }] },
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          alias: `${token}-docs`,
          pageId: created.id,
          createdAt: now,
        },
      })
      return { pageId: created.id, referenceId: reference.id }
    }

    function searchablePageIds(result: {
      pages: { id: string }[]
      aliasPages: { id: string }[]
      entityPages: { id: string }[]
      sourcePages: { id: string }[]
      sections: { id: string }[]
    }) {
      return {
        pages: result.pages.map((row) => row.id),
        aliasPages: result.aliasPages.map((row) => row.id),
        entityPages: result.entityPages.map((row) => row.id),
        sourcePages: result.sourcePages.map((row) => row.id),
        sections: result.sections.map((row) => row.id),
      }
    }

    it('hides archived pages from nav, detail and every search source', async () => {
      const self = { tenantId, projectId }
      const equipped = await equippedPublishedPage(
        self,
        'arch/weather',
        'zephyrometer'
      )

      // Baseline: every reader path and every source row matches while the
      // page is active, and the structured-only key surfaces through the
      // indexed search document rather than any column-level text.
      const nav = await reads.listReaderPages(tenantId, projectId)
      expect(nav.map((row) => row.key)).toEqual(['arch/weather'])
      expect(
        searchablePageIds(
          await reads.searchDocs(tenantId, projectId, 'zephyrometer')
        )
      ).toEqual(
        expect.objectContaining({
          pages: [equipped.pageId],
          aliasPages: [],
          entityPages: [],
          sourcePages: [],
        })
      )

      await prisma.docsPage.update({
        where: { id: equipped.pageId },
        data: { lifecycle: 'archived' },
      })
      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([])
      // Detail is reachable neither by id nor by the still-present alias.
      expect(
        await reads.getPageWithSections(tenantId, projectId, equipped.pageId)
      ).toBeNull()
      expect(
        await reads.searchDocs(tenantId, projectId, 'zephyrometer')
      ).toEqual(
        expect.objectContaining({
          pages: [],
          aliasPages: [],
          entityPages: [],
          sourcePages: [],
          sections: [],
        })
      )
      // Alias, section and indexed rows survive the archive; only the query
      // gate changes, so the needle must stay row-exact for each source.
      expect(
        (await reads.searchDocs(tenantId, projectId, 'zephyrometer-docs'))
          .aliasPages
      ).toEqual([])
      expect(
        (await reads.searchDocs(tenantId, projectId, 'zephyrometer-uplink'))
          .sections
      ).toEqual([])

      // Only 'archived' is excluded: 'deprecated' pages stay reader-visible
      // under the same published/complete gates.
      await prisma.docsPage.update({
        where: { id: equipped.pageId },
        data: { lifecycle: 'deprecated' },
      })
      expect(
        (await reads.listReaderPages(tenantId, projectId)).map((row) => row.key)
      ).toEqual(['arch/weather'])
      expect(
        await reads.getPageWithSections(tenantId, projectId, equipped.pageId)
      ).not.toBeNull()
      expect(
        searchablePageIds(
          await reads.searchDocs(tenantId, projectId, 'zephyrometer')
        )
      ).toEqual(
        expect.objectContaining({
          pages: [equipped.pageId],
          aliasPages: [],
          entityPages: [],
          sourcePages: [],
        })
      )
      expect(
        (await reads.searchDocs(tenantId, projectId, 'zephyrometer-uplink'))
          .sections
      ).not.toEqual([])
    })

    it('keeps draft-only pages out of alias, entity and source search groups', async () => {
      const boundEntity = await entity('stargazer-entity', 'Stargazer console')
      await labeledBinding(boundEntity.id, 'Stargazer telemetry')
      const draft = await page('stargazer-guide', {
        title: 'Stargazer guide',
        entityId: boundEntity.id,
      })
      await prisma.docsAlias.create({
        data: {
          id: generateId('docsAlias'),
          tenantId,
          projectId,
          alias: 'stargazer-notes',
          pageId: draft.id,
          createdAt: now,
        },
      })

      expect(
        searchablePageIds(
          await reads.searchDocs(tenantId, projectId, 'stargazer')
        )
      ).toEqual(
        expect.objectContaining({
          pages: [],
          entityPages: [],
          sourcePages: [],
          sections: [],
        })
      )
      // The needle matches only rows owned by the draft, so an empty result
      // cannot come from a missing predicate match.
      expect(
        (await reads.searchDocs(tenantId, projectId, 'stargazer-notes'))
          .aliasPages
      ).toEqual([])
      expect(
        (await reads.searchDocs(tenantId, projectId, 'telemetry')).sourcePages
      ).toEqual([])
    })

    it('confines nav, detail and every search source to the requested tenant and project', async () => {
      const otherTenantId = generateId('tenant')
      const otherProjectId = generateId('project')
      const otherOrg = `docs-other-${randomUUID()}`
      const siblingProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: siblingProjectId,
          tenantId,
          key: 'DOCS-SIBLING',
          slug: `docs-sibling-${randomUUID()}`,
          name: 'Docs sibling',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.tenant.create({
        data: {
          id: otherTenantId,
          organizationId: otherOrg,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          key: 'DOCS-OTHER',
          slug: otherOrg,
          name: 'Docs other tenant',
          createdAt: now,
          updatedAt: now,
        },
      })

      const self = { tenantId, projectId }
      const siblingPage = await equippedPublishedPage(
        { tenantId, projectId: siblingProjectId },
        'cross/meridian',
        'meridian'
      )
      const otherPage = await equippedPublishedPage(
        { tenantId: otherTenantId, projectId: otherProjectId },
        'cross/equbeacon',
        'equbeacon'
      )

      // Plumbing check: each foreign page is fully visible inside its own
      // scope, so the empties below cannot be vacuous fixture failures.
      expect(
        (
          await reads.searchDocs(otherTenantId, otherProjectId, 'equbeacon')
        ).pages.map((row) => row.id)
      ).toEqual([otherPage.pageId])
      expect(
        await reads
          .listReaderPages(tenantId, siblingProjectId)
          .then((rows) => rows.map((row) => row.key))
      ).toEqual(['cross/meridian'])

      const foreign = [
        { ...self, needle: 'meridian', page: siblingPage },
        {
          tenantId: otherTenantId,
          projectId: otherProjectId,
          needle: 'equbeacon',
          page: otherPage,
        },
      ]
      for (const foreignScope of foreign) {
        expect(
          await reads.getPageWithSections(
            tenantId,
            projectId,
            foreignScope.page.pageId
          )
        ).toBeNull()
        expect(
          searchablePageIds(
            await reads.searchDocs(tenantId, projectId, foreignScope.needle)
          )
        ).toEqual(
          expect.objectContaining({
            pages: [],
            aliasPages: [],
            entityPages: [],
            sourcePages: [],
            sections: [],
          })
        )
        // Structured-only indexed content from the foreign scope must not
        // reach this project's section search either.
        expect(
          (
            await reads.searchDocs(
              tenantId,
              projectId,
              `${foreignScope.needle}-uplink`
            )
          ).sections
        ).toEqual([])
      }
      expect(await reads.listReaderPages(tenantId, projectId)).toEqual([])
      await prisma.tenant.delete({ where: { id: otherTenantId } })
    })
  }
)
