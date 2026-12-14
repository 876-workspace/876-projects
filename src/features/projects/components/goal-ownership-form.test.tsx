// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, fireEvent, screen, waitFor } from '@testing-library/react'
import { GoalOwnershipForm } from './goal-ownership-form.js'

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

const props = {
  goalId: 'ms_1', teamId: null, ownerId: 'person_1',
  teams: [{ id: 'team_a', name: 'Design' }],
  people: [{ id: 'person_1', name: 'Clara' }, { id: 'person_2', name: 'Rae' }],
}

describe('Goal ownership', () => {
  it('assigns a Team without unassigning the existing person', async () => {
    const request = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', request)
    render(<GoalOwnershipForm {...props} />)
    expect(screen.getByLabelText('Individual owner')).toHaveValue('person_1')
    fireEvent.change(screen.getByLabelText('Team owner'), { target: { value: 'team_a' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save ownership' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(request).toHaveBeenCalledWith('/api/goals/ms_1', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ teamId: 'team_a' }),
    }))
  })

  it('commits the Team and individual in one request when both change', async () => {
    const request = vi.fn(async () => Response.json({}))
    vi.stubGlobal('fetch', request)
    render(<GoalOwnershipForm {...props} />)
    fireEvent.change(screen.getByLabelText('Team owner'), { target: { value: 'team_a' } })
    fireEvent.change(screen.getByLabelText('Individual owner'), { target: { value: 'person_2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save ownership' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(request).toHaveBeenCalledWith('/api/goals/ms_1', expect.objectContaining({
      body: JSON.stringify({ teamId: 'team_a', ownerUserId: 'person_2' }),
    }))
  })
})
