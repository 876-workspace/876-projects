// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { Comment } from '@876/projects/contracts'
import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'
import { InteractionPreferencesProvider } from '@/features/projects/shortcuts/interaction-preferences'
import { describe, expect, it, vi } from 'vitest'

import { IssueComments, type IssueCommentInput } from './issue-comments.js'

function makeComment(overrides?: Partial<Comment>): Comment {
  return {
    object: 'projects.comment',
    id: 'comment_1',
    tenantId: 'tenant_1',
    issueId: 'issue_1',
    authorUserId: 'user_1',
    body: 'Initial comment',
    createdAt: 1710000000,
    updatedAt: 1710000000,
    ...overrides,
  }
}

const createSuccess = vi.fn(async (input: IssueCommentInput) => ({
  data: makeComment({
    id: 'comment_created',
    body: input.contentFormat === 'markdown' ? input.body : 'Rich comment',
  }),
  error: null,
}))

describe('IssueComments editor composition', () => {
  it('renders the new-comment composer as a labelled Markdown surface with its action', () => {
    render(<IssueComments comments={[]} onCreateComment={createSuccess} />)

    const composer = screen.getByRole('region', { name: 'Add a comment' })

    expect(
      within(composer).getByRole('group', { name: 'Markdown editor' })
    ).toBeInTheDocument()
    expect(within(composer).getByText('Markdown supported')).toBeInTheDocument()
    expect(
      within(composer).getByRole('button', { name: 'Add comment' })
    ).toBeDisabled()
  })

  it('keeps a create draft in the redesigned composer when the service rejects it', async () => {
    const onCreateComment = vi.fn(async () => ({
      data: null,
      error: {
        code: 'projects/comment-create-failed',
        message: 'Comment service unavailable.',
      },
    }))
    render(<IssueComments comments={[]} onCreateComment={onCreateComment} />)
    const composer = screen.getByRole('region', { name: 'Add a comment' })
    const textbox = within(composer).getByRole('textbox')

    fireEvent.change(textbox, { target: { value: 'Keep this draft.' } })
    fireEvent.click(
      within(composer).getByRole('button', { name: 'Add comment' })
    )

    expect(await screen.findByText('Comment not added')).toBeInTheDocument()
    expect(textbox).toHaveValue('Keep this draft.')
    expect(
      within(composer).getByRole('group', { name: 'Markdown editor' })
    ).toBeInTheDocument()
  })

  it('sends on Enter only when selected and preserves Shift+Enter and IME composition', async () => {
    const onCreateComment = vi.fn(async () => ({
      data: makeComment({ id: 'posted', body: 'Compose safely' }),
      error: null,
    }))
    render(
      <InteractionPreferencesProvider
        settings={{
          ...DEFAULT_INTERACTION_PREFERENCES,
          commentSend: 'enter',
          commentLinks: 'underlined',
          commentCaret: 'emphasized',
        }}
      >
        <IssueComments comments={[]} onCreateComment={onCreateComment} />
      </InteractionPreferencesProvider>
    )
    const comments = screen.getByRole('region', { name: 'Comments' })
    expect(comments).toHaveAttribute('data-comment-links', 'underlined')
    expect(comments).toHaveAttribute('data-comment-caret', 'emphasized')
    const textbox = within(
      screen.getByRole('region', { name: 'Add a comment' })
    ).getByRole('textbox')
    fireEvent.change(textbox, { target: { value: 'Compose safely' } })
    fireEvent.keyDown(textbox, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(textbox, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(textbox, { key: 'Enter', repeat: true })
    expect(onCreateComment).not.toHaveBeenCalled()
    fireEvent.keyDown(textbox, { key: 'Enter' })
    expect(onCreateComment).toHaveBeenCalledExactlyOnceWith({
      contentFormat: 'markdown',
      body: 'Compose safely',
    })
    expect(await screen.findByText('Compose safely')).toBeVisible()
  })

  it('uses only Ctrl/Command+Enter in modifier mode', async () => {
    const onCreateComment = vi.fn(async () => ({
      data: makeComment({ id: 'posted', body: 'Modifier' }),
      error: null,
    }))
    render(
      <InteractionPreferencesProvider
        settings={{
          ...DEFAULT_INTERACTION_PREFERENCES,
          commentSend: 'modifier',
        }}
      >
        <IssueComments comments={[]} onCreateComment={onCreateComment} />
      </InteractionPreferencesProvider>
    )
    const textbox = within(
      screen.getByRole('region', { name: 'Add a comment' })
    ).getByRole('textbox')
    fireEvent.change(textbox, { target: { value: 'Modifier' } })
    fireEvent.keyDown(textbox, { key: 'Enter' })
    expect(onCreateComment).not.toHaveBeenCalled()
    fireEvent.keyDown(textbox, { key: 'Enter', ctrlKey: true })
    expect(onCreateComment).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Modifier')).toBeVisible()
  })

  it('uses the same Markdown editor for comment edits and preserves the draft after an update error', async () => {
    const comment = makeComment()
    const onUpdateComment = vi.fn(async () => ({
      data: null,
      error: {
        code: 'projects/comment-update-failed',
        message: 'Comment update unavailable.',
      },
    }))
    render(
      <IssueComments
        comments={[comment]}
        currentUserId="user_1"
        onCreateComment={createSuccess}
        onUpdateComment={onUpdateComment}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Comment actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    const editor = screen.getByRole('region', { name: 'Edit comment' })
    const textbox = within(editor).getByRole('textbox')
    fireEvent.change(textbox, { target: { value: 'Edited draft' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Comment not updated')).toBeInTheDocument()
    expect(textbox).toHaveValue('Edited draft')
    expect(
      within(editor).getByRole('group', { name: 'Markdown editor' })
    ).toBeInTheDocument()
  })
})
