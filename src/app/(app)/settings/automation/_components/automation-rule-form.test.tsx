/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  automationRulesClient: {
    create: mocks.create,
    update: mocks.update,
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))

const { AutomationRuleForm } = await import('./automation-rule-form.js')
const { blankUiRule } = await import('@/lib/automation-mappers')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.create.mockResolvedValue({
    data: { object: 'projects.automation-rule', id: 'arl_1' },
    error: null,
  })
  mocks.update.mockResolvedValue({
    data: { object: 'projects.automation-rule', id: 'arl_1' },
    error: null,
  })
})

afterEach(cleanup)

describe('AutomationRuleForm', () => {
  it('saves a signed date offset and lets the user explicitly enable its schedule', async () => {
    render(<AutomationRuleForm mode="create" initial={blankUiRule()} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Planned start review' } })
    fireEvent.change(screen.getByLabelText('Trigger'), { target: { value: 'date-offset' } })
    expect(screen.getByLabelText('Enabled')).not.toBeChecked()
    fireEvent.change(screen.getByLabelText('Record date'), { target: { value: 'issue.plannedStartDate' } })
    fireEvent.change(screen.getByLabelText('Days offset'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create rule' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      trigger: 'date-offset',
      enabled: false,
      dateOffset: { field: 'issue.plannedStartDate', days: 2 },
    })))
  })


  it('creates a rule with service-shaped actions', async () => {
    render(<AutomationRuleForm mode="create" initial={blankUiRule()} />)

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Notify on done' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create rule' }))

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Notify on done',
        trigger: 'work-item.created',
        projectId: null,
        actions: [{ type: 'notify', userId: '', title: '' }],
      })
    )
    expect(await screen.findByText('Create rule')).toBeInTheDocument()
    expect(mocks.push).toHaveBeenCalledWith('/settings/automation')
  })

  it('blocks a create without a name before calling the API', async () => {
    render(<AutomationRuleForm mode="create" initial={blankUiRule()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Create rule' }))

    expect(await screen.findByText('Rule not created')).toBeInTheDocument()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
