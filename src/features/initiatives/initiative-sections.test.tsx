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

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))

import { makeInitiative, makeInitiativeProject, makeUpdate } from './fixtures'
import { InitiativeActivity, describeEvent } from './initiative-activity'
import { InitiativeForm } from './initiative-form'
import { InitiativeProjects } from './initiative-projects'
import { InitiativeTree } from './initiative-tree'
import { InitiativeUpdates, provenanceText } from './initiative-updates'
import { ProjectInitiativeChipList } from './project-initiative-chips'

beforeEach(() => {
  mocks.request.mockReset()
  mocks.refresh.mockReset()
  mocks.push.mockReset()
})
afterEach(cleanup)

const people = { user_1: 'Ada', user_2: 'Grace' }

describe('InitiativeUpdates', () => {
  const draft = makeUpdate({
    id: 'upd_draft',
    source: 'agent-draft',
    authorUserId: null,
    authorExecutionId: 'exec_9',
    publishedAt: null,
    publishedByUserId: null,
  })

  it('publishes a draft for people with projects.edit', async () => {
    mocks.request.mockResolvedValue({ data: makeUpdate(), error: null })
    render(
      <InitiativeUpdates
        initiativeId="ini_1"
        published={[]}
        drafts={[draft]}
        people={people}
        canEdit
      />
    )
    expect(
      screen.getByText(/Drafted by an agent \(execution exec_9\)/)
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request.mock.calls[0]![0]).toBe(
      '/api/initiatives/ini_1/updates/upd_draft/publish'
    )
    expect(mocks.request.mock.calls[0]![1].method).toBe('POST')
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('hides the composer, drafts and Publish without edit permission', () => {
    render(
      <InitiativeUpdates
        initiativeId="ini_1"
        published={[makeUpdate()]}
        drafts={[draft]}
        people={people}
        canEdit={false}
      />
    )
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Post update' })).toBeNull()
    expect(screen.queryByText('Drafts awaiting review')).toBeNull()
    expect(screen.getByText('Slipping on the migration')).toBeInTheDocument()
    expect(screen.getByText('Posted by Ada')).toBeInTheDocument()
  })

  it('posts an Update with a health choice, the only way health changes', async () => {
    mocks.request.mockResolvedValue({ data: makeUpdate(), error: null })
    render(
      <InitiativeUpdates
        initiativeId="ini_1"
        published={[]}
        drafts={[]}
        people={people}
        canEdit
      />
    )
    fireEvent.change(screen.getByLabelText('Health'), {
      target: { value: 'off-track' },
    })
    fireEvent.change(screen.getByLabelText('What changed?'), {
      target: { value: 'Blocked' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Post update' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(JSON.parse(mocks.request.mock.calls[0]![1].body)).toEqual({
      health: 'off-track',
      body: 'Blocked',
    })
  })

  it('describes provenance for manual, agent and automation Updates', () => {
    expect(
      provenanceText(
        makeUpdate({
          publishedByUserId: 'user_2',
          source: 'agent-draft',
          authorUserId: null,
        }),
        people
      )
    ).toBe('Drafted by an agent, published by Grace')
    expect(provenanceText(makeUpdate({ source: 'automation' }), people)).toBe(
      'Posted by automation'
    )
  })
})

describe('InitiativeTree', () => {
  const props = {
    current: { id: 'ini_1', name: 'Reliability', parentInitiativeId: null },
    ancestors: [{ id: 'ini_0', name: 'Platform' }],
    descendants: [
      {
        id: 'ini_2',
        name: 'Latency',
        status: 'active' as const,
        health: 'on-track' as const,
        parentInitiativeId: 'ini_1',
        depth: 1,
      },
    ],
    parentOptions: [
      { value: 'ini_0', label: 'Platform' },
      { value: 'ini_2', label: 'Latency' },
    ],
  }

  it('shows breadcrumbs and the sub-initiative tree', () => {
    render(<InitiativeTree {...props} canEdit />)
    const path = screen.getByRole('navigation', { name: 'Initiative path' })
    expect(path).toHaveTextContent('Initiatives/Platform/Reliability')
    expect(screen.getByRole('link', { name: 'Latency' })).toHaveAttribute(
      'href',
      '/initiatives/ini_2'
    )
  })

  it('shows the server rejection for a cycle', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/initiative-parent-cycle',
        message: 'An Initiative cannot sit under its own descendant.',
      },
    })
    render(<InitiativeTree {...props} canEdit />)
    fireEvent.change(screen.getByLabelText('New parent for Reliability'), {
      target: { value: 'ini_2' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Move Reliability' }))
    expect(
      await screen.findByText(
        'An Initiative cannot sit under its own descendant.'
      )
    ).toBeInTheDocument()
    expect(JSON.parse(mocks.request.mock.calls[0]![1].body)).toEqual({
      parentInitiativeId: 'ini_2',
    })
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('shows the server rejection for depth', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/initiative-depth-exceeded',
        message: 'Initiatives can be nested 5 levels deep.',
      },
    })
    render(<InitiativeTree {...props} canEdit />)
    fireEvent.change(screen.getByLabelText('New parent for Latency'), {
      target: { value: 'ini_0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Move Latency' }))
    expect(
      await screen.findByText('Initiatives can be nested 5 levels deep.')
    ).toBeInTheDocument()
  })

  it('offers no reparent controls without edit permission', () => {
    render(<InitiativeTree {...props} canEdit={false} />)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(
      screen.queryByRole('link', { name: 'Add sub-initiative' })
    ).toBeNull()
  })
})

describe('Activity and Project chips', () => {
  it('words activity events', () => {
    expect(
      describeEvent({
        id: 'e',
        object: 'projects.initiative-event',
        type: 'status_changed',
        actorType: 'user',
        actorId: 'user_1',
        from: 'planned',
        to: 'active',
        createdAt: 1,
      })
    ).toBe('changed the status from planned to active')
    render(<InitiativeActivity events={[]} people={people} />)
    expect(screen.getByText('No activity yet.')).toBeInTheDocument()
  })

  it('links each Initiative from the Project overview and renders nothing when empty', () => {
    const { container, rerender } = render(
      <ProjectInitiativeChipList
        initiatives={[{ id: 'ini_1', name: 'Reliability', health: 'at-risk' }]}
      />
    )
    expect(screen.getByRole('link', { name: /Reliability/ })).toHaveAttribute(
      'href',
      '/initiatives/ini_1'
    )
    expect(screen.getByText('At risk')).toBeInTheDocument()
    rerender(<ProjectInitiativeChipList initiatives={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('InitiativeProjects', () => {
  const link1 = makeInitiativeProject({
    id: 'link_1',
    projectId: 'proj_1',
    project: {
      id: 'proj_1',
      name: 'Core API',
      key: 'CORE',
      slug: 'core-api',
      status: 'active',
      health: 'on-track',
      priority: 'high',
      targetDate: 1_750_000_000,
      archivedAt: null,
    },
  })
  const link2 = makeInitiativeProject({
    id: 'link_2',
    projectId: 'proj_2',
    project: {
      id: 'proj_2',
      name: 'Web App',
      key: 'WEB',
      slug: 'web-app',
      status: 'planned',
      health: 'at-risk',
      priority: 'medium',
      targetDate: null,
      archivedAt: null,
    },
  })

  it('attaches a project from the select dropdown', async () => {
    mocks.request.mockResolvedValue({ data: link2, error: null })
    render(
      <InitiativeProjects
        initiativeId="ini_1"
        links={[link1]}
        attachable={[{ value: 'proj_2', label: 'Web App (WEB)' }]}
        canEdit
      />
    )
    fireEvent.change(screen.getByLabelText('Attach a Project'), {
      target: { value: 'proj_2' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/initiatives/ini_1/projects',
      {
        method: 'POST',
        body: JSON.stringify({ projectId: 'proj_2' }),
      }
    )
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('detaches a project', async () => {
    mocks.request.mockResolvedValue({ data: { success: true }, error: null })
    render(
      <InitiativeProjects
        initiativeId="ini_1"
        links={[link1]}
        attachable={[]}
        canEdit
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Detach Core API' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/initiatives/ini_1/projects/proj_1',
      { method: 'DELETE', body: undefined }
    )
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('reorders projects when clicking Down/Up', async () => {
    mocks.request.mockResolvedValue({ data: { success: true }, error: null })
    render(
      <InitiativeProjects
        initiativeId="ini_1"
        links={[link1, link2]}
        attachable={[]}
        canEdit
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Move Core API down' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/initiatives/ini_1/projects/order',
      {
        method: 'PUT',
        body: JSON.stringify({ projectIds: ['proj_2', 'proj_1'] }),
      }
    )
  })

  it('creates and attaches a new project', async () => {
    mocks.request.mockResolvedValue({ data: link2, error: null })
    render(
      <InitiativeProjects
        initiativeId="ini_1"
        links={[]}
        attachable={[]}
        canEdit
      />
    )
    fireEvent.change(screen.getByLabelText('New Project name'), {
      target: { value: 'Auth Service' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Project' }))
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith(
      '/api/initiatives/ini_1/projects/new',
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Auth Service' }),
      }
    )
  })

  it('hides edit controls when canEdit is false', () => {
    render(
      <InitiativeProjects
        initiativeId="ini_1"
        links={[link1]}
        attachable={[{ value: 'proj_2', label: 'Web' }]}
        canEdit={false}
      />
    )
    expect(screen.queryByRole('button', { name: 'Attach' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Create Project' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Detach Core API' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Move Core API/ })).toBeNull()
    expect(screen.getByText('Core API')).toBeInTheDocument()
  })
})

describe('InitiativeForm', () => {
  it('creates an Initiative when only name is provided', async () => {
    mocks.request.mockResolvedValue({
      data: makeInitiative({ id: 'ini_new', name: 'Platform 2.0' }),
      error: null,
    })
    render(<InitiativeForm owners={[]} teams={[]} />)
    const nameInput = screen.getByLabelText(/Name/)
    fireEvent.change(nameInput, { target: { value: 'Platform 2.0' } })
    const submitBtn = screen.getByRole('button', { name: 'Create Initiative' })
    expect(submitBtn).not.toBeDisabled()
    fireEvent.click(submitBtn)
    await waitFor(() => expect(mocks.request).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith('/api/initiatives', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Platform 2.0',
        summary: null,
        description: null,
        status: 'planned',
        priority: 'none',
        ownerUserId: null,
        leadTeamId: null,
        parentInitiativeId: null,
        startDate: null,
        targetDate: null,
        startDatePrecision: 'day',
        targetDatePrecision: 'day',
      }),
    })
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/initiatives/ini_new')
    )
  })

  it('disables submit when name is empty or whitespace', () => {
    render(<InitiativeForm owners={[]} teams={[]} />)
    const submitBtn = screen.getByRole('button', { name: 'Create Initiative' })
    expect(submitBtn).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/Name/), {
      target: { value: '   ' },
    })
    expect(submitBtn).toBeDisabled()
  })

  it('shows error when creation fails', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: { code: 'projects/name-exists', message: 'Name already exists' },
    })
    render(<InitiativeForm owners={[]} teams={[]} />)
    fireEvent.change(screen.getByLabelText(/Name/), {
      target: { value: 'Duplicate' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create Initiative' }))
    expect(await screen.findByText('Name already exists')).toBeInTheDocument()
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
