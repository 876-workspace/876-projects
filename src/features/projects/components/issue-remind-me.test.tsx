// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Reminder } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn(), remove: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/lib/client/reminders', () => ({ remindersClient: { create: mocks.create, delete: mocks.remove } }))
import { IssueRemindMe } from './issue-remind-me.js'

const reminder: Reminder = {
  object: 'projects.reminder', id: 'r1', tenantId: 't1', issueId: 'i1', goalId: null,
  eventId: null, remindAt: 1800000000, offsetMinutesBeforeDue: null,
  recurrence: null, channel: 'in-app', createdBy: 'u1', active: true,
  createdAt: 1, updatedAt: 1,
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-25T12:08:00Z'))
  mocks.create.mockResolvedValue({ data: reminder, error: null })
  mocks.remove.mockResolvedValue({ data: { object: 'projects.reminder', id: 'r1', deleted: true }, error: null })
})
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

describe('IssueRemindMe', () => {
  it.each([
    ['Later today', '2026-10-25T15:15:00Z'],
    ['Tomorrow 9:00', '2026-10-26T09:00:00Z'],
    ['Next week', '2026-10-26T09:00:00Z'],
  ] as const)('sends the %s quick time', async (label, expected) => {
    render(<IssueRemindMe issueId="i1" reminders={[]} />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ issueId: 'i1', remindAt: Date.parse(expected) / 1000 }))
  })

  it('removes the current issue reminder', async () => {
    render(<IssueRemindMe issueId="i1" reminders={[reminder]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove reminder' }))
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('r1'))
  })
})
