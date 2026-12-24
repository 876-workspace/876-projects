import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { InlineSearchInput } from './inline-search-input.js'

describe('InlineSearchInput', () => {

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
})
