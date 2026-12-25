// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/lib/client/request', () => ({ request }))

const { RecordSelect } = await import('./record-select')

function Form({ onInput }: { onInput: () => void }) {
  const [value, setValue] = useState('')
  return (
    <form onInput={onInput}>
      <RecordSelect
        kind="goal"
        projectId="prj_1"
        aria-label="Goal"
        value={value}
        onValueChange={setValue}
        offers={(id) => id !== 'goal_linked'}
      />
    </form>
  )
}

afterEach(cleanup)

describe('RecordSelect', () => {
  it('searches the server, and only a pick marks the form edited', async () => {
    request.mockResolvedValue({
      data: {
        options: [
          { value: 'goal_60', label: 'Launch sixty' },
          { value: 'goal_linked', label: 'Launch linked' },
        ],
        nextCursor: null,
      },
      error: null,
    })
    const user = userEvent.setup()
    const onInput = vi.fn()
    render(<Form onInput={onInput} />)

    await user.click(screen.getByRole('combobox', { name: 'Goal' }))
    await user.type(await screen.findByPlaceholderText('Search'), 'laun')
    const option = await screen.findByRole('option', { name: /Launch sixty/ })

    await waitFor(() =>
      expect(request.mock.lastCall?.[0]).toContain('record=goal&q=laun')
    )
    expect(request.mock.lastCall?.[0]).toContain('projectId=prj_1')
    expect(screen.queryByRole('option', { name: /Launch linked/ })).toBeNull()
    expect(onInput).not.toHaveBeenCalled()

    await user.click(option)

    expect(onInput).toHaveBeenCalled()
    expect(screen.getByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Launch sixty'
    )
  })
})
