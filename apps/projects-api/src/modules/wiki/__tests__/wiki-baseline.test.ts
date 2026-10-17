import type { Router } from 'express'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../wiki.controller.js', () => ({
  listPages: vi.fn(),
  listPageSummaries: vi.fn(),
  createPage: vi.fn(),
  retrievePage: vi.fn(),
  updatePage: vi.fn(),
  removePage: vi.fn(),
  listRevisions: vi.fn(),
  retrieveRevision: vi.fn(),
  restoreRevision: vi.fn(),
}))
vi.mock('../wiki.plans.service.js', () => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  history: vi.fn(),
  exportPlan: vi.fn(),
  update: vi.fn(),
  linksUpdate: vi.fn(),
  createWork: vi.fn(),
}))
vi.mock('../wiki.lineage.service.js', () => ({
  supersede: vi.fn(),
  lineage: vi.fn(),
}))

import { createPlansRouter } from '../wiki.plans.routes.js'
import { createWikiRouter } from '../wiki.routes.js'
import { WIKI_PAGE_KINDS } from '../wiki.schemas.js'

interface StackLayer {
  route?: { path: string; methods: Record<string, boolean> }
}

function routeTable(router: Router): string[] {
  const rows: string[] = []
  const stack = (router.stack ?? []) as StackLayer[]
  for (const layer of stack) {
    if (!layer.route) continue
    for (const [method, enabled] of Object.entries(layer.route.methods)) {
      if (enabled) rows.push(`${method.toUpperCase()} ${layer.route.path}`)
    }
  }
  return rows.sort()
}

// M0 baseline: the Wiki HTTP surface is frozen. Any change here must be an
// intentional migration step (M3-M6), not feature work.
describe('wiki M0 baseline surface', () => {
  it('exposes the frozen wiki route table', () => {
    expect(routeTable(createWikiRouter())).toEqual([
      'DELETE /:pageRef',
      'GET /',
      'GET /-/summaries',
      'GET /:pageRef',
      'GET /:pageRef/revisions',
      'GET /:pageRef/revisions/:revisionId',
      'PATCH /:pageRef',
      'POST /',
      'POST /:pageRef/restore',
    ])
  })

  it('exposes the frozen plans route table', () => {
    expect(routeTable(createPlansRouter())).toEqual([
      'GET /',
      'GET /:pageRef',
      'GET /:pageRef/export',
      'GET /:pageRef/history',
      'GET /:pageRef/lineage',
      'PATCH /:pageRef',
      'POST /',
      'POST /:pageRef/supersede',
      'POST /:pageRef/work',
      'PUT /:pageRef/links',
    ])
  })

  it('keeps the frozen wiki page kinds', () => {
    // NOTE: 'plan' appears twice upstream; recorded as-is, not fixed.
    expect([...WIKI_PAGE_KINDS]).toEqual([
      'document',
      'plan',
      'specification',
      'plan',
      'investigation',
      'architecture',
      'decision-record',
      'runbook',
      'handoff',
      'postmortem',
    ])
  })
})
