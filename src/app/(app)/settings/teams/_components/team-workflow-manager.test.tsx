// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { WorkflowState } from '@876/projects/contracts'

import { TeamWorkflowManager } from './team-workflow-manager.js'

function state(
  id: string,
  name: string,
  category: string,
  position: number,
  isDefault = false
): WorkflowState {
  return {
    object: 'projects.workflow-state',
    id,
    tenantId: 't',
    key: id,
    name,
    category,
    color: '#112233',
    description: null,
    isDefault,
    position,
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
  } as WorkflowState
}
const todo = state('todo', 'Todo', 'unstarted', 1, true)
const doing = state('doing', 'Doing', 'started', 2, true)
const done = state('done', 'Done', 'completed', 3, true)

function reply(data: unknown, status = 200) {
  return Promise.resolve(Response.json({ data, error: null }, { status }))
}
function fail(code: string, message: string, status: number) {
  return Promise.resolve(
    Response.json({ data: null, error: { code, message } }, { status })
  )
}
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)
afterEach(() => {
  cleanup()
  fetchMock.mockReset()
})

describe('TeamWorkflowManager', () => {
  it('customizes a Team that uses the defaults', async () => {
    fetchMock.mockReturnValueOnce(reply([todo, doing]))
    render(<TeamWorkflowManager teamId="team_1" initialStates={[]} canManage />)
    expect(
      screen.getByText(/uses the workspace default workflow/i)
    ).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: 'Customize workflow for this Team' })
    )
    expect(await screen.findByText('Doing')).toBeTruthy()
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      '/api/teams/team_1/workflow-states/customize'
    )
    expect(screen.getByRole('region', { name: 'Started states' })).toBeTruthy()
  })

  it('hides edit controls from non-managers', () => {
    render(
      <TeamWorkflowManager
        teamId="team_1"
        initialStates={[todo]}
        canManage={false}
      />
    )
    expect(screen.queryByRole('button', { name: /archive/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add state' })).toBeNull()
  })

  it('adds a state with name, category and color', async () => {
    fetchMock.mockReturnValueOnce(
      reply(state('qa', 'In QA', 'started', 4), 201)
    )
    render(
      <TeamWorkflowManager
        teamId="team_1"
        initialStates={[todo, doing]}
        canManage
      />
    )
    await userEvent.type(screen.getByLabelText('State name'), 'In QA')
    await userEvent.click(screen.getByRole('button', { name: 'Add state' }))
    expect(await screen.findByText('In QA')).toBeTruthy()
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body).toMatchObject({
      key: 'in-qa',
      name: 'In QA',
      category: 'started',
    })
  })

  it('asks for a replacement when the state holds Issues, then reports moved Issues', async () => {
    fetchMock
      .mockReturnValueOnce(
        fail(
          'projects/workflow-state-replacement-required',
          'Replacement required.',
          409
        )
      )
      .mockReturnValueOnce(
        reply({
          object: 'projects.workflow-state',
          id: 'doing',
          archived: true,
          movedIssueCount: 3,
        })
      )
    render(
      <TeamWorkflowManager
        teamId="team_1"
        initialStates={[todo, doing, done]}
        canManage
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Archive Doing' }))
    expect(await screen.findByText(/holds Issues/)).toBeTruthy()
    const confirm = screen.getByRole('button', {
      name: 'Archive and move Issues',
    }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    await userEvent.selectOptions(
      screen.getByLabelText('Replacement state for Doing'),
      'todo'
    )
    await userEvent.click(confirm)
    expect(await screen.findByText(/3 Issues were moved/)).toBeTruthy()
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      replacementStateId: 'todo',
    })
    await waitFor(() => expect(screen.queryByText('Doing')).toBeNull())
  })

  it('shows a clean error for a 404 from the server', async () => {
    fetchMock.mockReturnValueOnce(
      fail('projects/team-not-found', 'Team not found.', 404)
    )
    render(
      <TeamWorkflowManager
        teamId="team_1"
        initialStates={[todo, doing]}
        canManage
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Edit Todo' }))
    await userEvent.clear(screen.getByLabelText('Name for Todo'))
    await userEvent.type(screen.getByLabelText('Name for Todo'), 'Ready')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/cannot manage this Team/)).toBeTruthy()
  })
})
