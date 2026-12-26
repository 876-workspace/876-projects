import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ModelName } from './model-name'

describe('ModelName', () => {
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
      expect(screen.getByText('Not in the AI catalog')).toBeInTheDocument()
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
      <ModelName modelKey={null} rawModelIdentifier="custom/experimental-v1" />
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(screen.getByText('custom/experimental-v1')).toBeInTheDocument()
  })
})
