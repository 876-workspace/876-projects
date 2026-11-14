import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { plans: { documents: { list: mocks.list, get: mocks.get } } },
}))
import { PlanDocumentsData } from './plan-documents-data.js'

const props = { orgId: 'org_1', projectId: 'prj_1', planId: 'plan_1' }

beforeEach(() => {
  vi.clearAllMocks()
})

it('loads summaries on the server without requesting document bodies', async () => {
  const documents = [
    {
      id: 'doc_1',
      planId: 'plan_1',
      kind: 'runbook',
      path: 'runbook.md',
      title: 'Delivery steps',
      byteSize: 24,
      updatedAt: 1700000000,
    },
  ]
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: documents },
    error: null,
  })
  render(await PlanDocumentsData(props))
  expect(screen.getByRole('region', { name: 'Documents' })).toBeInTheDocument()
  expect(mocks.list).toHaveBeenCalledExactlyOnceWith('org_1', 'plan_1')
  expect(mocks.get).not.toHaveBeenCalled()
})

it('omits the section after an empty summaries response', async () => {
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
  const { container } = render(await PlanDocumentsData(props))
  expect(container).toBeEmptyDOMElement()
})

it('shows a local service error instead of representing failure as an empty list', async () => {
  mocks.list.mockResolvedValue({
    data: null,
    error: { code: 'projects/unavailable', message: 'Unavailable.' },
  })
  render(await PlanDocumentsData(props))
  expect(screen.getByRole('alert')).toHaveTextContent('Unavailable.')
})
