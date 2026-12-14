import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, inject, it, vi } from 'vitest'
import { createProjectsOperatorClient } from '@876/projects/operator'
import type { Project, WorkflowState } from '@876/projects/contracts'

import type { IssueBrowserContext } from '../../../../apps/api/src/modules/issues/__tests__/issue-browser-context.js'
declare module 'vitest' {
  export interface ProvidedContext {
    issuesBrowser: IssueBrowserContext
  }
}
const navigation = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => navigation }))
vi.mock('@/lib/client', async () => {
  const { createProjectsOperatorClient } =
    await import('@876/projects/operator')
  const { inject } = await import('vitest')
  const config = inject('issuesBrowser')
  const sdk = createProjectsOperatorClient({
    baseUrl: config.apiUrl,
    credential: {
      headersFor: async () => ({
        data: { 'x-issue-test': 'browser' },
        error: null,
      }),
    },
  })
  return {
    goalsClient: {
      listOpenForProject: async (projectId: string, signal?: AbortSignal) => {
        const result = await sdk.goals.list(config.organizationId, projectId, { status: 'open', signal })
        return result.error ? result : { data: result.data.data, error: null }
      },
    },
    issuesClient: {
      create: (body: Parameters<typeof sdk.issues.create>[1]) =>
        sdk.issues.create(config.organizationId, body),
      update: (ref: string, body: Parameters<typeof sdk.issues.update>[2]) =>
        sdk.issues.update(config.organizationId, ref, body),
    },
  }
})
import { IssueCoreForm } from './issue-core-form.js'
import { IssueArchiveAction } from './issue-archive-action.js'
import { IssueStatusSelect } from './issue-status-select.js'
import { IssuesTable } from './issues-table.js'
import { IssueActivityTimeline } from '@/app/(app)/issues/[issueRef]/_components/issue-activity'

const config = inject('issuesBrowser')
const sdk = createProjectsOperatorClient({
  baseUrl: config.apiUrl,
  credential: {
    headersFor: async () => ({
      data: { 'x-issue-test': 'browser' },
      error: null,
    }),
  },
})
const props = {
  projects: [{ id: config.projectId, name: 'Shop' }] as Project[],
  workflowStates: config.states as WorkflowState[],
  members: [],
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function createThroughUI(title: string, projectId?: string) {
  const view = render(<IssueCoreForm {...props} initialProjectId={projectId} />)
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } })
  fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
  await waitFor(() => expect(navigation.push).toHaveBeenCalled())
  const path = navigation.push.mock.calls.at(-1)![0] as string
  const result = await sdk.issues.retrieve(
    config.organizationId,
    path.split('/').at(-1)!
  )
  expect(result.error).toBeNull()
  view.unmount()
  return result.data!
}

describe('Issue UI backed by PostgreSQL', () => {
  it('creates globally, navigates by identifier, and reads the durable record in the shared list', async () => {
    const issue = await createThroughUI('Browser global issue')
    expect(issue.projectId).toBeNull()
    expect(issue.identifier).toMatch(/^ISS-\d+$/)
    const listed = await sdk.issues.list(config.organizationId, {
      q: issue.title,
    })
    expect(listed.data?.data.some((i) => i.id === issue.id)).toBe(true)
    render(
      <IssuesTable
        issues={listed.data!.data}
        issuesHref="/issues"
        showProject
      />
    )
    expect(screen.getAllByText(issue.identifier).length).toBeGreaterThan(0)
    expect(screen.getAllByText('No project').length).toBeGreaterThan(0)
  })

  it('preselects a Project and shows the same Issue in project and global queries', async () => {
    render(<IssueCoreForm {...props} initialProjectId={config.projectId} />)
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe(
      config.projectId
    )
    cleanup()
    const issue = await createThroughUI(
      'Browser project issue',
      config.projectId
    )
    const [global, scoped] = await Promise.all([
      sdk.issues.list(config.organizationId, { q: issue.title }),
      sdk.issues.list(config.organizationId, { project: config.projectId }),
    ])
    expect(issue.identifier).toMatch(/^SHOP-\d+$/)
    expect(global.data?.data.some((i) => i.id === issue.id)).toBe(true)
    expect(scoped.data?.data.some((i) => i.id === issue.id)).toBe(true)
  })

  it('changes status through completion and reopen, preserves history, and archives/restores', async () => {
    const created = await createThroughUI('Browser lifecycle issue')
    let issue = created
    for (const status of ['in-progress', 'done', 'in-progress']) {
      const view = render(
        <IssueStatusSelect
          issueRef={issue.identifier}
          currentStatus={issue.status}
          statuses={config.states.map((s) => ({
            key: s.key,
            label: s.name,
            category: s.category,
          }))}
          canEdit
        />
      )
      const calls = navigation.refresh.mock.calls.length
      fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), {
        target: { value: status },
      })
      await waitFor(() =>
        expect(navigation.refresh.mock.calls.length).toBeGreaterThan(calls)
      )
      issue = (
        await sdk.issues.retrieve(config.organizationId, created.identifier)
      ).data!
      expect(issue.status).toBe(status)
      expect(issue.completedAt === null).toBe(status !== 'done')
      expect(issue.canceledAt).toBeNull()
      view.unmount()
    }
    const events = await sdk.issues.events.list(
      config.organizationId,
      created.identifier
    )
    expect(
      events.data?.data.filter((e) => e.type === 'status-changed')
    ).toHaveLength(3)
    const history = render(<IssueActivityTimeline events={events.data!.data} />)
    expect(
      screen.getAllByText('Agent · browser-test-agent').length
    ).toBeGreaterThan(0)
    history.unmount()
    const archive = render(
      <IssueArchiveAction identifier={issue.identifier} archived={false} />
    )
    let calls = navigation.refresh.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Archive issue' }))
    await waitFor(() =>
      expect(navigation.refresh.mock.calls.length).toBeGreaterThan(calls)
    )
    expect(
      (await sdk.issues.list(config.organizationId, { q: issue.title })).data
        ?.data
    ).toHaveLength(0)
    expect(
      (await sdk.issues.retrieve(config.organizationId, issue.identifier)).data
        ?.archivedAt
    ).toBeTypeOf('number')
    archive.unmount()
    render(<IssueArchiveAction identifier={issue.identifier} archived />)
    calls = navigation.refresh.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Restore issue' }))
    await waitFor(() =>
      expect(navigation.refresh.mock.calls.length).toBeGreaterThan(calls)
    )
    expect(
      (await sdk.issues.list(config.organizationId, { q: issue.title })).data
        ?.data
    ).toHaveLength(1)
  })
})
