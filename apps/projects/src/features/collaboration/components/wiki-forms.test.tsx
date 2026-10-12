import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/collaboration', () => ({
  wikiClient: {
    create: mocks.create,
    update: mocks.update,
    retrieve: mocks.retrieve,
  },
}))
import type { UiWikiPage } from '@/types/collaboration'

import { draftKey, type DraftScope } from '../drafts'
import { WikiPageForm } from './wiki-forms'

const draftScope: DraftScope = {
  tenantId: 'org_1',
  userId: 'usr_1',
  projectId: 'prj_1',
  pageId: 'wiki_1',
  kind: 'wiki',
}

function seedDraft(draft: unknown) {
  window.localStorage.setItem(draftKey(draftScope), JSON.stringify(draft))
}

beforeAll(async () => {
  // Keep revision assertions independent of the editor's cold import.
  await import('@876/projects-ui/richdoc/editor')
})

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.create.mockResolvedValue({ data: { slug: 'kickoff' }, error: null })
  mocks.update.mockResolvedValue({ data: { slug: 'kickoff' }, error: null })
  mocks.retrieve.mockResolvedValue({ data: null, error: null })
})

function existingPage(): UiWikiPage {
  return {
    object: 'projects.wiki-page',
    id: 'wiki_1',
    projectId: 'prj_1',
    slug: 'kickoff',
    title: 'Kickoff',
    parentId: null,
    currentRevision: 4,
    currentRevisionId: 'rev_9',
    contentFormat: 'markdown',
    updatedAt: 2,
  }
}

describe('WikiPageForm', () => {
  it('creates a page with an explicit Markdown body', async () => {
    render(
      <WikiPageForm projectId="prj_1" initialBody="" pages={[]} members={[]} />
    )
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Kickoff' },
    })
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'Hello' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create page' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith('prj_1', {
        title: 'Kickoff',
        body: 'Hello',
        slug: 'kickoff',
      })
    )
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/wiki/kickoff')
  })

  it('prefills the current body and sends the revision token on update', async () => {
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
      />
    )
    expect(screen.getByLabelText('Body')).toHaveValue('Current body')
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('prj_1', 'wiki_1', {
        title: 'Kickoff',
        body: 'Current body',
        parentPageId: null,
        expectedRevisionId: 'rev_9',
      })
    )
  })

  it('omits the body when the editor clears Markdown on edit', async () => {
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
      />
    )
    fireEvent.change(screen.getByLabelText('Body'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    const params = mocks.update.mock.calls[0]?.[2] as Record<string, unknown>
    expect(params).not.toHaveProperty('body')
    expect(params.expectedRevisionId).toBe('rev_9')
  })

  it('saves stored rich documents as canonical content', async () => {
    const page = existingPage()
    page.contentFormat = 'richdoc'
    page.content = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_p1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Rich body' }] },
        },
      ],
    }
    render(
      <WikiPageForm
        projectId="prj_1"
        page={page}
        initialBody="Rich body"
        pages={[]}
        members={[]}
      />
    )
    await screen.findByLabelText('Body')
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    const params = mocks.update.mock.calls[0]?.[2] as Record<string, unknown>
    expect(params.contentFormat).toBe('richdoc')
    expect(JSON.stringify(params.content)).toContain('Rich body')
    expect(params).not.toHaveProperty('body')
  })

  it('keeps failed saves visible without navigating', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(
      <WikiPageForm projectId="prj_1" initialBody="" pages={[]} members={[]} />
    )
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Kickoff' },
    })
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'Hello' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create page' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
})

describe('WikiPageForm drafts', () => {
  function storedDraft(): Record<string, unknown> | null {
    const raw = window.localStorage.getItem(draftKey(draftScope))
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  }

  it('restores a seeded draft deliberately and saves it', async () => {
    seedDraft({
      version: 1,
      baseRevisionId: 'rev_9',
      title: 'Draft title',
      summary: null,
      value: { contentFormat: 'markdown', body: 'Draft body' },
      savedAt: 1700000000000,
    })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    expect(screen.getByLabelText('Title')).toHaveValue('Kickoff')
    fireEvent.click(screen.getByRole('button', { name: 'Restore draft' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Draft title')
    expect(screen.getByLabelText('Body')).toHaveValue('Draft body')
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    const params = mocks.update.mock.calls[0]?.[2] as Record<string, unknown>
    expect(params.title).toBe('Draft title')
    expect(params.body).toBe('Draft body')
    expect(storedDraft()).toBeNull()
  })

  it('discards drafts deliberately', async () => {
    seedDraft({
      version: 1,
      baseRevisionId: 'rev_9',
      title: 'Draft title',
      summary: null,
      value: { contentFormat: 'markdown', body: 'Draft body' },
      savedAt: 1700000000000,
    })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
    expect(screen.queryByRole('button', { name: 'Restore draft' })).toBeNull()
    expect(storedDraft()).toBeNull()
  })

  it('flags drafts based on an older revision', () => {
    seedDraft({
      version: 1,
      baseRevisionId: 'rev_old',
      title: 'Draft title',
      summary: null,
      value: { contentFormat: 'markdown', body: 'Draft body' },
      savedAt: 1700000000000,
    })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    expect(screen.getByText(/based on an older revision/)).toBeInTheDocument()
  })

  it('flushes the failed save state synchronously without publishing', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Edited title' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await screen.findByText('Try again later.')
    expect(storedDraft()).toMatchObject({ title: 'Edited title' })
  })

  it('keeps typing local until explicit submit', async () => {
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'Typing never publishes' },
    })
    await new Promise((resolve) => setTimeout(resolve, 950))
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
    expect(storedDraft()).toMatchObject({
      value: {
        contentFormat: 'markdown',
        body: 'Typing never publishes',
      },
    })
  })
})

describe('WikiPageForm conflicts', () => {
  function conflictedUpdate() {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/wiki-revision-conflict',
        message: 'Stale.',
        details: { expectedRevisionId: 'rev_9', currentRevisionId: 'rev_10' },
      },
    })
  }

  function serverPage() {
    return {
      title: 'Server title',
      body: 'Server body\n',
      contentFormat: 'markdown',
      content: null,
      currentRevisionId: 'rev_10',
    }
  }

  it('offers compare and deliberate merge on stale writes', async () => {
    conflictedUpdate()
    mocks.retrieve.mockResolvedValue({ data: serverPage(), error: null })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'My edits' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await screen.findByText('Someone else saved first.')
    expect(mocks.retrieve).toHaveBeenCalledWith('prj_1', 'wiki_1')
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }))
    const panel = screen.getByRole('alert')
    expect(within(panel).getByText(/Server body/)).toBeInTheDocument()
    expect(within(panel).getByText(/My edits/)).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Keep mine and retry with the latest token',
      })
    )
    await screen.findByText(/Token updated to the latest revision/)
    mocks.update.mockResolvedValue({ data: { slug: 'kickoff' }, error: null })
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2))
    const retry = mocks.update.mock.calls[1]?.[2] as Record<string, unknown>
    expect(retry.expectedRevisionId).toBe('rev_10')
    expect(retry.body).toBe('My edits')
  })

  it('reloads the latest revision while retaining the draft', async () => {
    conflictedUpdate()
    mocks.retrieve.mockResolvedValue({ data: serverPage(), error: null })
    render(
      <WikiPageForm
        projectId="prj_1"
        page={existingPage()}
        initialBody="Current body"
        pages={[]}
        members={[]}
        draftScope={draftScope}
      />
    )
    fireEvent.change(screen.getByLabelText('Body'), {
      target: { value: 'My edits' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await screen.findByText('Someone else saved first.')
    fireEvent.click(
      screen.getByRole('button', { name: 'Reload latest into the form' })
    )
    await waitFor(() =>
      expect(screen.getByLabelText('Title')).toHaveValue('Server title')
    )
    expect(screen.getByLabelText('Body')).toHaveValue('Server body\n')
    // The failed save flushed "My edits"; reload keeps it restorable.
    expect(
      screen.getByRole('button', { name: 'Restore draft' })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save new revision' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(2))
    const retry = mocks.update.mock.calls[1]?.[2] as Record<string, unknown>
    expect(retry.expectedRevisionId).toBe('rev_10')
  })
})
