/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('@/lib/client/request', () => ({
  request: (...args: unknown[]) => request(...args),
}))

import { Markdown } from '@/components/ui/components/markdown'
import { DecisionChip } from './decision-chip'
import { DecisionContextProvider } from './decision-context'

const decision = {
  id: 'dec_1',
  displayId: 'D08',
  planKey: 'PLAN',
  title: 'Use queues',
  status: 'accepted',
  bodyMarkdown: 'Queue all writes.',
  supersededBy: null,
  href: '/projects/prj_1/decisions/dec_1',
}

function chip() {
  return render(
    <DecisionContextProvider value={{ projectId: 'prj_1' }}>
      <DecisionChip planKey="" number={8} label="D08" />
    </DecisionContextProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('DecisionChip', () => {
  it('fetches on first hover and shows the card', async () => {
    request.mockResolvedValue({ data: decision, error: null })
    chip()
    const button = screen.getByRole('button', { name: 'Decision D08' })
    expect(request).not.toHaveBeenCalled()
    fireEvent.mouseEnter(button.parentElement!)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeVisible()
    expect(await screen.findByText('Queue all writes.')).toBeVisible()
    expect(request).toHaveBeenCalledWith(
      '/api/decisions/resolve?planKey=&number=8&projectId=prj_1'
    )
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Open decision' })).toHaveAttribute(
      'href',
      '/projects/prj_1/decisions/dec_1'
    )
    fireEvent.mouseEnter(button.parentElement!)
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('shows the supersede notice', async () => {
    request.mockResolvedValue({
      data: {
        ...decision,
        status: 'superseded',
        supersededBy: { displayId: 'D09' },
      },
      error: null,
    })
    chip()
    fireEvent.focus(screen.getByRole('button', { name: 'Decision D08' }))
    expect(await screen.findByText('Superseded by D09.')).toBeVisible()
  })

  it('shows the unavailable text', async () => {
    request.mockResolvedValue({ data: null, error: { message: 'no' } })
    chip()
    fireEvent.click(screen.getByRole('button', { name: 'Decision D08' }))
    expect(await screen.findByText('Decision not available.')).toBeVisible()
  })

  it('closes on Escape and returns focus to the chip', async () => {
    request.mockResolvedValue({ data: decision, error: null })
    chip()
    const button = screen.getByRole('button', { name: 'Decision D08' })
    button.focus()
    await screen.findByRole('dialog')
    fireEvent.keyDown(button, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(button).toHaveFocus()
  })

  it('renders plain text without a project', () => {
    render(<DecisionChip planKey="" number={8} label="D08" />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('D08')).toBeVisible()
  })

  it('renders from Markdown', () => {
    render(
      <DecisionContextProvider value={{ projectId: 'prj_1' }}>
        <Markdown content="Per [[decision:PLAN/D08]] we queue." />
      </DecisionContextProvider>
    )
    expect(
      screen.getByRole('button', { name: 'Decision PLAN/D08' })
    ).toBeVisible()
  })
})
