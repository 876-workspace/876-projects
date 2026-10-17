import { describe, expect, it } from 'vitest'
import type {
  DocsPage,
  DocsRevision,
  DocsRevisionSection,
} from '../../../db/generated/prisma/client.js'
import {
  isDocsPlanKind,
  rawKindOf,
  serializeDocsPage,
  serializeDocsPlan,
  serializeDocsPlanSnapshot,
  serializeDocsPlanSummary,
  serializeDocsRevision,
  toPlanPageRow,
} from '../docs.serializers.js'

const page = (overrides: Partial<DocsPage> = {}): DocsPage => ({
  id: 'ddoc_page',
  tenantId: 't1',
  projectId: 'p1',
  key: 'my-page',
  title: 'My Page',
  summary: null,
  entityId: null,
  mode: 'overview',
  audience: 'developer',
  visibility: 'internal',
  lifecycle: 'active',
  parentPageId: null,
  navigationOrder: null,
  publishedRevisionId: null,
  planKind: null,
  planStatus: null,
  planSourceRef: null,
  planSummary: null,
  createdAt: 100n,
  updatedAt: 200n,
  ...overrides,
})

const revision = (overrides: Partial<DocsRevision> = {}): DocsRevision => ({
  id: 'ddoc_rev',
  tenantId: 't1',
  projectId: 'p1',
  pageId: 'ddoc_page',
  state: 'published',
  runId: null,
  executionId: null,
  branch: null,
  pullRequestUrl: null,
  baseRevision: null,
  headRevision: null,
  mergeRevision: null,
  draftedByKind: 'user',
  draftedById: 'u1',
  planStatus: null,
  planSummary: null,
  planSourceRef: null,
  planRevisionNumber: null,
  createdAt: 100n,
  publishedAt: 100n,
  ...overrides,
})

const snapshot = (
  overrides: Partial<DocsRevisionSection> = {}
): DocsRevisionSection => ({
  id: 'ddoc_snap',
  revisionId: 'ddoc_rev',
  sectionId: null,
  key: 'body',
  title: 'My Page',
  order: 0,
  owner: 'authored',
  bodyMarkdown: 'hello',
  contentFormat: 'markdown',
  contentJson: null,
  version: 1,
  ...overrides,
})

const ownership = { issueId: null, runId: null }

describe('rawKindOf', () => {
  it('restores raw plan kind from folded metadata kinds', () => {
    expect(rawKindOf('project')).toBe('plan')
    expect(rawKindOf('milestone-plan')).toBe('plan')
    expect(rawKindOf('exploration')).toBe('plan')
    expect(rawKindOf('plan')).toBe('plan')
  })

  it('passes issue-plan, document, and null kinds through', () => {
    expect(rawKindOf('issue-plan')).toBe('issue-plan')
    expect(rawKindOf('document')).toBe('document')
    expect(rawKindOf(null)).toBeNull()
  })
})

describe('isDocsPlanKind', () => {
  it('accepts folded plan kinds and rejects document kinds', () => {
    for (const kind of [
      'issue-plan',
      'plan',
      'exploration',
      'project',
      'milestone-plan',
    ]) {
      expect(isDocsPlanKind(kind)).toBe(true)
    }
    expect(isDocsPlanKind('document')).toBe(false)
    expect(isDocsPlanKind('run-report')).toBe(false)
    expect(isDocsPlanKind(null)).toBe(false)
  })
})

describe('toPlanPageRow', () => {
  it('restores the raw plan kind without leaking folded metadata status', () => {
    const row = toPlanPageRow(
      page({ planKind: 'project', planStatus: 'draft', planSummary: 'meta' }),
      ownership,
      null
    )
    expect(row.kind).toBe('plan')
    expect(row.planStatus).toBeNull()
    expect(row.planSummary).toBeNull()
  })

  it('keeps page-level plan fields on issue-plan pages', () => {
    const row = toPlanPageRow(
      page({
        planKind: 'issue-plan',
        planStatus: 'active',
        planSummary: 'page',
      }),
      { issueId: 'iss_1', runId: null },
      null
    )
    expect(row.kind).toBe('issue-plan')
    expect(row.planStatus).toBe('active')
    expect(row.planSummary).toBe('page')
    expect(row.issueId).toBe('iss_1')
  })

  it('mirrors the published-revision pointer verbatim, including null', () => {
    const set = toPlanPageRow(
      page({ publishedRevisionId: 'ddoc_rev9' }),
      ownership,
      null
    )
    expect(set.currentRevisionId).toBe('ddoc_rev9')
    const unset = toPlanPageRow(page({}), ownership, null)
    expect(unset.currentRevisionId).toBeNull()
  })
})

describe('serializeDocsPlanSummary', () => {
  it('reports implementation kind with default active status for issue plans', () => {
    const summary = serializeDocsPlanSummary({
      page: page({
        planKind: 'issue-plan',
        planStatus: null,
        planSummary: 's',
      }),
      format: 'markdown',
      revisionCount: 3,
    })
    expect(summary).toMatchObject({
      object: 'projects.plan',
      id: 'ddoc_page',
      projectId: 'p1',
      title: 'My Page',
      kind: 'implementation',
      status: 'active',
      summary: 's',
      format: 'markdown',
      currentRevision: 3,
    })
  })

  it('reports folded metadata values for plan pages', () => {
    const summary = serializeDocsPlanSummary({
      page: page({
        planKind: 'project',
        planStatus: 'draft',
        planSummary: 'meta',
      }),
      format: 'markdown',
      revisionCount: 1,
    })
    expect(summary).toMatchObject({
      kind: 'project',
      status: 'draft',
      summary: 'meta',
    })
  })

  it('throws when plan metadata is missing, matching the legacy path', () => {
    expect(() =>
      serializeDocsPlanSummary({
        page: page({ planKind: 'plan', planStatus: null }),
        format: 'markdown',
        revisionCount: 1,
      })
    ).toThrow()
  })
})

describe('serializeDocsPlan', () => {
  it('combines summary, plan page, associations, and pinned runs', () => {
    const plan = serializeDocsPlan({
      page: page({ planKind: 'project', planStatus: 'active' }),
      ownership,
      parentId: null,
      latest: { revision: revision(), snapshot: snapshot() },
      format: 'markdown',
      revisionCount: 1,
      associations: [
        {
          targetType: 'issue',
          targetId: 'iss_1',
          relation: 'plans',
          title: 'I',
        },
      ],
      pinnedRuns: [{ id: 'run_1', planRevisionId: null }],
    })
    expect(plan.kind).toBe('project')
    expect(plan.page.id).toBe('ddoc_page')
    expect(plan.page.kind).toBe('plan')
    expect(plan.associations).toEqual([
      { targetType: 'issue', targetId: 'iss_1', relation: 'plans', title: 'I' },
    ])
    expect(plan.pinnedRuns).toEqual([{ id: 'run_1', planRevisionId: null }])
  })
})

describe('serializeDocsPlanSnapshot', () => {
  it('overlays revision values with page-level plan fields', () => {
    const entry = {
      revision: revision(),
      snapshot: snapshot({
        title: 'Rev title',
        bodyMarkdown: 'rev body',
        version: 7,
      }),
    }
    const latest = { revision: revision(), snapshot: snapshot() }
    const pageData = serializeDocsPage(
      page({ planKind: 'issue-plan', planStatus: 'active' }),
      ownership,
      null,
      latest,
      2
    )
    const snap = serializeDocsPlanSnapshot(pageData, 'ddoc_rev', entry, {
      status: 'completed',
      summary: 'done',
      sourceRef: 'src',
    })
    expect(snap?.page).toMatchObject({
      title: 'Rev title',
      body: 'rev body',
      currentRevisionId: 'ddoc_rev',
      planStatus: 'completed',
      planSummary: 'done',
      planSourceRef: 'src',
      revisionCount: 7,
    })
    expect(snap?.revision.id).toBe('ddoc_rev')
  })

  it('returns null without a body snapshot', () => {
    const pageData = serializeDocsPage(
      page({ planKind: 'issue-plan', planStatus: 'active' }),
      ownership,
      null,
      { revision: revision(), snapshot: snapshot() },
      1
    )
    expect(
      serializeDocsPlanSnapshot(
        pageData,
        'ddoc_rev',
        {
          revision: revision(),
          snapshot: null,
        },
        { status: 'active', summary: null, sourceRef: null }
      )
    ).toBeNull()
  })
})

describe('serializeDocsRevision', () => {
  it('returns null without a body snapshot', () => {
    expect(
      serializeDocsRevision('ddoc_page', {
        revision: revision(),
        snapshot: null,
      })
    ).toBeNull()
  })

  it('serializes the revision with Docs ids', () => {
    expect(
      serializeDocsRevision('ddoc_page', {
        revision: revision(),
        snapshot: snapshot(),
      })
    ).toMatchObject({
      object: 'projects.plan-revision',
      id: 'ddoc_rev',
      pageId: 'ddoc_page',
    })
  })
})
