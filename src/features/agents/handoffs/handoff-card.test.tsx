import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkHandoff } from '@876/projects/contracts'
import { HandoffCard } from './handoff-card'
import { handoff, item, NOW } from './handoff-fixture'

const mocks = vi.hoisted(() => ({ revokeKey: vi.fn(), close: vi.fn() }))
vi.mock('@/lib/client', () => ({ workHandoffsClient: mocks }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.revokeKey.mockResolvedValue({ data: handoff(), error: null })
  mocks.close.mockResolvedValue({
    data: handoff({ status: 'closed' }),
    error: null,
  })
})
afterEach(cleanup)

const busy = handoff({
  lastContactAt: NOW - 360,
  items: [
    item(1, {
      status: 'finished',
      startedAt: 1,
      finishedAt: NOW - 7200,
      pullRequestUrl: 'https://github.com/example/repository/pull/7',
    }),
    item(2, {
      status: 'working',
      startedAt: 2,
      message: 'Running the tests',
      messageAt: NOW - 360,
    }),
    item(3),
    item(4, { status: 'released', issueKey: null }),
  ],
})

function show(value: WorkHandoff = busy, canManage = true) {
  const onChanged = vi.fn()
  render(
    <ul>
      <HandoffCard
        handoff={value}
        now={NOW}
        canManage={canManage}
        onChanged={onChanged}
      />
    </ul>
  )
  return { onChanged, card: screen.getByTestId('handoff-card') }
}

describe('HandoffCard', () => {
  it('shows the agent, phase, last message and time, and never claims it runs', () => {
    const { card } = show()
    expect(
      within(card).getByRole('img', { name: 'Claude Duet' })
    ).toBeInTheDocument()
    expect(card).toHaveTextContent('Claude Duet · Example plan')
    expect(card).toHaveTextContent('Phase 2 of 4 · Example phase 2')
    expect(card).toHaveTextContent('Running the tests')
    expect(screen.getByTestId('handoff-status')).toHaveTextContent(
      'Updated 6 min ago'
    )
    expect(card.querySelector('[class*="ping"]')).toBeNull()
    expect(card.textContent).not.toMatch(/\brunning\b(?! the tests)|online/)
  })

  it('names each phase state in words', () => {
    show()
    const phases = screen.getByRole('list', { name: 'Phases of Example plan' })
    expect(
      within(phases)
        .getAllByRole('listitem')
        .map((entry) => entry.textContent)
    ).toEqual([
      'Phase 1: Finished',
      'Phase 2: Working',
      'Phase 3: Waiting',
      'Phase 4: Released',
    ])
  })

  it('opens to every item with its Issue, message, time and pull request', async () => {
    show()
    const toggle = screen.getByRole('button', {
      name: 'Claude Duet · Example plan',
    })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link')).toBeNull()
    await userEvent.setup().click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'APP-2' })).toHaveAttribute(
      'href',
      '/issues/APP-2'
    )
    expect(
      screen.getByRole('link', { name: 'Pull request #7' })
    ).toHaveAttribute('href', 'https://github.com/example/repository/pull/7')
    expect(screen.getByText('2 h ago')).toBeInTheDocument()
    for (const word of ['Finished', 'Working', 'Waiting', 'Released'])
      expect(screen.getByText(word)).toBeInTheDocument()
    expect(screen.getByText(/Key ends in abcd/)).toBeInTheDocument()
  })

  it('puts a blocked message in the status and nowhere else', () => {
    const { card } = show(
      handoff({
        items: [
          item(1, { status: 'blocked', startedAt: 1, message: 'No database' }),
        ],
      })
    )
    expect(screen.getByTestId('handoff-status')).toHaveTextContent(
      'Blocked: No database'
    )
    expect(card.textContent!.split('No database')).toHaveLength(2)
  })

  it('uses the mark of the product a Codex cloud handoff comes from', () => {
    const { card } = show(
      handoff({ harness: 'codex-cloud', harnessName: 'Codex cloud' })
    )
    const mark = within(card).getByRole('img', { name: 'Codex cloud' })
    expect(mark.querySelector('img')).toHaveAttribute(
      'src',
      '/harnesses/codex-cli.svg'
    )
  })
})

describe('the actions of a handoff', () => {
  const open = async (name: string) => {
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: 'Actions for Example plan' })
    )
    await user.click(await screen.findByRole('menuitem', { name }))
    return screen.findByRole('alertdialog')
  }

  it.each([
    [
      'Stop reporting',
      'Claude Duet can no longer send updates. Its work is not stopped.',
      'revokeKey',
    ],
    [
      'Close handoff',
      'Unfinished phases can be given to someone else. This does not stop Claude Duet.',
      'close',
    ],
  ] as const)('%s asks first and then does it', async (name, text, method) => {
    const { onChanged } = show()
    const dialog = await open(name)
    expect(dialog).toHaveTextContent(text)
    expect(mocks[method]).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce())
    expect(mocks[method]).toHaveBeenCalledWith('who_1')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('does nothing when the person cancels', async () => {
    const { onChanged } = show()
    const dialog = await open('Close handoff')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mocks.close).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('keeps the dialog open and says what failed', async () => {
    mocks.close.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'You cannot do this.' },
    })
    const { onChanged } = show()
    const dialog = await open('Close handoff')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close handoff' })
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You cannot do this.'
    )
    expect(onChanged).not.toHaveBeenCalled()
  })

  it('says so when 876 cannot be reached', async () => {
    mocks.revokeKey.mockRejectedValue(new Error('offline'))
    show()
    const dialog = await open('Stop reporting')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Stop reporting' })
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Could not reach 876 Projects. Try again.'
    )
  })

  it('offers only what still applies', async () => {
    show(handoff({ key: null }))
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Actions for Example plan' }))
    expect(
      (await screen.findAllByRole('menuitem')).map((entry) => entry.textContent)
    ).toEqual(['Close handoff'])
  })

  it.each([
    ['without permission', busy, false],
    ['on a closed handoff', handoff({ status: 'closed' }), true],
  ])('has no menu %s', (_name, value, canManage) => {
    show(value, canManage)
    expect(screen.queryByRole('button', { name: /^Actions/ })).toBeNull()
  })
})
