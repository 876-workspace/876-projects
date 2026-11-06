// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ request: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }),
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))

import { makeInitiative } from './fixtures'
import { InitiativeHeader } from './initiative-header'

const owners = [{ value: 'user_1', label: 'Ada' }]
const teams = [{ value: 'team_1', label: 'Platform' }]

function renderHeader(canEdit = true) {
  return render(
    <InitiativeHeader
      initiative={makeInitiative()}
      owners={owners}
      teams={teams}
      labels={[{ id: 'l1', name: 'Q2' }]}
      selectedLabelIds={[]}
      canEdit={canEdit}
    />
  )
}

beforeEach(() => {
  mocks.request.mockReset()
  mocks.refresh.mockReset()
})
afterEach(cleanup)

describe('InitiativeHeader', () => {
  it('sends expectedRevision with every inline edit', async () => {
    mocks.request.mockResolvedValue({
      data: makeInitiative({ status: 'completed', revision: 4 }),
      error: null,
    })
    renderHeader()
    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'completed' },
    })
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    const [url, init] = mocks.request.mock.calls[0]!
    expect(url).toBe('/api/initiatives/ini_1')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body)).toEqual({
      status: 'completed',
      expectedRevision: 3,
    })
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('keeps the draft and shows the conflict on a 409', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/initiative-revision-conflict',
        message: 'Expected revision 3 but the current revision is 5.',
      },
    })
    renderHeader()
    const description = screen.getByLabelText('Description')
    fireEvent.change(description, { target: { value: 'My long draft' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this Initiative'
    )
    expect(screen.getByLabelText('Description')).toHaveValue('My long draft')
    expect(
      screen.getByRole('button', { name: 'Apply my changes' })
    ).toBeInTheDocument()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('keeps a changed select value on a 409', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/initiative-revision-conflict',
        message: 'stale',
      },
    })
    renderHeader()
    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'urgent' },
    })
    await screen.findByRole('alert')
    expect(screen.getByLabelText('Priority')).toHaveValue('urgent')
  })

  it('never renders a health control', () => {
    renderHeader()
    expect(screen.queryByLabelText('Health')).toBeNull()
    expect(
      screen.getByText('Changes when you publish an Update.')
    ).toBeInTheDocument()
  })

  it('renders read-only without edit permission', () => {
    renderHeader(false)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Reliability' })
    ).toBeInTheDocument()
    expect(screen.getByText('Q2 2026')).toBeInTheDocument()
  })
})
