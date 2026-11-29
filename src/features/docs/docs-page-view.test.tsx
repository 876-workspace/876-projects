/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail } from '@876/projects/contracts'

import { DocsDetail } from './components/docs-data.js'
import { isDocsPageHidden } from './docs-page-view.js'
import { unitMetaFromPage } from './docs-units.js'

vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./components/docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

afterEach(cleanup)

const ANCHORS = [
  'op-get-v1-auth-methods',
  'op-post-v1-auth-oidc-begin',
  'op-post-v1-auth-oidc-complete',
]

/** Plan §8 fixture F2: one page whose content is its three operations. */
function signIn(
  page: Record<string, unknown> = {},
  fields: Record<string, unknown> = {
    operations: [
      { method: 'GET', path: '/v1/auth/methods' },
      { method: 'POST', path: '/v1/auth/oidc/begin' },
      { method: 'POST', path: '/v1/auth/oidc/complete' },
    ],
  }
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    publication: { boundary: null, revision: null, evidence: null },
    page: {
      object: 'projects.docs-page',
      id: 'p2',
      projectId: 'prj',
      key: 'endpoint/sign-in-methods',
      title: 'Sign-in methods and OIDC sign-in endpoints',
      summary: null,
      entityId: null,
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      unitKind: 'endpoint',
      unitKey: 'endpoint:apps/api/auth',
      unitStatus: 'draft',
      ...page,
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: 'sec_fields',
        key: 'fields',
        title: 'Structured fields',
        bodyMarkdown: `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``,
        verifiedAt: null,
      },
    ],
    parents: [],
  } as unknown as DocsPageDetail
}

describe('an endpoint page whose content is its operations (F2)', () => {
  it('is shown to readers', () => {
    const detail = signIn()
    expect(isDocsPageHidden(detail, unitMetaFromPage(detail.page))).toBe(false)
  })

  it('counts the summary and the auth sentence as content too', () => {
    const summary = signIn(
      { summary: 'Lists sign-in methods and runs OIDC.' },
      {}
    )
    expect(isDocsPageHidden(summary, unitMetaFromPage(summary.page))).toBe(
      false
    )
    const auth = signIn({}, { auth: 'Public: no credential is needed.' })
    expect(isDocsPageHidden(auth, unitMetaFromPage(auth.page))).toBe(false)
  })

  it('is still hidden when it has nothing at all, or is a stub', () => {
    const empty = signIn({}, {})
    expect(isDocsPageHidden(empty, unitMetaFromPage(empty.page))).toBe(true)
    const stub = signIn({ unitStatus: 'stub' })
    expect(isDocsPageHidden(stub, unitMetaFromPage(stub.page))).toBe(true)
  })

  it('renders one anchored entry per operation, so every menu anchor exists', () => {
    const { container } = render(<DocsDetail detail={signIn()} />)
    const built = container.querySelector('[data-testid="docs-how-its-built"]')
    for (const anchor of ANCHORS) {
      const target = container.querySelector(`[id="${anchor}"]`)
      expect(target, anchor).not.toBeNull()
      expect(built?.contains(target) ?? false, anchor).toBe(false)
    }
    expect(
      container.querySelector('[id="op-post-v1-auth-oidc-begin"]')
    ).toHaveTextContent('POST/v1/auth/oidc/begin')
  })
})
