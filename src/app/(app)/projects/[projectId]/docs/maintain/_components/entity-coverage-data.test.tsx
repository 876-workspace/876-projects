import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DocsCoverage } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  gaps: vi.fn(),
  view: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { software: { list: mocks.list }, docs: { gaps: mocks.gaps } },
}))
vi.mock('./entity-coverage', () => ({
  EntityCoverage: (props: unknown) => {
    mocks.view(props)
    return <div>Coverage</div>
  },
}))
import { EntityCoverageData } from './entity-coverage-data'

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.list.mockResolvedValue({
    data: { data: [{ id: 'app' }], has_more: false },
    error: null,
  })
  mocks.gaps.mockResolvedValue({
    data: { unbound: [{ entityId: 'area', entityKey: 'area' }] },
    error: null,
  })
})
const coverage: DocsCoverage = {
  object: 'projects.docs-coverage',
  counts: {
    total: 1,
    'needs-review': 0,
    'possibly-stale': 0,
    stub: 1,
    outline: 0,
    documented: 0,
  },
  entries: [],
  backfillQueue: [],
  truncated: false,
  byKind: {},
  unboundPages: 0,
  conceptualAdvisories: [],
}

it('starts map and gap metadata reads together and passes the existing batch coverage totals through', async () => {
  let resolve!: (result: unknown) => void
  mocks.list.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    })
  )
  const rendered = EntityCoverageData({
    orgId: 'org',
    projectId: 'project',
    coverage,
  })
  expect(mocks.gaps).toHaveBeenCalledExactlyOnceWith('org', 'project', {
    limit: 1,
  })
  resolve({ data: { data: [{ id: 'app' }], has_more: false }, error: null })
  render(await rendered)
  expect(mocks.list).toHaveBeenCalledExactlyOnceWith('org', 'project', {
    limit: 100,
    startingAfter: undefined,
  })
  expect(mocks.view).toHaveBeenCalledWith({
    projectId: 'project',
    entities: [{ id: 'app' }],
    entries: coverage.entries,
    unbound: [{ entityId: 'area', entityKey: 'area' }],
  })
})

it('pages the Software map instead of losing Areas beyond the first page', async () => {
  mocks.list.mockResolvedValueOnce({
    data: { data: [{ id: 'app' }], has_more: true },
    error: null,
  })
  mocks.list.mockResolvedValueOnce({
    data: { data: [{ id: 'area' }], has_more: false },
    error: null,
  })
  render(
    await EntityCoverageData({ orgId: 'org', projectId: 'project', coverage })
  )
  expect(mocks.list).toHaveBeenNthCalledWith(2, 'org', 'project', {
    limit: 100,
    startingAfter: 'app',
  })
  expect(mocks.view).toHaveBeenCalledWith(
    expect.objectContaining({ entities: [{ id: 'app' }, { id: 'area' }] })
  )
  expect(mocks.gaps).toHaveBeenCalledTimes(1)
})

it.each(['map', 'gaps'])(
  'surfaces %s failures instead of substituting an empty Software map',
  async (failure) => {
    const result = { data: null, error: { message: 'Coverage unavailable' } }
    if (failure === 'map') mocks.list.mockResolvedValueOnce(result)
    else mocks.gaps.mockResolvedValueOnce(result)
    render(
      await EntityCoverageData({ orgId: 'org', projectId: 'project', coverage })
    )
    expect(screen.getByText('Coverage unavailable')).toBeInTheDocument()
    expect(mocks.view).not.toHaveBeenCalled()
  }
)
