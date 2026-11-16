/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { docsTieredTocEntries } from '../docs-tiers.js'
import { unitMetaFromPage } from '../docs-units.js'
import { DocsDetail } from './docs-data.js'
import { DocsMobileSections } from './docs-mobile.js'

/**
 * Plan stripe-style-documentation §8 (Phase 10), the 390 px row: on a phone
 * the "On this page" disclosure must lead only to sections the reader's
 * article shows. Fixture F3 (business rule "Execution rule evaluator") as a
 * reader receives it: maintainer fields already stripped by the API.
 */
vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

afterEach(cleanup)

function section(
  key: string,
  title: string,
  bodyMarkdown: string
): DocsSection {
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    tenantId: 't',
    projectId: 'prj',
    pageId: 'p1',
    key,
    title,
    order: 0,
    owner: 'authored',
    bodyMarkdown,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
  } as DocsSection
}

/** F3 after the API's reader stripping (no status, no openQuestions). */
const readerFields = {
  purpose: 'Decides whether an agent may run a step.',
  rule: 'An execution runs only when no protected rule blocks its route.',
  triggers: ['An agent starts an execution'],
  inputs: [{ name: 'route', type: 'string' }],
  outcome: 'The execution starts or is refused with a reason.',
  edgeCases: [
    {
      case: 'The route is suspended',
      behaviour: 'Refused',
      recovery: 'Resume the route',
    },
  ],
  enforcedAt: [
    'apps/api/src/modules/delivery/delivery.execution-policy.ts#evaluate',
  ],
}

const page = {
  object: 'projects.docs-page',
  id: 'p1',
  tenantId: 't',
  projectId: 'prj',
  key: 'business-rule/execution-rule-evaluator',
  title: 'Execution rule evaluator',
  summary: 'Decides whether an agent may start an execution.',
  entityId: null,
  mode: 'reference',
  audience: 'developer',
  visibility: 'internal',
  lifecycle: 'active',
  parentPageId: null,
  navigationOrder: null,
  publishedRevisionId: 'rev_1',
  structureVersion: 1,
  createdAt: 1,
  updatedAt: 1_700_000_000,
  unitKind: 'business-rule',
  unitKey: 'business-rule:apps/api/execution-rule-evaluator',
  unitStatus: null,
}

const detail = {
  object: 'projects.docs-page-detail',
  placement: null,
  approval: {
    awaiting: false,
    since: null,
    approvedBy: null,
    approvedAt: null,
  },
  publication: { boundary: null, revision: null, evidence: null },
  page,
  sections: [
    section(
      'fields',
      'Structured fields',
      `\`\`\`json\n${JSON.stringify(readerFields)}\n\`\`\``
    ),
  ],
  parents: [],
} as unknown as DocsPageDetail

describe('acceptance: the phone table of contents matches the reader article (F3)', () => {
  it('lists the same sections as the desktop table of contents (the tiered view)', () => {
    const unit = unitMetaFromPage(page)
    const mobile = render(<DocsMobileSections detail={detail} unit={unit} />)
    const targets = [
      ...mobile.container.querySelectorAll<HTMLAnchorElement>('nav a'),
    ].map((a) => a.getAttribute('href')!.slice(1))
    expect(targets.length).toBeGreaterThan(0)
    expect(targets).toEqual(
      docsTieredTocEntries(detail, unit).map((entry) => entry.id)
    )
  })

  it('links only to sections that are open in the article, not inside the closed How it is built', () => {
    const unit = unitMetaFromPage(page)
    const mobile = render(<DocsMobileSections detail={detail} unit={unit} />)
    const targets = [
      ...mobile.container.querySelectorAll<HTMLAnchorElement>('nav a'),
    ].map((a) => a.getAttribute('href')!.slice(1))
    mobile.unmount()

    const article = render(<DocsDetail detail={detail} canMaintain={false} />)
    const built = article.container.querySelector(
      '[data-testid="docs-how-its-built"]'
    )
    const hidden = targets.filter((id) => {
      const target = article.container.querySelector(`[id="${CSS.escape(id)}"]`)
      return !target || (built?.contains(target) ?? false)
    })
    expect(hidden).toEqual([])
  })
})
