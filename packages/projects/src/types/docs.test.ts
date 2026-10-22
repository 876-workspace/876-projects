import { describe, expect, it } from 'vitest'

import { DOC_GENERATOR_NAMES } from '../doc-generators'
import {
  DOCS_LINK_RELATION_TRACES_TO,
  docsAliasSchema,
  docsApplyInputSchema,
  docsApplyPatchInputSchema,
  docsApplyPatchResultSchema,
  docsApplyWaiveInputSchema,
  docsAttestationSchema,
  docsBaselineEntrySchema,
  docsBaselineSchema,
  docsBlockReasonSchema,
  docsRigorSchema,
  docsGeneratedSourceSchema,
  docsLifecycleSchema,
  docsObligationSchema,
  docsPageListSchema,
  docsPageModeSchema,
  docsPageSchema,
  defaultDocsProjectConfig,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  docsPublicationSchema,
  docsRefreshSectionSchema,
  docsRevisionSchema,
  docsRevisionSectionSchema,
  docsRevisionStateSchema,
  docsSearchDocumentSchema,
  docsSectionListSchema,
  docsSectionOwnerSchema,
  docsSectionSchema,
  docsVisibilitySchema,
  docsWaiverSchema,
} from './docs'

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

  it('rejects unknown modes, owners, states, and visibilities', () => {
    expect(() => docsPageModeSchema.parse('wiki')).toThrow()
    expect(() => docsSectionOwnerSchema.parse('generated-wiki')).toThrow()
    expect(() => docsRevisionStateSchema.parse('pending')).toThrow()
    expect(() => docsVisibilitySchema.parse('public')).toThrow()
    expect(() => docsLifecycleSchema.parse('removed')).toThrow()
    expect(() => docsPageSchema.parse({ ...page, mode: 'overview ' })).toThrow()
  })

  it('parses obligations with tier literals only', () => {
    const obligation = {
      object: 'projects.docs-obligation',
      id: 'docobl_test_1',
      tenantId: 'prjten_test_1',
      projectId: 'prj_test_1',
      runId: 'imprun_test_1',
      issueId: null,
      entityId: 'swent_test_1',
      pageId: null,
      tier: 1,
      impactKind: 'mcp-contract',
      sectionKeys: ['reference'],
      modes: ['reference'],
      audiences: ['developer'],
      sourceRevision: 'abc123',
      sourceFingerprint: null,
      state: 'open',
      reason: 'MCP tool schema changed',
      createdAt: 1792199000,
      resolvedAt: null,
    } as const
    expect(docsObligationSchema.parse(obligation)).toMatchObject({ tier: 1 })
    expect(() =>
      docsObligationSchema.parse({ ...obligation, tier: 0 })
    ).toThrow()
    expect(() =>
      docsObligationSchema.parse({ ...obligation, tier: 4 })
    ).toThrow()
    expect(() =>
      docsObligationSchema.parse({ ...obligation, state: 'pending' })
    ).toThrow()
  })

  it('parses resolutions, provenance, and search records', () => {
    expect(
      docsAttestationSchema.parse({
        object: 'projects.docs-attestation',
        id: 'docatt_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        obligationId: 'docobl_test_1',
        sectionKeys: ['reference'],
        reason: 'Reviewed, no change needed',
        sourceRevision: 'abc123',
        fingerprintReviewed: 'fp1',
        actorKind: 'execution',
        actorId: 'agex_test_1',
        createdAt: 1792199000,
      })
    ).toMatchObject({ obligationId: 'docobl_test_1' })
    expect(
      docsWaiverSchema.parse({
        object: 'projects.docs-waiver',
        id: 'docwvr_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        obligationId: 'docobl_test_1',
        pageId: null,
        reason: 'External source unavailable',
        grantedByKind: 'user',
        grantedById: 'user_test_1',
        createdAt: 1792199000,
      })
    ).toMatchObject({ reason: 'External source unavailable' })
    expect(docsBlockReasonSchema.parse('generator-failed')).toBe(
      'generator-failed'
    )
    expect(() => docsBlockReasonSchema.parse('pending')).toThrow()
    expect(
      docsRevisionSectionSchema.parse({
        object: 'projects.docs-revision-section',
        id: 'docrs_test_1',
        revisionId: 'docrev_test_1',
        sectionId: 'docsec_test_1',
        key: 'body',
        title: 'Body',
        order: 0,
        owner: 'authored',
        bodyMarkdown: '# Live',
        version: 1,
      })
    ).toMatchObject({ version: 1 })
    expect(
      docsAliasSchema.parse({
        object: 'projects.docs-alias',
        id: 'docalias_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        alias: 'archive/live-overview',
        pageId: 'docpage_test_1',
        createdAt: 1792199000,
      })
    ).toMatchObject({ alias: 'archive/live-overview' })
    expect(
      docsPublicationSchema.parse({
        object: 'projects.docs-publication',
        id: 'docpub_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        pageId: 'docpage_test_1',
        revisionId: 'docrev_test_1',
        visibility: 'internal',
        publishedAt: 1792199000,
        publishedByKind: null,
        publishedById: null,
        createdAt: 1792199000,
      })
    ).toMatchObject({ revisionId: 'docrev_test_1' })
    expect(
      docsGeneratedSourceSchema.parse({
        object: 'projects.docs-generated-source',
        id: 'docgen_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        sectionId: 'docsec_test_1',
        generator: 'mcp-tool-registry',
        generatorVersion: '1',
        sourceFingerprint: 'fp1',
        verifiedSha: null,
        lastRefreshedAt: null,
      })
    ).toMatchObject({ generator: 'mcp-tool-registry' })
    expect(
      docsSearchDocumentSchema.parse({
        object: 'projects.docs-search-document',
        id: 'docsearch_test_1',
        tenantId: 'prjten_test_1',
        projectId: 'prj_test_1',
        pageId: 'docpage_test_1',
        sectionId: null,
        title: 'Live overview',
        body: 'Live tracks presence.',
        updatedAt: 1792199000,
      })
    ).toMatchObject({ title: 'Live overview' })
  })

  it('accepts human-granted waivers and rejects execution grants', () => {
    const waive = {
      operation: 'waive',
      runId: 'imprun_test_1',
      obligationId: 'docobl_test_1',
      reason: 'Contract ships behind a flag.',
      grantedBy: { kind: 'user', id: 'user_test_1' },
    } as const
    expect(docsApplyWaiveInputSchema.parse(waive)).toMatchObject({
      operation: 'waive',
    })
    expect(docsApplyInputSchema.parse(waive)).toMatchObject({
      operation: 'waive',
    })
    expect(() =>
      docsApplyWaiveInputSchema.parse({
        ...waive,
        grantedBy: { kind: 'execution', id: 'agex_test_1' },
      })
    ).toThrow()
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
})
