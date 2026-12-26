import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import EditInitiativePage from '@/app/(app)/initiatives/[initiativeId]/edit/page'
import { makeInitiative, makeInitiativeProject } from './fixtures'
import { InitiativeEditData } from './initiative-edit-data'

const mocks = vi.hoisted(() => ({
  permission: vi.fn(),
  context: vi.fn(),
  retrieve: vi.fn(),
  members: vi.fn(),
  membership: vi.fn(),
  teams: vi.fn(),
  labels: vi.fn(),
  selected: vi.fn(),
  linked: vi.fn(),
  listProjects: vi.fn(),
  request: vi.fn(),
  refresh: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('not found')
  }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  notFound: mocks.notFound,
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.permission,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.members,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.membership,
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    initiatives: {
      retrieve: mocks.retrieve,
      labels: { list: mocks.selected },
      projects: { list: mocks.linked },
    },
    teams: { list: mocks.teams },
    labels: { list: mocks.labels },
    projects: { list: mocks.listProjects },
  },
}))

const result = <T,>(data: T) => ({ data, error: null })
const grouped = [
  { id: 'group', name: 'Risk', isGroup: true },
  { id: 'low', name: 'Low risk', parentId: 'group' },
  { id: 'high', name: 'High risk', parentId: 'group' },
]

beforeEach(() => {
  mocks.permission.mockResolvedValue({})
  mocks.context.mockResolvedValue({ orgId: 'org_1', userId: 'user_1' })
  mocks.retrieve.mockResolvedValue(result(makeInitiative()))
  mocks.members.mockResolvedValue({
    memberOptions: [{ userId: 'user_1', label: 'Ada' }],
    error: null,
  })
  mocks.membership.mockResolvedValue('mem_1')
  mocks.teams.mockResolvedValue(result({ data: [] }))
  mocks.labels.mockResolvedValue(result({ data: grouped }))
  mocks.selected.mockResolvedValue(result({ data: [grouped[1]] }))
  mocks.linked.mockResolvedValue(result({ data: [makeInitiativeProject()] }))
  mocks.listProjects.mockResolvedValue(
    result({
      data: [
        { id: 'proj_1', name: 'Core API', key: 'CORE' },
        { id: 'proj_2', name: 'Web', key: 'WEB' },
      ],
      has_more: true,
    })
  )
  mocks.request.mockResolvedValue(result(makeInitiative({ revision: 4 })))
})

const edit = () =>
  InitiativeEditData({
    orgId: 'org_1',
    userId: 'user_1',
    initiativeId: 'ini_1',
    projectQuery: 'core',
  })

describe('dedicated initiative edit route', () => {
  it('checks edit permission before reading organization context', async () => {
    mocks.permission.mockRejectedValueOnce(new Error('no access'))
    await expect(
      EditInitiativePage({
        params: Promise.resolve({ initiativeId: 'ini_1' }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow('no access')
    expect(mocks.permission).toHaveBeenCalledExactlyOnceWith({
      module: 'projects',
      permission: 'projects.edit',
    })
    expect(mocks.context).not.toHaveBeenCalled()
  })

  it('shows the requested fields, current projects, and scoped searchable attach options', async () => {
    const user = userEvent.setup()
    render(await edit())
    expect(screen.getByLabelText('Name')).toHaveValue('Reliability')
    expect(screen.getByLabelText('Owner')).toHaveValue('user_1')
    expect(screen.getByLabelText('Status')).toHaveValue('active')
    expect(screen.getByLabelText('Priority')).toHaveValue('high')
    expect(screen.getByLabelText('Target date')).toHaveValue('2026-06-30')
    expect(
      await screen.findByRole('link', { name: /^Core API/ })
    ).toHaveAttribute('href', '/projects/proj_1')
    await user.click(screen.getByRole('button', { name: 'Attach a Project' }))
    await user.click(
      await screen.findByRole('combobox', { name: 'Attach a Project' })
    )
    expect(
      await screen.findByRole('option', { name: 'Web (WEB)' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('option', { name: 'Core API (CORE)' })
    ).not.toBeInTheDocument()
    expect(screen.getByLabelText('Find a Project to attach')).toHaveValue(
      'core'
    )
    expect(screen.getByText(/More Projects match/)).toBeInTheDocument()
    expect(mocks.listProjects).toHaveBeenCalledExactlyOnceWith('org_1', {
      limit: 100,
      q: 'core',
    })
  })

  it('keeps label group choices exclusive and uses the existing write endpoint', async () => {
    render(await edit())
    expect(screen.getByRole('checkbox', { name: 'Low risk' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'High risk' }))
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledExactlyOnceWith(
        '/api/initiatives/ini_1/labels',
        { method: 'PUT', body: '{"labelIds":["high"]}' }
      )
    )
    expect(screen.getByRole('checkbox', { name: 'Low risk' })).not.toBeChecked()
  })

  it('does not allow labels to be overwritten if their current assignments fail to load', async () => {
    mocks.selected.mockResolvedValueOnce({
      data: null,
      error: { message: 'Not available' },
    })
    render(await edit())
    expect(screen.getByText(/Labels could not be loaded/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('returns not found for a missing Initiative and does not load other scoped records', async () => {
    mocks.retrieve.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/initiative-not-found' },
    })
    await expect(edit()).rejects.toThrow('not found')
    expect(mocks.listProjects).not.toHaveBeenCalled()
  })
})
