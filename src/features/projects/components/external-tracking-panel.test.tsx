/** @vitest-environment jsdom */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formalIssueDocumentSchema } from '@876/projects/formal-issue'
import {
  externalWorkItemLinkSchema,
  type GitHubProjectConfig,
} from '@876/projects/external-work-items'
const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  publish: vi.fn(),
  link: vi.fn(),
  get: vi.fn(),
  refresh: vi.fn(),
  update: vi.fn(),
  unlink: vi.fn(),
  routerRefresh: vi.fn(),
}))
vi.mock('@/lib/client', () => ({ client: { externalWorkItems: mocks } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.routerRefresh }),
}))
import { ExternalTrackingPanel } from './external-tracking-panel.js'
const document = formalIssueDocumentSchema.parse({
  type: 'feature',
  title: 'Add exports',
  summary: 'Export invoices.',
})
const config: GitHubProjectConfig = {
  object: 'github-project-config',
  projectId: 'prj_1',
  publicationPolicy: 'suggest',
  primaryRepositoryId: 'repo1',
  branchFormat: '{identifier}-{slug}',
  linkbacksEnabled: false,
  cancelClosesPullRequests: false,
  typeMappings: { feature: 'Feature' },
  labelMappings: {},
  branchFormat: '{identifier}-{slug}',
  linkbacksEnabled: false,
  cancelClosesPullRequests: false,
}
const link = externalWorkItemLinkSchema.parse({
  object: 'external-work-item-link',
  id: 'extwi_1',
  tenantId: 'tenant1',
  workItemId: 'iss1',
  provider: 'github',
  kind: 'issue',
  repositoryId: 'repo1',
  repository: 'org/repo',
  externalId: '900',
  externalNumber: 42,
  externalNodeId: 'node1',
  url: 'https://github.com/org/repo/issues/42',
  titleSnapshot: document.title,
  externalType: 'Feature',
  externalState: 'closed',
  publicationToken: null,
  renderedBodyHash: 'a'.repeat(64),
  formalDocument: document,
  origin: 'published-by-projects',
  availability: 'available',
  externalUpdatedAt: 1,
  lastSyncedAt: 1,
  createdAt: 1,
  updatedAt: 1,
})
const preview = {
  repository: { id: 'repo1', name: 'org/repo' },
  githubType: 'Feature',
  document,
  body: '## Summary\n\nExport invoices.',
  labels: [],
  fields: [],
  warnings: [],
  potentialDuplicates: [],
}
function panel(
  overrides: Partial<React.ComponentProps<typeof ExternalTrackingPanel>> = {}
) {
  return render(
    <ExternalTrackingPanel
      issueRef="PROJ-1"
      title="Add exports"
      projectId="prj_1"
      links={[]}
      config={config}
      repositories={[{ id: 'repo1', name: 'org/repo' }]}
      canEdit
      internalTypeKey="feature"
      {...overrides}
    />
  )
}
async function openPreview() {
  fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Publish to GitHub' }))
  fireEvent.change(screen.getByLabelText('Summary'), {
    target: { value: 'Export invoices.' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Review publication preview' })
  )
  await waitFor(() => expect(mocks.preview).toHaveBeenCalled())
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.preview.mockResolvedValue({ data: preview, error: null })
  mocks.publish.mockResolvedValue({ data: { link, warnings: [] }, error: null })
  mocks.link.mockResolvedValue({ data: link, error: null })
  mocks.refresh.mockResolvedValue({ data: link, error: null })
  mocks.unlink.mockResolvedValue({ data: { deleted: true }, error: null })
  mocks.get.mockResolvedValue({
    data: {
      externalIssue: { title: document.title, body: 'Human changed context' },
      remoteBodyHash: 'b'.repeat(64),
      syncStatus: 'remote-edited',
    },
    error: null,
  })
  mocks.update.mockResolvedValue({ data: { link, warnings: [] }, error: null })
})
afterEach(cleanup)
describe('External tracking human review', () => {
  it('shows optional unlinked tracking outside Delivery', () => {
    panel()
    expect(screen.getByText('Not linked')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Connect/ })).toBeEnabled()
  })

  it('uses the configured mapping and requires explicit selection when unmapped', () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publish to GitHub' }))
    expect(screen.getByLabelText('GitHub issue type')).toHaveValue('Feature')

    cleanup()
    panel({
      internalTypeKey: 'custom',
      config: { ...config, typeMappings: {} },
    })
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publish to GitHub' }))
    expect(screen.getByLabelText('GitHub issue type')).toHaveValue('')
    expect(
      screen.getByRole('button', { name: 'Review publication preview' })
    ).toBeDisabled()
  })
  it('shows repository, number and external state independently', () => {
    panel({ links: [link] })
    expect(screen.getByRole('link', { name: 'org/repo #42' })).toHaveAttribute(
      'href',
      link.url
    )
    expect(screen.getByText('closed')).toBeInTheDocument()
  })
  it('hides mutation controls from readers', () => {
    panel({ canEdit: false, links: [link] })
    expect(
      screen.queryByRole('button', { name: /Manage GitHub issue/ })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Publish to GitHub' })
    ).not.toBeInTheDocument()
  })
  it('explains disabled policy and absent repositories', () => {
    const first = panel({
      config: { ...config, publicationPolicy: 'disabled' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    expect(
      screen.getByRole('menuitem', { name: 'Publish to GitHub' })
    ).toHaveAttribute('aria-disabled', 'true')
    first.unmount()
    panel({ repositories: [] })
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    expect(
      screen.getByRole('menuitem', { name: 'Publish to GitHub' })
    ).toHaveAttribute('aria-disabled', 'true')
  })
  it('requires review before publication and sends structured content', async () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publish to GitHub' }))
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Summary'), {
      target: { value: 'Export invoices.' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Review publication preview' })
    )
    await screen.findByText('## Summary Export invoices.', { exact: false })
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() =>
      expect(mocks.publish).toHaveBeenCalledWith(
        'PROJ-1',
        expect.objectContaining({ document, allowPossibleDuplicates: false })
      )
    )
    expect(mocks.routerRefresh).toHaveBeenCalled()
  })
  it('requires conscious duplicate acknowledgement even for closed candidates', async () => {
    mocks.preview.mockResolvedValue({
      data: {
        ...preview,
        potentialDuplicates: [
          {
            externalId: '900',
            number: 42,
            title: 'Add exports',
            state: 'closed',
            url: link.url,
          },
        ],
      },
      error: null,
    })
    panel()
    await openPreview()
    await screen.findByText('Possible duplicates (open and closed)')
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText(/I reviewed these candidates/))
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled()
  })
  it('invalidates preview after a title edit', async () => {
    panel()
    await openPreview()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled()
    )
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Support export formats' },
    })
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
  })
  it('links an existing issue by repository and numeric identity', async () => {
    panel()
    fireEvent.click(screen.getByRole('button', { name: /Connect/ }))
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Link existing issue' })
    )
    fireEvent.change(screen.getByLabelText('GitHub issue number'), {
      target: { value: '42' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Link issue' }))
    await waitFor(() =>
      expect(mocks.link).toHaveBeenCalledWith('PROJ-1', {
        repositoryId: 'repo1',
        githubIssueNumber: 42,
      })
    )
  })
  it('surfaces provider errors while retaining review state', async () => {
    mocks.preview.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/github-permission-required',
        message: 'Issues permission required.',
      },
    })
    panel()
    await openPreview()
    expect(
      await screen.findAllByText('Issues permission required.')
    ).not.toHaveLength(0)
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('refreshes metadata and unlinks without a remote state action', async () => {
    panel({ links: [link] })
    fireEvent.click(
      screen.getByRole('button', { name: 'Manage GitHub issue 42' })
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Refresh' }))
    await waitFor(() =>
      expect(mocks.refresh).toHaveBeenCalledWith('PROJ-1', 'extwi_1')
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Manage GitHub issue 42' })
    )
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Unlink' })).toBeEnabled()
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unlink' }))
    await waitFor(() =>
      expect(mocks.unlink).toHaveBeenCalledWith('PROJ-1', 'extwi_1')
    )
    expect(
      await screen.findByText('GitHub issue unlinked.')
    ).toBeInTheDocument()
  })
  it('requires explicit overwrite review for remote edits', async () => {
    panel({ links: [link] })
    fireEvent.click(
      screen.getByRole('button', { name: 'Manage GitHub issue 42' })
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Update from Projects' })
    )
    await screen.findByText('Human changed context')
    expect(
      screen.getByRole('button', { name: 'Update GitHub issue' })
    ).toBeDisabled()
    fireEvent.click(screen.getByLabelText(/GitHub has independent content/))
    fireEvent.click(screen.getByRole('button', { name: 'Update GitHub issue' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        'PROJ-1',
        'extwi_1',
        expect.objectContaining({
          expectedRemoteBodyHash: 'b'.repeat(64),
          overwriteRemoteChanges: true,
        })
      )
    )
  })
})
