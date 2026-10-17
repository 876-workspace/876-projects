import { describe, expect, it } from 'vitest'
import {
  WIKI_BODY_SECTION_KEY,
  draftedByOf,
  hasAssociationCovering,
  mintPageIds,
  orderRevisions,
  pickLatestRevision,
  planFieldsOf,
  resolveDocsMode,
  wikiIdAlias,
  type WikiPageInput,
  type WikiRevisionInput,
} from '../wiki-migrate.js'

const page = (overrides: Partial<WikiPageInput> = {}): WikiPageInput => ({
  id: 'wpg_page',
  tenantId: 't1',
  projectId: 'p1',
  slug: 'my-page',
  title: 'My Page',
  parentPageId: null,
  issueId: null,
  runId: null,
  kind: null,
  planStatus: null,
  planSourceRef: null,
  planSummary: null,
  currentRevisionId: null,
  deletedAt: null,
  createdAt: 100n,
  updatedAt: 200n,
  ...overrides,
})

const revision = (
  overrides: Partial<WikiRevisionInput> = {}
): WikiRevisionInput => ({
  id: 'wrv_rev',
  tenantId: 't1',
  pageId: 'wpg_page',
  title: 'My Page',
  body: 'hello',
  contentFormat: 'markdown',
  contentJson: undefined,
  authorUserId: null,
  authorExecutionId: null,
  planStatus: null,
  planSummary: null,
  planSourceRef: null,
  planRevisionNumber: null,
  createdAt: 100n,
  ...overrides,
})

describe('resolveDocsMode', () => {
  it('maps known kinds and defaults everything else to overview', () => {
    expect(resolveDocsMode('runbook')).toBe('runbook')
    expect(resolveDocsMode('decision-record')).toBe('explanation')
    expect(resolveDocsMode('investigation')).toBe('explanation')
    expect(resolveDocsMode('specification')).toBe('reference')
    expect(resolveDocsMode('issue-plan')).toBe('overview')
    expect(resolveDocsMode('document')).toBe('overview')
    expect(resolveDocsMode(null)).toBe('overview')
  })
})

describe('planFieldsOf', () => {
  it('prefers plan metadata over page-level plan fields', () => {
    const result = planFieldsOf(page({ kind: 'plan', planStatus: null }), {
      pageId: 'wpg_page',
      kind: 'project',
      status: 'draft',
      summary: 'meta summary',
    })
    expect(result).toEqual({
      planKind: 'project',
      planStatus: 'draft',
      planSummary: 'meta summary',
    })
  })

  it('falls back to page columns when no metadata row exists', () => {
    const result = planFieldsOf(
      page({
        kind: 'issue-plan',
        planStatus: 'active',
        planSummary: 'page summary',
      }),
      null
    )
    expect(result).toEqual({
      planKind: 'issue-plan',
      planStatus: 'active',
      planSummary: 'page summary',
    })
  })
})

describe('pickLatestRevision', () => {
  it('returns null when a page has no revisions', () => {
    expect(pickLatestRevision(page(), [])).toBeNull()
  })

  it('honors the explicit current revision pointer', () => {
    const oldRev = revision({ id: 'wrv_old', createdAt: 50n })
    const current = revision({ id: 'wrv_current', createdAt: 60n })
    const newest = revision({ id: 'wrv_newest', createdAt: 999n })
    expect(
      pickLatestRevision(page({ currentRevisionId: 'wrv_current' }), [
        oldRev,
        current,
        newest,
      ])
    ).toBe(current)
  })

  it('falls back to max createdAt when the pointer is missing or stale', () => {
    const first = revision({ id: 'wrv_a', createdAt: 10n })
    const second = revision({ id: 'wrv_b', createdAt: 20n })
    expect(pickLatestRevision(page(), [second, first])).toBe(second)
    expect(
      pickLatestRevision(page({ currentRevisionId: 'wrv_gone' }), [
        first,
        second,
      ])
    ).toBe(second)
  })
})

describe('draftedByOf', () => {
  it('prefers execution attribution, then user, then unattributed', () => {
    expect(
      draftedByOf(revision({ authorExecutionId: 'ex1', authorUserId: 'u1' }))
    ).toEqual({
      kind: 'execution',
      id: 'ex1',
    })
    expect(draftedByOf(revision({ authorUserId: 'u1' }))).toEqual({
      kind: 'user',
      id: 'u1',
    })
    expect(draftedByOf(revision())).toEqual({ kind: 'user', id: null })
  })
})

describe('orderRevisions', () => {
  it('sorts ascending by createdAt with stable id tiebreak', () => {
    const b = revision({ id: 'wrv_b', createdAt: 10n })
    const a = revision({ id: 'wrv_a', createdAt: 10n })
    expect(orderRevisions([b, a]).map((r) => r.id)).toEqual(['wrv_a', 'wrv_b'])
  })
})

describe('wiki aliases and ids', () => {
  it('builds stable wiki id aliases and body section keys', () => {
    expect(wikiIdAlias('wpg_abc')).toBe('wiki:wpg_abc')
    expect(WIKI_BODY_SECTION_KEY).toBe('body')
  })

  it('mints prefixed ids for every row one page needs', () => {
    const minted = mintPageIds(2)
    expect(minted.pageId.startsWith('dpg_')).toBe(true)
    expect(minted.sectionId.startsWith('dsec_')).toBe(true)
    expect(minted.navId.startsWith('dnav_')).toBe(true)
    expect(minted.aliasId.startsWith('dal_')).toBe(true)
    expect(minted.searchId.startsWith('dsch_')).toBe(true)
    expect(minted.publicationId.startsWith('dpub_')).toBe(true)
    expect(minted.revisionIds).toHaveLength(2)
    expect(minted.revisionIds.every((id) => id.startsWith('drv_'))).toBe(true)
    expect(minted.snapshotIds.every((id) => id.startsWith('drs_'))).toBe(true)
    const all = [
      minted.pageId,
      minted.sectionId,
      minted.navId,
      minted.aliasId,
      minted.searchId,
      minted.publicationId,
      ...minted.revisionIds,
      ...minted.snapshotIds,
    ]
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('hasAssociationCovering', () => {
  const assoc = (targetType: string, targetId: string) => ({
    id: `wpa_${targetType}_${targetId}`,
    tenantId: 't1',
    projectId: 'p1',
    pageId: 'wpg_page',
    targetType,
    targetId,
    relation: 'plans',
    createdByUserId: null,
    createdByExecutionId: null,
    createdAt: 1n,
  })

  it('detects existing coverage regardless of relation', () => {
    expect(
      hasAssociationCovering([assoc('issue', 'iss_1')], 'issue', 'iss_1')
    ).toBe(true)
    expect(
      hasAssociationCovering([assoc('issue', 'iss_1')], 'issue', 'iss_2')
    ).toBe(false)
    expect(
      hasAssociationCovering([assoc('issue', 'iss_1')], 'run', 'iss_1')
    ).toBe(false)
  })
})
