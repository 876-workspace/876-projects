/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { DocsDetail } from './components/docs-data.js'
import { buildDocsTieredView, isCodeLevelText } from './docs-tiers.js'
import { unitMetaFromPage } from './docs-units.js'

vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./components/docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

afterEach(cleanup)

function section(
  key: string,
  title: string,
  bodyMarkdown: string
): DocsSection {
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    key,
    title,
    bodyMarkdown,
    verifiedAt: null,
  } as DocsSection
}

const REQUEST_PROSE =
  '`GET /api/delivery/fleet` accepts an optional `machine` query parameter (`z.strictObject({ machine: z.string().min(1).optional() })`) and forwards the request abort signal (`request.signal`) to `projects.delivery.fleet.retrieve(auth.orgId, …)`.'
const AUTH =
  'Authenticated Next.js API session verified via requireApiAccess in src/lib/auth/api-permission.ts.'
const DATA_SCOPE =
  "Scoped to the authenticated caller's single organization (auth.orgId), optionally narrowed to one machine via ?machine."

/** Plan §8 fixture F1, the fleet endpoint page, as stored (D02). */
function fleet(extra: DocsSection[] = []): DocsPageDetail {
  const fields = {
    method: 'GET',
    path: '/api/delivery/fleet',
    auth: AUTH,
    permissions: [
      'module:delivery',
      'permission:delivery.view',
      'feature:projects-agents',
    ],
    dataScope: DATA_SCOPE,
  }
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
      id: 'p1',
      projectId: 'prj',
      key: 'endpoint/api-delivery-fleet',
      title: 'GET /api/delivery/fleet',
      summary:
        'Next.js BFF endpoint returning organization fleet machine status, protected rules, suspended routes, and account quota state.',
      entityId: null,
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      unitKind: 'endpoint',
      unitKey: 'endpoint:./api/delivery/fleet',
      unitStatus: 'draft',
    },
    sections: [
      section(
        'fields',
        'Structured fields',
        `\`\`\`json\n${JSON.stringify(fields)}\n\`\`\``
      ),
      section('request', 'Request', REQUEST_PROSE),
      ...extra,
    ],
    parents: [],
  } as unknown as DocsPageDetail
}

/** Text the reader sees: the article without the closed How it's built. */
function readerText(): string {
  const article = screen.getByRole('article').cloneNode(true) as HTMLElement
  article.querySelector('[data-testid="docs-how-its-built"]')?.remove()
  return article.textContent ?? ''
}

describe('code-level text', () => {
  it('recognises Zod, raw access keys and source paths, not fenced examples or plain words', () => {
    expect(isCodeLevelText('Body: `z.strictObject({})`.')).toBe(true)
    expect(isCodeLevelText('Needs module:delivery.')).toBe(true)
    expect(isCodeLevelText('Checked in src/lib/auth/api-permission.ts.')).toBe(
      true
    )
    expect(isCodeLevelText(DATA_SCOPE)).toBe(false)
    expect(
      isCodeLevelText('Requires a signed-in member who can view delivery.')
    ).toBe(false)
    expect(isCodeLevelText('Run it:\n```ts\nz.object({})\n```')).toBe(false)
    expect(isCodeLevelText(null)).toBe(false)
  })
})

describe('reader tier of an endpoint page (F1, D05)', () => {
  it('moves code-level prose and sentences, whole and unchanged, into How it is built', () => {
    const detail = fleet()
    const view = buildDocsTieredView(detail, unitMetaFromPage(detail.page))
    expect(view.blocks.map((block) => block.title)).not.toContain('Request')
    expect(view.lede?.auth).toBeNull()
    expect(view.lede?.dataScope).toBe(DATA_SCOPE)
    expect(view.lede?.operations).toHaveLength(1)
    const request = view.built.find((block) => block.id === 'request-built')!
    expect(request.prose?.bodyMarkdown).toBe(REQUEST_PROSE)
    expect(request.fields).toEqual({
      auth: AUTH,
      permissions: [
        'module:delivery',
        'permission:delivery.view',
        'feature:projects-agents',
      ],
    })
  })

  it('moves an unnamed section that holds code-level text, and keeps a plain one', () => {
    const detail = fleet([
      section(
        'access',
        'Access',
        "Enforces `requireApiAccess({ module: 'delivery' })`, defined in apps/web/src/lib/auth/api-permission.ts."
      ),
      section('notes', 'Notes', 'Machines report every minute.'),
    ])
    const view = buildDocsTieredView(detail, unitMetaFromPage(detail.page))
    expect(view.extras.map((entry) => entry.key)).toEqual(['notes'])
    expect(view.built.map((block) => block.id)).toContain('access-built')
  })

  it('renders no Zod, raw keys or source paths in the reader article; they stay in the closed How it is built', () => {
    render(<DocsDetail detail={fleet()} canMaintain={false} />)
    const text = readerText()
    for (const forbidden of [
      'z.strictObject',
      'module:delivery',
      'permission:delivery.view',
      'feature:projects-agents',
      'src/lib/auth/api-permission.ts',
      'localhost',
    ])
      expect(text).not.toContain(forbidden)
    expect(text).toContain('/api/delivery/fleet')
    expect(text).toContain(DATA_SCOPE)
    const built = screen.getByTestId('docs-how-its-built')
    expect(built).not.toHaveAttribute('open')
    expect(within(built).getByText(/z\.strictObject/)).toBeInTheDocument()
    expect(built).toHaveTextContent('module:delivery')
    expect(built).toHaveTextContent('src/lib/auth/api-permission.ts')
  })
})
