import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DocsCoverageEntry,
  DocsGapsResponse,
  SoftwareEntity,
} from '@876/projects/contracts'
import { EntityCoverage } from './entity-coverage'

const mocks = vi.hoisted(() => ({ gaps: vi.fn(), create: vi.fn() }))
vi.mock('../_lib/coverage-actions', () => ({
  loadCoverageGaps: mocks.gaps,
  createDocumentationIssue: mocks.create,
}))

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.gaps.mockResolvedValue({ data: gaps, error: null })
  mocks.create.mockResolvedValue({
    data: { id: 'issue', identifier: 'DOC-7' },
    error: null,
  })
})

const complete = { missing: 0, stale: 0, stub: 0, incomplete: 0, ok: 5 }
const partial = { missing: 2, stale: 1, stub: 3, incomplete: 1, ok: 4 }
const gaps: DocsGapsResponse = {
  depth: 'standard',
  totals: partial,
  unbound: [],
  gaps: [
    {
      entityId: 'billing',
      entityKey: 'billing',
      entityName: 'Billing',
      kind: 'endpoint',
      unitKey: 'billing/create',
      suggestedUnitKey: 'billing/create',
      state: 'incomplete',
      reason: 'Missing required fields: request, response.',
      missingFields: ['request', 'response'],
      paths: ['api/billing.ts'],
      rule: 'http-api',
    },
  ],
  hasMore: true,
  nextCursor: 'billing:billing/create',
  templates: {},
}

function entity(
  id: string,
  name: string,
  kind: SoftwareEntity['kind'],
  parentEntityId: string | null = null,
  docDepth: SoftwareEntity['docDepth'] = 'documented'
): SoftwareEntity {
  return {
    object: 'projects.software-entity',
    id,
    key: id,
    name,
    kind,
    projectId: 'project',
    aliases: [],
    profile: 'generic',
    summary: null,
    lifecycle: 'active',
    docDepth,
    reviewState: 'accepted',
    origin: 'manual',
    evidenceSource: 'human',
    confidence: 'high',
    verificationState: 'confirmed',
    parentEntityId,
    docPageId: null,
    attributes: null,
    clientVisible: false,
    revision: 1,
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
  }
}
const entities = [
  entity('app', 'Application', 'application'),
  entity('accounts', 'Accounts', 'area', 'app'),
  entity('billing', 'Billing', 'area', 'app', 'outline'),
]
const entries: DocsCoverageEntry[] = entities.map((entity) => ({
  entityId: entity.id,
  entityKey: entity.key,
  entityName: entity.name,
  kind: entity.kind,
  state: entity.docDepth,
  pageId: null,
  hasPublishedRevision: true,
  totals: entity.id === 'billing' ? partial : complete,
}))

function view(extra: Partial<Parameters<typeof EntityCoverage>[0]> = {}) {
  return render(
    <EntityCoverage
      projectId="project"
      entities={entities}
      entries={entries}
      unbound={[]}
      {...extra}
    />
  )
}

describe('Maintain entity coverage', () => {
  it('groups both Areas beneath the product, shows exact server totals and depth definitions', () => {
    view()
    const product = screen.getByRole('list', { name: 'Application' })
    const accounts = within(product)
      .getByRole('button', { name: 'Accounts' })
      .closest('li')!
    const billing = within(product)
      .getByRole('button', { name: 'Billing' })
      .closest('li')!
    expect(
      within(accounts).getByText('5 of 5 pages verified')
    ).toBeInTheDocument()
    expect(
      within(billing).getByText('4 of 11 pages verified')
    ).toBeInTheDocument()
    for (const state of ['missing', 'stale', 'stub', 'incomplete'] as const) {
      expect(
        within(billing).getByText(`${state}: ${gaps.totals[state]}`)
      ).toBeInTheDocument()
      expect(
        within(accounts).queryByText(new RegExp(`${state}:`))
      ).not.toBeInTheDocument()
    }
    expect(
      within(billing).getByTitle(
        'The overview is written; detail pages are missing or stubs.'
      )
    ).toHaveTextContent('outline')
    expect(
      within(accounts).queryByRole('button', { name: 'Document this area' })
    ).not.toBeInTheDocument()
    expect(mocks.gaps).not.toHaveBeenCalled()
  })

  it('loads the selected Area gaps with incomplete fields and follows nextCursor', async () => {
    view()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Billing' }))
    )
    expect(mocks.gaps).toHaveBeenCalledWith('project', 'billing', undefined)
    expect(
      screen.getByRole('cell', { name: 'API endpoint' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('cell', { name: 'billing/create' })
    ).toBeInTheDocument()
    expect(screen.getByText('request')).toBeInTheDocument()
    expect(screen.getByText('response')).toBeInTheDocument()
    mocks.gaps.mockResolvedValueOnce({
      data: {
        ...gaps,
        gaps: [
          {
            ...gaps.gaps[0],
            suggestedUnitKey: 'billing/next',
            unitKey: null,
            state: 'missing',
          },
        ],
        nextCursor: null,
        hasMore: false,
      },
      error: null,
    })
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Page' }))
    )
    expect(mocks.gaps).toHaveBeenLastCalledWith(
      'project',
      'billing',
      gaps.nextCursor
    )
    expect(
      screen.getByRole('cell', { name: 'billing/next' })
    ).toBeInTheDocument()
    expect(screen.queryByText('billing/create')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Page' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('4 of 11 pages verified')).toBeInTheDocument()
  })

  it('creates exactly one documentation Issue for the selected entity and links its identifier', async () => {
    view()
    await act(async () =>
      fireEvent.click(
        screen.getByRole('button', { name: 'Document this area' })
      )
    )
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      projectId: 'project',
      entityId: 'billing',
    })
    expect(screen.getByRole('link', { name: 'DOC-7' })).toHaveAttribute(
      'href',
      '/issues/issue'
    )
    expect(
      screen.queryByRole('button', { name: 'Document this area' })
    ).not.toBeInTheDocument()
  })

  it('prevents repeated creation while pending and preserves an Issue if linking fails', async () => {
    let resolve!: (result: unknown) => void
    mocks.create.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done
      })
    )
    view()
    fireEvent.click(screen.getByRole('button', { name: 'Document this area' }))
    expect(
      screen.getByRole('button', { name: 'Document this area' })
    ).toBeDisabled()
    await act(async () =>
      resolve({
        data: { id: 'issue', identifier: 'DOC-7' },
        error: { message: 'Link failed' },
      })
    )
    expect(screen.getByRole('link', { name: 'DOC-7' })).toBeInTheDocument()
    expect(screen.getByText('Link failed')).toBeInTheDocument()
    expect(mocks.create).toHaveBeenCalledTimes(1)
  })

  it('lists unbound entities last without inventing coverage counts', () => {
    view({ unbound: [{ entityId: 'billing', entityKey: 'billing' }] })
    expect(
      screen.getByText(
        'No source is linked to these yet, so what they are missing cannot be worked out.'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Billing')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Billing' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('4 of 11 pages verified')).not.toBeInTheDocument()
  })

  it('shows only the empty state when there is no Software map', () => {
    const { container } = view({ entities: [], entries: [] })
    expect(container.textContent).toBe('Not documented yet')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('surfaces gap failures rather than showing stale data from the prior selection', async () => {
    view()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Billing' }))
    )
    mocks.gaps.mockResolvedValueOnce({
      data: null,
      error: { message: 'Gaps unavailable' },
    })
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Accounts' }))
    )
    expect(screen.getByText('Gaps unavailable')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
