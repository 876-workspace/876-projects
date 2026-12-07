import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ModelName } from './model-name'

describe('ModelName', () => {
  it('links known models to the model catalogue page with the model own logo and effort', () => {
    const { container } = render(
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
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/models/claude.svg'
    )
    expect(screen.getByText('· high')).toBeInTheDocument()
  })

  it('shows the Gemini model logo rather than Google provider logo', () => {
    const { container } = render(
      <ModelName
        modelKey="gemini-4-neon"
        name="Gemini 4 Neon"
        iconKey="providers/google"
      />
    )
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/models/gemini.svg'
    )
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

  it('falls back to the family developer logo, developerLogoKey, and iconKey, and renders no icon when nothing resolves', () => {
    const { container, rerender } = render(
      <ModelName
        modelKey="gpt-6.2-sol"
        name="GPT 6.2 Sol"
        iconKey="providers/openai"
      />
    )
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/providers/openai.svg'
    )
    expect(
      screen.getByRole('link', { name: /^GPT 6\.2 Sol$/ })
    ).toBeInTheDocument()

    rerender(
      <ModelName
        modelKey="custom-model"
        name="Custom Model"
        developerLogoKey="organizations/openai"
      />
    )
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/organizations/openai.svg'
    )

    rerender(
      <ModelName
        modelKey={null}
        rawModelIdentifier="custom/experimental-v1"
        iconKey="providers/google"
      />
    )
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      '/providers/google.svg'
    )
    expect(screen.getByText('custom/experimental-v1')).toBeInTheDocument()

    rerender(
      <ModelName
        modelKey={null}
        rawModelIdentifier="custom/experimental-v1"
      />
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(screen.getByText('custom/experimental-v1')).toBeInTheDocument()
  })
})
