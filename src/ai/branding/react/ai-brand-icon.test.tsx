import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AiBrandIcon, ModelMark } from './ai-brand-icon.js'

describe('AiBrandIcon', () => {
  it('renders the bundled asset for a manifest icon key', () => {
    const { container } = render(
      <AiBrandIcon iconKey="providers/anthropic" name="Anthropic" />
    )
    const img = container.querySelector('img')
    expect(img?.getAttribute('src')).toBe('/providers/anthropic.svg')
    expect(img?.getAttribute('aria-hidden')).toBe('true')
    expect(img?.className).not.toContain('dark:invert')
  })

  it('inverts monochrome marks on dark theme', () => {
    const { container } = render(
      <AiBrandIcon iconKey="providers/openai" name="OpenAI" />
    )
    expect(container.querySelector('img')?.className).toContain('dark:invert')
  })

  it('renders initials when the icon key is unknown', () => {
    render(
      <AiBrandIcon iconKey="harnesses/mini-swe-agent" name="mini-swe-agent" />
    )
    expect(screen.getByText('M')).toHaveAttribute('aria-hidden', 'true')
  })

  it('renders initials when no icon key is given', () => {
    render(<AiBrandIcon iconKey={null} name="Future X" />)
    expect(screen.getByText('FX')).toBeInTheDocument()
  })

  it('sizes the mark without conflicting size classes', () => {
    const { container, rerender } = render(
      <AiBrandIcon iconKey="providers/anthropic" name="Anthropic" size={20} />
    )
    const img = container.querySelector('img')
    expect(img?.getAttribute('width')).toBe('20')
    const sizes = img?.className
      .split(/\s+/)
      .filter((part) => part.startsWith('size-'))
    expect(sizes).toEqual(['size-5'])
    rerender(<AiBrandIcon iconKey="providers/anthropic" name="Anthropic" />)
    expect(
      container
        .querySelector('img')
        ?.className.split(/\s+/)
        .filter((part) => part.startsWith('size-'))
    ).toEqual(['size-4'])
  })
})

describe('ModelMark', () => {
  it('renders model-specific logos for Gemini and Claude, developer logo for GPT, and nothing for unknown models', () => {
    const { container, rerender } = render(<ModelMark model="gemini-4-neon" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/models/gemini.svg'
    )

    rerender(<ModelMark model="claude-sonnet-5-5" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/models/claude.svg'
    )

    rerender(<ModelMark model="gpt-6.2-sol" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/providers/openai.svg'
    )

    rerender(<ModelMark model="unknown-custom-model" />)
    expect(container.innerHTML).toBe('')
  })
})
