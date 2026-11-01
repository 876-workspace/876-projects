/** @vitest-environment jsdom */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { GitHubProjectConfig } from '@876/projects/external-work-items'
const mocks = vi.hoisted(() => ({
  configure: vi.fn(),
  connect: vi.fn(),
  associateRepository: vi.fn(),
  registerRepository: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/client', () => ({ client: { externalWorkItems: mocks } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
import { GitHubConfiguration } from './github-configuration.js'
const config: GitHubProjectConfig = {
  object: 'github-project-config',
  projectId: 'prj1',
  publicationPolicy: 'suggest',
  primaryRepositoryId: 'repo1',
  branchFormat: '{identifier}-{slug}',
  linkbacksEnabled: false,
  cancelClosesPullRequests: false,
  typeMappings: {},
  labelMappings: {},
  branchFormat: '{identifier}-{slug}',
  linkbacksEnabled: false,
  cancelClosesPullRequests: false,
}
const props = {
  config,
  repositories: [{ id: 'repo1', name: 'org/repo' }],
  availableRepositories: [
    { id: 'repo1', name: 'org/repo' },
    { id: 'repo2', name: 'org/second' },
  ],
  workItemTypes: [{ key: 'story', name: 'Story' }],
  canEdit: true,
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.configure.mockResolvedValue({ data: config, error: null })
  mocks.connect.mockResolvedValue({ data: {}, error: null })
  mocks.associateRepository.mockResolvedValue({ data: {}, error: null })
  mocks.registerRepository.mockResolvedValue({
    data: { id: 'repo3' },
    error: null,
  })
})
afterEach(cleanup)
describe('project GitHub configuration', () => {
  it('defaults to suggest and keeps automatic publication out of the initial UI', () => {
    render(<GitHubConfiguration {...props} />)
    expect(screen.getByLabelText('Publication policy')).toHaveValue('suggest')
    expect(
      screen.queryByRole('option', { name: 'Automatic' })
    ).not.toBeInTheDocument()
  })
  it('saves explicit type, label and primary repository mappings', async () => {
    render(<GitHubConfiguration {...props} />)
    fireEvent.change(screen.getByLabelText('Story'), {
      target: { value: 'Feature' },
    })
    fireEvent.change(screen.getByLabelText('Public label mappings'), {
      target: { value: 'projects = area:projects' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    await waitFor(() =>
      expect(mocks.configure).toHaveBeenCalledWith('prj1', {
        publicationPolicy: 'suggest',
        primaryRepositoryId: 'repo1',
        typeMappings: { story: 'Feature' },
        labelMappings: { projects: 'area:projects' },
        allowMergeFromProjects: false,
        requireVerificationForMerge: false,
      })
    )
  })
  it('disables configuration mutations for viewers', () => {
    render(<GitHubConfiguration {...props} canEdit={false} />)
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Associate repository' })
    ).toBeDisabled()
  })
  it('associates an existing additional repository independently of Delivery', async () => {
    render(<GitHubConfiguration {...props} />)
    fireEvent.change(screen.getByLabelText('Existing repository'), {
      target: { value: 'repo2' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Associate repository' })
    )
    await waitFor(() =>
      expect(mocks.associateRepository).toHaveBeenCalledWith('prj1', 'repo2')
    )
  })
  it('registers metadata for an existing repository without creating a GitHub repository', async () => {
    render(<GitHubConfiguration {...props} />)
    fireEvent.change(screen.getByLabelText('New repository name'), {
      target: { value: 'org/third' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Register repository' }))
    await waitFor(() =>
      expect(mocks.registerRepository).toHaveBeenCalledWith('org/third', 'main')
    )
    expect(mocks.connect).not.toHaveBeenCalled()
  })
  it('requires installation and stable repository IDs and surfaces connection errors', async () => {
    mocks.connect.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/github-installation-missing',
        message: 'Register installation for the workspace first.',
      },
    })
    render(<GitHubConfiguration {...props} />)
    fireEvent.change(screen.getByLabelText('GitHub installation ID'), {
      target: { value: '7' },
    })
    fireEvent.change(screen.getByLabelText('GitHub repository ID'), {
      target: { value: '88' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Connect repository' }))
    expect(
      await screen.findByText('Register installation for the workspace first.')
    ).toBeInTheDocument()
    expect(mocks.connect).toHaveBeenCalledWith('repo1', {
      installationId: '7',
      githubRepositoryId: '88',
    })
  })
})
