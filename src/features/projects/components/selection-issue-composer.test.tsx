import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { IssueSelectionAction } from './issue-selection-action.js'
import {
  getSelectionDraft,
  readIssueSelection,
  saveSelectionDraft,
} from './issue-selection-draft.js'
import { SelectionIssueComposer } from './selection-issue-composer.js'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/client', () => ({ issuesClient: mocks }))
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
    onValueChange: (text: string) => void
  }) => (
    <textarea
      id={id}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    />
  ),
}))

function select(first: Node, last: Node = first) {
  const range = document.createRange()
  range.setStart(first, 0)
  range.setEnd(last, last.textContent!.length)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
  return selection
}

const actor = { organizationId: 'org-a', viewerId: 'usr-a' }
const source = { identifier: 'ISS-1', projectId: null, teamId: null }

describe('create issues from selected text', () => {
  it('reads clipped checklist items without taking text from outside the Issue', () => {
    render(
      <>
        <div data-testid="source">
          <ul>
            <li>
              <input type="checkbox" />
              First item
            </li>
            <li>
              <input type="checkbox" />
              Second item
            </li>
          </ul>
        </div>
        <p>Outside</p>
      </>
    )
    const root = screen.getByTestId('source')
    const first = within(root).getByText('First item').lastChild!
    const second = within(root).getByText('Second item').lastChild!
    expect(readIssueSelection(root, select(first, second))?.checklist).toEqual([
      'First item',
      'Second item',
    ])
    expect(
      readIssueSelection(
        root,
        select(first, screen.getByText('Outside').firstChild!)
      )
    ).toBeNull()
  })

  it('can activate the review button without a pointer and keeps excerpts out of the URL', async () => {
    mocks.push.mockClear()
    render(
      <IssueSelectionAction issueRef="ISS-1" {...actor}>
        <p>Selected private text</p>
      </IssueSelectionAction>
    )
    const text = screen.getByText('Selected private text').firstChild!
    select(text)
    const button = await screen.findByRole('button', {
      name: 'Review issue from selection',
    })
    button.focus()
    expect(button).toHaveFocus()
    fireEvent.click(button, { detail: 0 })
    const href = mocks.push.mock.calls[0]![0]
    expect(href).not.toContain('private')
    const id = new URL(href, 'https://876.example').searchParams.get(
      'selection'
    )!
    expect(
      getSelectionDraft(id, 'ISS-1', 'org-a', 'usr-a')?.rows[0]?.text
    ).toBe('Selected private text')
    expect(getSelectionDraft(id, 'ISS-1', 'org-b', 'usr-a')).toBeNull()
    expect(getSelectionDraft(id, 'ISS-1', 'org-a', 'usr-b')).toBeNull()
  })

  it('preserves an accepted draft and retries only the failed draft with the same identity', async () => {
    saveSelectionDraft({
      id: 'test-draft',
      source: 'ISS-1',
      ...actor,
      rows: [
        { id: 'one', text: 'First item' },
        { id: 'two', text: 'Second item' },
      ],
    })
    mocks.create
      .mockReset()
      .mockResolvedValueOnce({ data: { identifier: 'ISS-2' } })
      .mockResolvedValueOnce({ error: { message: 'Cannot save yet' } })
      .mockResolvedValueOnce({ data: { identifier: 'ISS-3' } })
    render(
      <SelectionIssueComposer
        draftId="test-draft"
        {...actor}
        source={source}
        projects={[]}
        workflowStates={[]}
        members={[]}
      />
    )
    expect(screen.getByLabelText('Project')).toBeDisabled()
    expect(screen.getByLabelText('Title')).toHaveValue('First item')
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Link to source as'), {
      target: { value: 'child' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(await screen.findByText('Review draft 2 of 2')).toBeVisible()
    expect(screen.getByRole('link', { name: 'ISS-2' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(await screen.findByText('Cannot save yet')).toBeVisible()
    expect(screen.getByLabelText('Title')).toHaveValue('Second item')
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'ISS-3' })).toBeVisible()
    )
    expect(
      mocks.create.mock.calls.map(([body]) => body.selectionSource)
    ).toEqual([
      { draftId: 'one', issueRef: 'ISS-1', relationship: 'child' },
      { draftId: 'two', issueRef: 'ISS-1', relationship: 'related' },
      { draftId: 'two', issueRef: 'ISS-1', relationship: 'related' },
    ])
    expect(
      getSelectionDraft('test-draft', 'ISS-1', 'org-a', 'usr-a')
    ).toBeNull()
  })
})
