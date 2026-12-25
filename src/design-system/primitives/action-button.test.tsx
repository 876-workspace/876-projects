// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { ActionButton } from './action-button'

/** Two actions that share one busy flag, as a row of list actions does. */
function Actions() {
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setBusy(false)}>
        Finish
      </button>
      <ActionButton busy={busy} onClick={() => setBusy(true)}>
        Accept
      </ActionButton>
      <ActionButton busy={busy} onClick={() => setBusy(true)}>
        Reject
      </ActionButton>
      <ActionButton busy={busy} onClick={() => {}}>
        Edit
      </ActionButton>
    </>
  )
}

afterEach(cleanup)

describe('ActionButton', () => {
  it('rings only the button that started the work', async () => {
    const user = userEvent.setup()
    render(<Actions />)
    const [accept, reject, edit] = ['Accept', 'Reject', 'Edit'].map((name) =>
      screen.getByRole('button', { name })
    )

    // A click that starts nothing must not collect the next one's ring.
    await user.click(edit!)
    await act(() => new Promise((done) => setTimeout(done, 5)))
    await user.click(accept!)

    expect(accept).toHaveAttribute('aria-busy', 'true')
    expect(reject).toBeDisabled()
    expect(reject).not.toHaveAttribute('aria-busy')
    expect(edit).not.toHaveAttribute('aria-busy')

    await user.click(screen.getByRole('button', { name: 'Finish' }))
    await user.click(reject!)
    expect(reject).toHaveAttribute('aria-busy', 'true')
    expect(accept).not.toHaveAttribute('aria-busy')
  })
})
