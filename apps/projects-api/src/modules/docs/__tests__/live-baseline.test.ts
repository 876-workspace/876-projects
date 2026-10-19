import { describe, expect, it } from 'vitest'

import {
  LIVE_DOC_PAGES,
  liveDocPageMetadataMatches,
  liveDocPageSyncStatus,
  liveDocSectionsMatch,
} from '../live-baseline.js'
import { LIVE_ENTITY_SEED } from '../live-entities.js'

const MODES = new Set([
  'overview',
  'tutorial',
  'how-to',
  'reference',
  'explanation',
  'runbook',
  'architecture',
])
const AUDIENCES = new Set([
  'user',
  'developer',
  'operator',
  'administrator',
  'internal',
])

describe('Live baseline Docs', () => {
  it('detects metadata changes independently from section revisions', () => {
    const metadata = {
      title: 'Live',
      summary: 'Observed agent presence.',
      sourceReferences: ['apps/projects-api/src/modules/runtime'],
      entityId: 'swent_live',
      mode: 'overview',
      audience: 'developer',
      parentPageId: null,
      navigationOrder: 1,
    }
    expect(liveDocPageMetadataMatches(metadata, metadata)).toBe(true)
    expect(
      liveDocPageMetadataMatches(metadata, {
        ...metadata,
        summary: 'Updated summary.',
      })
    ).toBe(false)
    expect(
      liveDocPageMetadataMatches(metadata, {
        ...metadata,
        sourceReferences: ['apps/projects-api/src/modules/docs'],
      })
    ).toBe(false)
    const sections = [
      {
        key: 'overview',
        title: 'Overview',
        bodyMarkdown: 'Durable rules.',
      },
    ]
    const currentSections = [
      { ...sections[0]!, order: 0, contentFormat: 'markdown' },
    ]
    expect(
      liveDocPageSyncStatus(metadata, metadata, currentSections, sections)
    ).toBe('unchanged')
    expect(
      liveDocPageSyncStatus(
        metadata,
        { ...metadata, summary: 'Updated summary.' },
        currentSections,
        sections
      )
    ).toBe('metadata')
    expect(
      liveDocPageSyncStatus(metadata, metadata, currentSections, [
        { ...sections[0]!, title: 'Updated title' },
      ])
    ).toBe('sections')
  })

  it('detects section title, ordering, and body changes without treating extra authored sections as seed drift', () => {
    const sections = [
      {
        key: 'one',
        title: 'One',
        order: 0,
        bodyMarkdown: 'First section.',
      },
      {
        key: 'two',
        title: 'Two',
        order: 1,
        bodyMarkdown: 'Second section.',
      },
    ]
    const current = sections.map((section) => ({
      ...section,
      contentFormat: 'markdown',
    }))
    expect(liveDocSectionsMatch(current, sections)).toBe(true)
    expect(
      liveDocSectionsMatch(
        [{ ...current[0]!, title: 'Renamed' }, current[1]!],
        sections
      )
    ).toBe(false)
    expect(
      liveDocSectionsMatch(
        [
          { ...current[0]!, order: 1 },
          { ...current[1]!, order: 0 },
        ],
        sections
      )
    ).toBe(false)
    expect(
      liveDocSectionsMatch(
        [...current, { ...current[1]!, key: 'extra', order: 2 }],
        sections
      )
    ).toBe(true)
  })

  it('keeps page keys unique and declares the authored home explicitly', () => {
    const keys = LIVE_DOC_PAGES.map((page) => page.key)
    expect(new Set(keys).size).toBe(keys.length)
    const roots = LIVE_DOC_PAGES.filter((page) => page.parentKey === null)
    expect(roots.map((page) => page.key)).toEqual(['docs-home', 'live'])
    for (const page of LIVE_DOC_PAGES) {
      if (page.parentKey !== null)
        expect(keys, `${page.key} parent`).toContain(page.parentKey)
    }
  })

  it('leaves the product home unbound and links concept pages to Live entities', () => {
    const entities = new Set(LIVE_ENTITY_SEED.map((entity) => entity.key))
    for (const page of LIVE_DOC_PAGES)
      if (page.key === 'docs-home') expect(page.entityKey).toBeNull()
      else expect([...entities], `${page.key} entity`).toContain(page.entityKey)
  })
  it('keeps source evidence in structured metadata instead of reader prose', () => {
    for (const page of LIVE_DOC_PAGES)
      for (const section of page.sections) {
        expect(section.bodyMarkdown).not.toContain('Evidence:')
        for (const source of section.sourceReferences ?? [])
          expect(source).toMatch(/^(apps|packages)\//)
      }
    expect(
      LIVE_DOC_PAGES.flatMap((page) =>
        page.sections.flatMap((section) => section.sourceReferences ?? [])
      ).length
    ).toBeGreaterThan(20)
  })

  it('uses only specified modes and audiences', () => {
    for (const page of LIVE_DOC_PAGES) {
      expect([...MODES], `${page.key} mode`).toContain(page.mode)
      expect([...AUDIENCES], `${page.key} audience`).toContain(page.audience)
      expect(page.summary.trim().length).toBeGreaterThan(0)
      expect(page.navigationOrder).toBeGreaterThan(0)
    }
  })

  it('gives every page structured, substantive sections', () => {
    for (const page of LIVE_DOC_PAGES) {
      expect(page.sections.length, `${page.key} sections`).toBeGreaterThan(0)
      const keys = page.sections.map((section) => section.key)
      expect(new Set(keys).size, `${page.key} section keys`).toBe(keys.length)
      for (const section of page.sections) {
        expect(section.title.trim().length).toBeGreaterThan(0)
        expect(
          section.bodyMarkdown.trim().length,
          `${page.key}/${section.key} body`
        ).toBeGreaterThanOrEqual(120)
      }
    }
  })

  it('documents Live invariants and admission rules', () => {
    const rules = LIVE_DOC_PAGES.find((page) => page.key === 'live-rules')
    expect(rules).toBeDefined()
    expect(rules?.sections.map((section) => section.key)).toEqual([
      'admission-and-presence',
      'documentation-impact-obligations',
    ])
  })

  it('introduces Projects and points readers to product, architecture, and permission concepts', () => {
    const home = LIVE_DOC_PAGES.find((page) => page.key === 'docs-home')
    expect(home).toMatchObject({
      title: '876 Projects',
      entityKey: null,
      mode: 'overview',
    })
    expect(home?.sections.map((section) => section.title)).toEqual([
      'Start here',
      'Where to go next',
    ])
    expect(home?.sections[1]?.bodyMarkdown).toContain('Live Architecture')
    expect(home?.sections[1]?.bodyMarkdown).toContain('Live Admission')
  })

  it('covers every Live entity with at least one page', () => {
    const covered = new Set(LIVE_DOC_PAGES.map((page) => page.entityKey))
    for (const entity of LIVE_ENTITY_SEED)
      expect([...covered], entity.key).toContain(entity.key)
  })
})
