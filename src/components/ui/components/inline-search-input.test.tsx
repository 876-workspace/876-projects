import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { InlineSearchInput } from './inline-search-input.js'

describe('InlineSearchInput', () => {
  it('reports each keystroke through onChange without a submit button', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<InlineSearchInput value="" onChange={onChange} />)

    await user.type(screen.getByRole('textbox'), 'ada')

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith('a')
    expect(
      screen.queryByRole('button', { name: /search/i })
    ).not.toBeInTheDocument()
  })

  it('calls onEnter only when Enter is pressed', async () => {
    const user = userEvent.setup()
    const onEnter = vi.fn()

    render(
      <InlineSearchInput value="ada" onChange={vi.fn()} onEnter={onEnter} />
    )

    await user.type(screen.getByRole('textbox'), 'x')
    expect(onEnter).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')
    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  it('renders the given placeholder and current value', () => {
    render(
      <InlineSearchInput
        value="grace"
        onChange={vi.fn()}
        placeholder="Search users…"
      />
    )

    expect(screen.getByPlaceholderText('Search users…')).toHaveValue('grace')
  })
})
