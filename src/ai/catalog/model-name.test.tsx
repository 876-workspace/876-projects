import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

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

  it('shows unmatched raw harness identifiers without a link or /summary hover fetch', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    try {
      const user = userEvent.setup()
      render(
        <ModelName
          modelKey="opencode/deepseek-v4.1-flash-free"
          rawModelIdentifier="opencode/deepseek-v4.1-flash-free"
          name="Deepseek V4.1 Flash Free"
        />
      )
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      const trigger = screen.getByText('Deepseek V4.1 Flash Free')
      expect(trigger).toBeInTheDocument()
      await user.hover(trigger)
      expect(
        await screen.findByText('opencode/deepseek-v4.1-flash-free')
      ).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('hides the brand icon in both linked and unknown-model branches when showIcon is false', () => {
    const { container, rerender } = render(
      <ModelName
        modelKey="claude-sonnet-5-5"
        name="Claude Sonnet 5.5"
        iconKey="organizations/anthropic"
        showIcon={false}
      />
    )
    expect(container.querySelector('img')).toBeNull()
    expect(
      screen.getByRole('link', { name: /Claude Sonnet 5\.5/i })
    ).toBeInTheDocument()

    rerender(
      <ModelName
        modelKey={null}
        rawModelIdentifier="claude-sonnet-5-5"
        iconKey="providers/anthropic"
        showIcon={false}
      />
    )
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('claude-sonnet-5-5')).toBeInTheDocument()
  })
})
