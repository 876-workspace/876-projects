import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { ModelName } from './model-name'

describe('ModelName', () => {
  it('links known models to the model catalogue page with brand icon and effort', () => {
    render(
      <ModelName
        modelKey="claude-sonnet-5-5"
        name="Claude Sonnet 5.5"
        iconKey="organizations/anthropic"
        effort="high"
      />
    )
    const link = screen.getByRole('link', { name: /Claude Sonnet 5\.5/i })
    expect(link).toHaveAttribute(
      'href',
      '/runs/ai-catalog/models/claude-sonnet-5-5'
    )
    expect(screen.getByText('· high')).toBeInTheDocument()
  })

  it('hides effort when showEffort is false', () => {
    render(
      <ModelName
        modelKey="claude-sonnet-5-5"
        name="Claude Sonnet 5.5"
        effort="high"
        showEffort={false}
      />
    )
    expect(screen.queryByText('· high')).not.toBeInTheDocument()
  })

  it('renders raw identifier with Unknown model tooltip when modelKey is null', async () => {
    const user = userEvent.setup()
    render(
      <ModelName
        modelKey={null}
        rawModelIdentifier="custom/experimental-v1"
        effort="medium"
      />
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    const trigger = screen.getByText('custom/experimental-v1')
    expect(trigger).toBeInTheDocument()
    expect(screen.getByText('· medium')).toBeInTheDocument()
    await user.hover(trigger)
    expect(await screen.findByText('Unknown model')).toBeInTheDocument()
  })
})
