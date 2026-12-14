import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  states: vi.fn(),
  teams: vi.fn(),
  template: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {}, error: null }),
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: async () => 'mem_1',
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.list, retrieve: mocks.retrieve },
    workflowStates: { list: mocks.states },
    issueTemplates: { retrieve: mocks.template },
    projectTeams: { list: mocks.teams },
  },
}))
vi.mock('./issue-core-form.js', () => ({
  IssueCoreForm: ({
    initialProjectId,
    initialTitle,
    initialTemplate,
    projects,
  }: {
    initialProjectId?: string
    initialTitle?: string
    initialTemplate?: { id: string }
    projects: Array<{ id: string }>
  }) => (
    <div
      data-testid="core-form"
      data-project={initialProjectId ?? ''}
      data-title={initialTitle ?? ''}
      data-template={initialTemplate?.id ?? ''}
    >
      {projects.map((p) => p.id).join(',')}
    </div>
  ),
}))
import { NewIssueData } from './new-issue-data.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.template.mockResolvedValue({
    data: { id: 'itpl_1', definition: { defaults: {} } },
    error: null,
  })
  mocks.list.mockResolvedValue({
    data: { data: [{ id: 'prj_first' }] },
    error: null,
  })
  mocks.states.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.retrieve.mockResolvedValue({
    data: { id: 'prj_selected' },
    error: null,
  })
  mocks.teams.mockResolvedValue({ data: { data: [] }, error: null })
})
describe('Issue creation project context', () => {
  it('loads Team-scoped states when the selected Project has a lead Team', async () => {
    mocks.teams.mockResolvedValue({
      data: {
        data: [{ id: 'pt_1', teamId: 'team_lead', role: 'lead' }],
      },
      error: null,
    })
    render(await NewIssueData({ projectId: 'prj_selected' }))
    expect(mocks.states).toHaveBeenCalledWith('org_1', { teamId: 'team_lead' })
  })

  it('preselects the authorized Project even when absent from the first Project page', async () => {
    render(await NewIssueData({ projectId: 'prj_selected' }))
    expect(mocks.retrieve).toHaveBeenCalledWith('org_1', 'prj_selected')
    expect(screen.getByTestId('core-form')).toHaveAttribute(
      'data-project',
      'prj_selected'
    )
    expect(screen.getByTestId('core-form')).toHaveTextContent(
      'prj_first,prj_selected'
    )
  })
  it('surfaces a denied selected Project instead of silently creating an unscoped Issue', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { message: 'No project access' },
    })
    render(await NewIssueData({ projectId: 'prj_denied' }))
    expect(screen.getByText('No project access')).toBeInTheDocument()
    expect(screen.queryByTestId('core-form')).not.toBeInTheDocument()
  })
  it('leaves global creation unscoped', async () => {
    render(await NewIssueData({}))
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(screen.getByTestId('core-form')).toHaveAttribute('data-project', '')
  })
})

describe('Shared issue creation', () => {
  it('resolves defaults within the signed-in workspace with the current member', async () => {
    render(
      await NewIssueData({
        creation: {
          workspace: 'org_1',
          title: 'Reviewed title',
          project: 'prj_selected',
          template: 'itpl_1',
        },
      })
    )
    const form = screen.getByTestId('core-form')
    expect(form).toHaveAttribute('data-project', 'prj_selected')
    expect(form).toHaveAttribute('data-template', 'itpl_1')
    expect(form).toHaveAttribute('data-title', 'Reviewed title')
    expect(mocks.template).toHaveBeenCalledWith('org_1', 'itpl_1', {
      actorMembershipId: 'mem_1',
    })
  })

  it('never resolves identifiers or displays the title from another workspace', async () => {
    render(
      await NewIssueData({
        creation: {
          workspace: 'org_other',
          project: 'project_other',
          template: 'template_other',
          title: 'Different workspace',
        },
      })
    )
    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.template).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Defaults that could not be verified'
    )
    expect(screen.getByTestId('core-form')).toHaveAttribute('data-title', '')
  })

  it('leaves denied or stale defaults blank without stopping creation', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: { message: 'Project denied' },
    })
    mocks.template.mockResolvedValue({
      data: null,
      error: { message: 'Template missing' },
    })
    render(
      await NewIssueData({
        creation: {
          workspace: 'org_1',
          project: 'project_denied',
          template: 'template_deleted',
          title: 'Still usable',
        },
      })
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Defaults that could not be verified'
    )
    expect(screen.getByTestId('core-form')).toHaveAttribute('data-project', '')
    expect(screen.getByTestId('core-form')).toHaveAttribute('data-template', '')
    expect(screen.getByTestId('core-form')).toHaveAttribute(
      'data-title',
      'Still usable'
    )
  })
})
