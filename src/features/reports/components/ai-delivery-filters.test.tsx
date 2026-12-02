import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { list: mocks.list } },
}))
const { AiDeliveryFilters } = await import('./ai-delivery-filters.js')
beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    data: { data: [{ id: 'prj_1', name: 'Named project' }] },
    error: null,
  })
})
it('uses tenant project names inside the single Filter menu and preserves the selected period in GET filters', async () => {
  render(
    await AiDeliveryFilters({
      orgId: 'org_1',
      period: { from: 100, to: 200, projectId: 'prj_1' },
    })
  )
  expect(mocks.list).toHaveBeenCalledWith('org_1')
  expect(screen.getByText('Named project')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
  expect(screen.getByRole('option', { name: 'Named project' })).toHaveValue(
    'prj_1'
  )
  expect(screen.getByLabelText('Project')).toHaveValue('prj_1')
  const form = screen.getByRole('form', { name: 'Analytics filters' })
  expect(form).toHaveAttribute('method', 'get')
  expect(form.querySelector('input[name="from"]')).toHaveValue('100')
  expect(form.querySelector('input[name="to"]')).toHaveValue('200')
})
it('keeps project-choice outages visible', async () => {
  mocks.list.mockResolvedValue({
    data: null,
    error: { code: 'projects/unavailable', message: 'Unavailable' },
  })
  render(
    await AiDeliveryFilters({ orgId: 'org_1', period: { from: 100, to: 200 } })
  )
  expect(screen.getByText('Project choices unavailable')).toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
})
