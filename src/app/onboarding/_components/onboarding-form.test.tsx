/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createOrganization: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client', () => ({
  client: { onboarding: { createOrganization: mocks.createOrganization } },
}))

import { OnboardingForm } from './onboarding-form'

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.createOrganization.mockResolvedValue({ data: {}, error: null })
})

describe('Projects onboarding preference profiles', () => {
  it('sends the chosen profile with new workspace provisioning', async () => {
    const user = userEvent.setup()
    render(<OnboardingForm />)
    await user.type(screen.getByLabelText('Organization name'), 'New Team')
    await user.selectOptions(
      screen.getByLabelText('Projects preferences'),
      'detailed-engineering'
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(mocks.createOrganization).toHaveBeenCalledWith({
      name: 'New Team',
      preferenceProfile: 'detailed-engineering',
    })
    expect(mocks.replace).toHaveBeenCalledWith('/')
  })

  it('does not offer or send a new-workspace profile for an existing organization', async () => {
    const user = userEvent.setup()
    render(<OnboardingForm existingOrgName="Existing Team" />)
    expect(
      screen.queryByLabelText('Projects preferences')
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add 876 Projects' }))
    expect(mocks.createOrganization).toHaveBeenCalledWith({})
  })
})
