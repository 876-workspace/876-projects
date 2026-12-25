/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ why: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { why: mocks.why } },
}))
import { DocsWhyData } from './docs-why-data'

beforeEach(() => vi.clearAllMocks())

it('surfaces failures instead of reporting an empty history', async () => {
  mocks.why.mockResolvedValue({ data: null, error: { message: 'Read failed' } })
  render(
    await DocsWhyData({
      orgId: 'org',
      projectId: 'project',
      entityId: 'entity',
    })
  )
  expect(screen.getByText('Read failed')).toBeInTheDocument()
  expect(
    screen.queryByText('No decision is linked to this page yet.')
  ).not.toBeInTheDocument()
})
