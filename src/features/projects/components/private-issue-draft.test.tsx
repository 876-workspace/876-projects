import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IssueDraft } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  request: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/client', () => ({ issuesClient: { create: mocks.create } }))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('next/navigation', () => ({ useRouter: () => mocks }))
vi.mock('./issue-template-picker.js', () => ({
  IssueTemplatePicker: () => null,
}))
vi.mock('@/components/ui/components/markdown-editor', () => ({
  MarkdownEditor: ({
    id,
    value,
    onValueChange,
  }: {
    id: string
    value: string
    onValueChange: (value: string) => void
  }) => (
    <textarea
      id={id}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    />
  ),
}))

import { IssueCoreForm } from './issue-core-form.js'
import { DiscardIssueDraft } from './discard-issue-draft.js'

const props = { projects: [], members: [], workflowStates: [] }
const draft: IssueDraft = {
  id: '0d854357-174c-4e3f-9160-423e2546089a',
  revision: 2,
  updatedAt: 1710000000,
  fields: {
    title: 'Saved issue',
    description: 'My private text',
    teamId: null,
    projectId: null,
    templateId: null,
    assigneeUserId: null,
    status: null,
    priority: 'medium',
    dueDate: null,
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.request.mockResolvedValue({ data: draft, error: null })
})

describe('private Issue drafts in the composer', () => {
  it('can save an incomplete draft without creating an Issue', async () => {
    render(<IssueCoreForm {...props} />)
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Private notes' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Draft saved privately.'
    )
    const [url, init] = mocks.request.mock.calls[0]!
    expect(url).toBe('/api/issue-drafts')
    expect(JSON.parse(init.body)).toMatchObject({
      title: '',
      description: 'Private notes',
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('resumes saved fields and preserves the draft and its revision after a publish failure', async () => {
    mocks.create.mockResolvedValueOnce({
      data: null,
      error: { message: 'Template is no longer available.' },
    })
    mocks.create.mockResolvedValueOnce({
      data: { identifier: 'ISS-40' },
      error: null,
    })
    render(<IssueCoreForm {...props} initialDraft={draft} />)
    expect(screen.getByLabelText('Title')).toHaveValue(draft.fields.title)
    expect(screen.getByLabelText('Description')).toHaveValue(
      draft.fields.description
    )
    expect(screen.getByLabelText('Priority')).toHaveValue('medium')
    fireEvent.click(screen.getByRole('button', { name: 'Publish issue' }))
    expect(
      await screen.findByText('Template is no longer available.')
    ).toBeVisible()
    expect(screen.getByLabelText('Title')).toHaveValue(draft.fields.title)
    fireEvent.click(screen.getByRole('button', { name: 'Publish issue' }))
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/issues/ISS-40')
    )
    expect(mocks.create.mock.calls.map(([input]) => input.savedDraft)).toEqual([
      { id: draft.id, revision: 2 },
      { id: draft.id, revision: 2 },
    ])
    expect(mocks.request).not.toHaveBeenCalled()
  })

  it('keeps unsaved edits on a version conflict and does not advance revision', async () => {
    mocks.request.mockResolvedValue({
      data: null,
      error: { message: 'Newer draft exists.' },
    })
    render(<IssueCoreForm {...props} initialDraft={draft} />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'My local edit' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft changes' }))
    expect(await screen.findByText('Newer draft exists.')).toBeVisible()
    expect(screen.getByLabelText('Title')).toHaveValue('My local edit')
    const [url, init] = mocks.request.mock.calls[0]!
    expect(url).toBe(`/api/issue-drafts/${draft.id}`)
    expect(JSON.parse(init.body)).toMatchObject({
      revision: 2,
      fields: { title: 'My local edit' },
    })
  })

  it('confirms discard before sending the reviewed revision', async () => {
    mocks.request.mockResolvedValue({ data: { deleted: true }, error: null })
    render(<DiscardIssueDraft {...draft} />)
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(mocks.request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Keep draft' }))
    expect(mocks.request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm discard' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    expect(mocks.request).toHaveBeenCalledWith(
      `/api/issue-drafts/${draft.id}?revision=2`,
      { method: 'DELETE' }
    )
  })
})
