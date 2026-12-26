import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  currentTimer: vi.fn(),
  projects: vi.fn(),
  startTimer: vi.fn(),
  stopTimer: vi.fn(),
  discardTimer: vi.fn(),
  createEntry: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/client/time', () => ({ timeClient: mocks }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { GlobalTimer } from './global-timer.js'
import { IssueTimerTrigger } from './issue-timer-trigger.js'
import { pickRecord } from '@/test/pick-record'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.currentTimer.mockResolvedValue({ data: null, error: null })
  mocks.projects.mockResolvedValue({
    data: [
      { id: 'prj_1', name: 'Website' },
      { id: 'prj_2', name: 'Studio' },
    ],
    error: null,
  })
})

describe('global timer', () => {
  it('loads project options only after opening and starts in the chosen project', async () => {
    mocks.startTimer.mockResolvedValue({
      data: { started: { startedAt: 1_800_000_000 } },
      error: null,
    })
    render(<GlobalTimer />)
    expect(mocks.projects).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Time tracker' }))
    await screen.findByRole('combobox', { name: 'Project' })
    await pickRecord('Project', 'Studio')
    fireEvent.click(screen.getByRole('button', { name: 'Start timer' }))
    await screen.findByRole('button', { name: 'Timer running' })
    expect(mocks.startTimer).toHaveBeenCalledWith({ projectId: 'prj_2' })
  })

  it('starts from an Issue only after the user confirms its project and context', async () => {
    mocks.startTimer.mockResolvedValue({
      data: { started: { startedAt: Math.floor(Date.now() / 1000) } },
      error: null,
    })
    render(
      <>
        <GlobalTimer />
        <IssueTimerTrigger
          target={{
            issueId: 'iss_task',
            issueIdentifier: 'STU-12',
            projectId: 'prj_2',
          }}
        />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Track time' }))
    await screen.findByText('Issue: STU-12')
    expect(mocks.startTimer).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Start timer' }))
    await waitFor(() =>
      expect(mocks.startTimer).toHaveBeenCalledWith({
        projectId: 'prj_2',
        issueId: 'iss_task',
      })
    )
  })

  it('detects a running timer on load and stops it without loading the picker', async () => {
    mocks.currentTimer.mockResolvedValue({
      data: { startedAt: 1_800_000_000 },
      error: null,
    })
    mocks.stopTimer.mockResolvedValue({ data: { id: 'tte_1' }, error: null })
    render(<GlobalTimer />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Timer running' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    expect(mocks.projects).not.toHaveBeenCalled()
  })

  it('reminds the member when a timer has been running four hours', async () => {
    mocks.currentTimer.mockResolvedValue({
      data: { startedAt: Math.floor(Date.now() / 1000) - 4 * 60 * 60 - 1 },
      error: null,
    })
    render(<GlobalTimer />)
    expect(
      await screen.findByRole('button', { name: 'Timer running for 4+ hours' })
    ).toBeInTheDocument()
    expect(mocks.stopTimer).not.toHaveBeenCalled()
  })

  it('logs a manual duration without opening a new timer', async () => {
    mocks.createEntry.mockResolvedValue({ data: { id: 'tte_1' }, error: null })
    render(<GlobalTimer />)
    fireEvent.click(screen.getByRole('button', { name: 'Time tracker' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Log 15 min' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    const input = mocks.createEntry.mock.calls[0][0]
    expect(input.projectId).toBe('prj_1')
    expect(input.endedAt - input.startedAt).toBe(900)
    expect(mocks.startTimer).not.toHaveBeenCalled()
  })

  it('takes no room on a phone while idle and still opens from an Issue', async () => {
    const width = window.innerWidth
    window.innerWidth = 390
    render(
      <>
        <GlobalTimer />
        <IssueTimerTrigger
          target={{
            issueId: 'iss_task',
            issueIdentifier: 'STU-12',
            projectId: 'prj_2',
          }}
        />
      </>
    )
    await waitFor(() => expect(mocks.currentTimer).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Time tracker' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Track time' }))
    expect(await screen.findByText('Issue: STU-12')).toBeInTheDocument()
    window.innerWidth = width
  })

  it('does not offer writes when the current timer cannot be verified', async () => {
    mocks.currentTimer.mockResolvedValue({
      error: { message: 'Time unavailable' },
    })
    render(<GlobalTimer />)
    fireEvent.click(screen.getByRole('button', { name: 'Time tracker' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Time unavailable'
    )
    expect(screen.queryByRole('button', { name: 'Start timer' })).toBeNull()
    expect(mocks.projects).not.toHaveBeenCalled()
  })
})
