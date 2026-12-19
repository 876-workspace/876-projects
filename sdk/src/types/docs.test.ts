import { describe, expect, it } from 'vitest'

import { DOC_GENERATOR_NAMES } from '../doc-generators.js'
import { docsGapsResultSchema } from './docs-progressive.js'
import {
  DOCS_LINK_RELATION_TRACES_TO,
  docsAliasSchema,
  docsApplyPatchInputSchema,
  docsApplyPatchResultSchema,
  docsBaselineEntrySchema,
  docsBaselineSchema,
  docsCoverageEntrySchema,
  docsRigorSchema,
  docsGeneratedSourceSchema,
  docsLifecycleSchema,
  docsNavPageSchema,
  docsPageListSchema,
  docsPageModeSchema,
  docsPageSchema,
  defaultDocsProjectConfig,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  docsPageReleaseSchema,
  docsRefreshSectionSchema,
  docsRevisionSchema,
  docsRevisionSectionSchema,
  docsRevisionStateSchema,
  docsSearchDocumentSchema,
  docsSectionListSchema,
  docsSectionOwnerSchema,
  docsSectionSchema,
  docsVisibilitySchema,
  isReservedDocsPageKey,
} from './docs.js'

const page = {
  object: 'projects.docs-page',
  id: 'docpage_test_1',
  tenantId: 'prjten_test_1',
  projectId: 'prj_test_1',
  key: 'live-overview',
  title: 'Live overview',
  summary: null,
  entityId: null,
  mode: 'overview',
  audience: 'developer',
  visibility: 'internal',
  lifecycle: 'active',
  parentPageId: null,
  navigationOrder: null,
  publishedRevisionId: null,
  createdAt: 1792199000,
  updatedAt: 1792199000,
} as const

const section = {
  object: 'projects.docs-section',
  id: 'docsec_test_1',
  tenantId: 'prjten_test_1',
  projectId: 'prj_test_1',
  pageId: 'docpage_test_1',
  key: 'body',
  title: 'Body',
  order: 0,
  owner: 'authored',
  bodyMarkdown: '# Live',
  sourceFingerprint: null,
  verifiedRevision: null,
  verifiedAt: null,
  visibility: 'internal',
  version: 1,
  createdAt: 1792199000,
  updatedAt: 1792199000,
} as const

describe('docs contracts', () => {
  it('composes validated project category defaults without duplicate groups', () => {
    const input = docsProjectConfigInputSchema.parse({
      archetypes: ['api-first', 'sdk', 'api-first'],
    })
    const config = defaultDocsProjectConfig(input.archetypes, 123)
    expect(config.archetypes).toEqual(['api-first', 'sdk'])
    expect(new Set(config.categoryGroups).size).toBe(
      config.categoryGroups.length
    )
    expect(config.categoryGroups).toContain('API reference')
    expect(config.categoryGroups).toContain('Migration')
    expect(docsProjectConfigSchema.parse(config)).toEqual(config)
    expect(() =>
      docsProjectConfigInputSchema.parse({ archetypes: [] })
    ).toThrow()
  })

  it('rejects persisted category groups that do not match archetypes', () => {
    expect(() =>
      docsProjectConfigSchema.parse({
        object: 'projects.docs-project-config',
        archetypes: ['api-first'],
        categoryGroups: ['Start here', 'Unowned category'],
        updatedAt: 1,
      })
    ).toThrow()
  })

  it('parses a page, section, and revision', () => {
    expect(docsPageSchema.parse(page)).toMatchObject({ key: 'live-overview' })
    expect(docsSectionSchema.parse(section)).toMatchObject({ version: 1 })
    expect(
      docsRevisionSchema.parse({
        object: 'projects.docs-revision',
        id: 'docrev_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        pageId: 'docpage_test_1',
        state: 'draft',
        runId: null,
        executionId: null,
        branch: null,
        pullRequestUrl: null,
        baseRevision: null,
        headRevision: null,
        mergeRevision: null,
        draftedBy: { kind: 'execution', id: 'agex_test_1' },
        reason: null,
        createdAt: 1792199000,
        publishedAt: null,
      })
    ).toMatchObject({ state: 'draft' })
  })

  it('accepts optional nullable ISO archivedAt on docsPageSchema and docsNavPageSchema', () => {
    const navPage = {
      id: 'docpage_test_1',
      key: 'live-overview',
      title: 'Live overview',
      summary: null,
      mode: 'overview',
      lifecycle: 'active',
      entityId: null,
      parentPageId: null,
      navigationOrder: 0,
    } as const
    const archivedAt = '2026-11-18T18:20:00.000Z'

    expect(docsPageSchema.parse(page).archivedAt).toBeUndefined()
    expect(docsPageSchema.parse({ ...page, archivedAt: null }).archivedAt).toBeNull()
    expect(docsPageSchema.parse({ ...page, archivedAt }).archivedAt).toBe(
      archivedAt
    )
    expect(
      docsPageSchema.safeParse({ ...page, archivedAt: 'not-an-iso-date' }).success
    ).toBe(false)
    expect(
      docsPageSchema.safeParse({ ...page, archivedAt: 1792199000 }).success
    ).toBe(false)

    expect(docsNavPageSchema.parse(navPage).archivedAt).toBeUndefined()
    expect(
      docsNavPageSchema.parse({ ...navPage, archivedAt: null }).archivedAt
    ).toBeNull()
    expect(docsNavPageSchema.parse({ ...navPage, archivedAt }).archivedAt).toBe(
      archivedAt
    )
    expect(
      docsNavPageSchema.safeParse({ ...navPage, archivedAt: 'not-an-iso-date' })
        .success
    ).toBe(false)
    expect(
      docsNavPageSchema.safeParse({ ...navPage, archivedAt: 1792199000 }).success
    ).toBe(false)
  })

  it('rejects unknown modes, owners, states, and visibilities', () => {
    expect(() => docsPageModeSchema.parse('wiki')).toThrow()
    expect(() => docsSectionOwnerSchema.parse('generated-wiki')).toThrow()
    expect(() => docsRevisionStateSchema.parse('pending')).toThrow()
    expect(() => docsVisibilitySchema.parse('public')).toThrow()
    expect(() => docsLifecycleSchema.parse('removed')).toThrow()
    expect(() => docsPageSchema.parse({ ...page, mode: 'overview ' })).toThrow()
  })

  it('pins regulated foundations: rigor, traces-to, and baselines', () => {
    expect(docsRigorSchema.parse('lightweight')).toBe('lightweight')
    expect(docsRigorSchema.parse('regulated')).toBe('regulated')
    expect(() => docsRigorSchema.parse('strict')).toThrow()
    expect(DOCS_LINK_RELATION_TRACES_TO).toBe('traces-to')
    expect(
      docsBaselineSchema.parse({
        object: 'projects.docs-baseline',
        id: 'docbase_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        tag: 'release-1.0',
        createdByKind: 'user',
        createdById: 'user_test_1',
        createdAt: 1792199000,
      })
    ).toMatchObject({ tag: 'release-1.0' })
    expect(
      docsBaselineEntrySchema.parse({
        object: 'projects.docs-baseline-entry',
        id: 'docbaseentry_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        baselineId: 'docbase_test_1',
        pageId: 'docpage_test_1',
        revisionId: 'docrev_test_1',
      })
    ).toMatchObject({ revisionId: 'docrev_test_1' })
  })

  it('accepts every registered generator in refresh sections', () => {
    expect(DOC_GENERATOR_NAMES).toHaveLength(9)
    for (const generator of DOC_GENERATOR_NAMES)
      expect(
        docsRefreshSectionSchema.parse({
          sectionId: 'docsec_test_1',
          generator,
          snapshot: {},
        }).generator
      ).toBe(generator)
  })

  it('rejects unknown generators and blank section ids in refresh sections', () => {
    expect(() =>
      docsRefreshSectionSchema.parse({
        sectionId: 'docsec_test_1',
        generator: 'wiki',
        snapshot: {},
      })
    ).toThrow()
    expect(() =>
      docsRefreshSectionSchema.parse({
        sectionId: '',
        generator: DOC_GENERATOR_NAMES[0],
        snapshot: {},
      })
    ).toThrow()
  })

  it('carries patch reasons and lint warnings', () => {
    const patch = {
      operation: 'patch',
      pageRef: 'live-overview',
      sections: [
        {
          key: 'purpose',
          title: 'Purpose',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Durable behavior.',
          contentFormat: 'markdown',
        },
      ],
      reason: 'Purpose drifted from the implementation.',
      runId: 'imprun_test_1',
      draftedBy: { kind: 'execution', id: 'agex_test_1' },
    } as const
    expect(docsApplyPatchInputSchema.parse(patch)).toMatchObject({
      reason: 'Purpose drifted from the implementation.',
    })
    expect(
      docsApplyPatchResultSchema.parse({
        object: 'projects.docs-apply',
        operation: 'patch',
        pageId: 'docpage_test_1',
        pageKey: 'live-overview',
        pageCreated: false,
        revisionId: 'docrev_test_1',
        revisionState: 'draft',
        sections: [{ key: 'purpose', sectionId: null, version: 2 }],
      })
    ).toMatchObject({ warnings: [] })
    expect(
      docsApplyPatchResultSchema.parse({
        object: 'projects.docs-apply',
        operation: 'patch',
        pageId: 'docpage_test_1',
        pageKey: 'live-overview',
        pageCreated: false,
        revisionId: 'docrev_test_1',
        revisionState: 'draft',
        sections: [{ key: 'purpose', sectionId: null, version: 2 }],
        warnings: [
          { key: 'purpose', code: 'time-relative', message: 'Decays.' },
        ],
      })
    ).toMatchObject({ warnings: [{ code: 'time-relative' }] })
  })

  it('builds paginated lists for pages, sections, and obligations', () => {
    const pages = docsPageListSchema.parse({
      object: 'list',
      data: [page],
      has_more: false,
      total_count: 1,
      url: '/v1/docs/pages',
    })
    expect(pages.data).toHaveLength(1)
    const sections = docsSectionListSchema.parse({
      object: 'list',
      data: [section],
      has_more: false,
      total_count: 1,
      url: '/v1/docs/sections',
    })
    expect(sections.data).toHaveLength(1)
  })

  it('parses docs gaps results and coverage entry totals', () => {
    const result = docsGapsResultSchema.parse({
      depth: 'standard',
      totals: {
        missing: 1,
        stub: 0,
        stale: 0,
        incomplete: 1,
        ok: 2,
      },
      unbound: [{ entityId: 'swent_unbound', entityKey: 'orphan' }],
      gaps: [
        {
          entityId: 'swent_1',
          entityKey: 'api',
          entityName: 'Projects API',
          kind: 'endpoint',
          unitKey: null,
          suggestedUnitKey: 'endpoint:apps/api/routes',
          state: 'missing',
          reason: 'Publish an endpoint page covering this route.',
          missingFields: [],
          paths: ['apps/api/src/routes.ts'],
          rule: 'http-route',
        },
      ],
      hasMore: false,
      nextCursor: null,
    })
    expect(result.gaps).toHaveLength(1)
    expect(
      docsCoverageEntrySchema.parse({
        entityId: 'swent_1',
        entityKey: 'api',
        entityName: 'API',
        kind: 'service',
        state: 'outline',
        pageId: 'docpage_test_1',
        hasPublishedRevision: true,
        totals: result.totals,
      }).totals?.ok
    ).toBe(2)
  })
})

describe('reserved page keys', () => {
  it.each(['maintain', 'new', 'revisions/1', 'products/x', 'sets/guides'])(
    'reserves %s',
    (key) => expect(isReservedDocsPageKey(key)).toBe(true)
  )
  it.each([
    'api/errors',
    'newsletter',
    'unit-abc',
    'guides/maintain',
    'docs-home',
  ])('allows %s', (key) => expect(isReservedDocsPageKey(key)).toBe(false))
})
