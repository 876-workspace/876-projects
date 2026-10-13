import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RichDocFieldValue } from '@876/projects-ui/richdoc/field'
import type { RichDoc } from '@876/projects/richdoc'

import { ReferencePicker, RichDocFieldHost } from './richdoc-field'

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const fetchMock = vi.fn<typeof globalThis.fetch>()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

const RICH: RichDoc = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Body' }] },
    },
  ],
} as RichDoc

describe('ReferencePicker', () => {
  it('searches issues and inserts the selected match', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          results: [
            {
              id: 'iss_9',
              identifier: 'PRJ-9',
              title: 'Login bug',
              stateCategory: 'started',
              stateName: 'In Progress',
              projectKey: 'PRJ',
            },
          ],
          hasMore: false,
          nextCursor: null,
        },
        error: null,
      })
    )
    const onResolve = vi.fn()
    render(<ReferencePicker projectId="prj_1" onResolve={onResolve} />)
    await user.type(screen.getByLabelText('Search issues'), 'bug')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/issues/search')
    await user.click(
      await screen.findByRole('button', { name: 'PRJ-9 · Login bug' })
    )
    expect(screen.getByLabelText('Target ID')).toHaveValue('iss_9')
    await user.click(screen.getByRole('button', { name: 'Insert reference' }))
    expect(onResolve).toHaveBeenCalledWith({
      targetType: 'issue',
      targetId: 'iss_9',
      title: 'PRJ-9 · Login bug',
    })
  })

  it('verifies milestone ids and keeps manual titles on unavailable targets', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(
      jsonResponse({ data: null, error: { code: 'gone', message: 'Gone' } })
    )
    const onResolve = vi.fn()
    render(<ReferencePicker projectId="prj_1" onResolve={onResolve} />)
    fireEvent.change(screen.getByLabelText('Target type'), {
      target: { value: 'milestone' },
    })
    await user.type(screen.getByLabelText('Target ID'), 'ms_gone')
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    await screen.findByText(/missing, deleted, or inaccessible/)
    await user.type(screen.getByLabelText('Fallback title'), 'Old milestone')
    await user.click(screen.getByRole('button', { name: 'Insert reference' }))
    expect(onResolve).toHaveBeenCalledWith({
      targetType: 'milestone',
      targetId: 'ms_gone',
      title: 'Old milestone',
    })
  })

  it('cancels without a pick', async () => {
    const user = userEvent.setup()
    const onResolve = vi.fn()
    render(<ReferencePicker projectId="prj_1" onResolve={onResolve} />)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onResolve).toHaveBeenCalledWith(null)
  })
})

describe('RichDocFieldHost', () => {
  beforeAll(async () => {
    // Keep picker assertions independent of the editor chunk's cold import time.
    await import('@876/projects-ui/richdoc/editor')
  })

  it('wires the host picker into reference inserts', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          results: [
            {
              id: 'iss_9',
              identifier: 'PRJ-9',
              title: 'Login bug',
              stateCategory: 'started',
              stateName: 'In Progress',
              projectKey: 'PRJ',
            },
          ],
          hasMore: false,
          nextCursor: null,
        },
        error: null,
      })
    )
    const onChange = vi.fn()
    render(
      <RichDocFieldHost
        id="body"
        label="Body"
        projectId="prj_1"
        initialFormat="richdoc"
        markdown="Body"
        richdoc={RICH}
        members={[]}
        onChange={onChange}
      />
    )
    const editor = (await screen.findByLabelText('Body')) as HTMLElement
    await user.click(editor)
    const insertButtons = screen.getAllByRole('button', {
      name: 'Insert block',
    })
    await user.click(insertButtons[0]!)
    await user.click(screen.getByRole('button', { name: /Project reference/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Pick a project reference' })
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search issues'), 'bug')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.click(
      await screen.findByRole('button', { name: 'PRJ-9 · Login bug' })
    )
    await user.click(screen.getByRole('button', { name: 'Insert reference' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([value]) =>
          JSON.stringify(value as RichDocFieldValue).includes('iss_9')
        )
      ).toBe(true)
    )
  })

  it('lists project artifacts for artifact inserts', async () => {
    const user = userEvent.setup()
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            object: 'list',
            data: [
              {
                object: 'projects.plan-artifact',
                id: 'art_first0001',
                title: 'First viz',
                description: 'First description',
                status: 'active',
                currentVersion: 2,
                versionCount: 2,
              },
            ],
            has_more: false,
            total_count: 1,
          },
          error: null,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            object: 'projects.plan-artifact-resolution',
            artifactId: 'art_first0001',
            version: 2,
            status: 'active',
            available: true,
            title: 'First viz',
            description: 'First description',
            fallbackText: 'Static fallback.',
            contentHash: 'a'.repeat(64),
          },
          error: null,
        })
      )
    const onChange = vi.fn()
    render(
      <RichDocFieldHost
        id="body"
        label="Body"
        projectId="prj_1"
        initialFormat="richdoc"
        markdown="Body"
        richdoc={RICH}
        members={[]}
        onChange={onChange}
      />
    )
    const editor = (await screen.findByLabelText('Body')) as HTMLElement
    await user.click(editor)
    const insertButtons = screen.getAllByRole('button', {
      name: 'Insert block',
    })
    await user.click(insertButtons[0]!)
    await user.click(screen.getByRole('button', { name: /Interactive/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Insert artifact' })
    ).toBeInTheDocument()
    await screen.findByRole('option', { name: 'First viz (v2)' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/prj_1/plan-artifacts?limit=100',
      expect.anything()
    )
    await user.click(screen.getByRole('button', { name: 'Insert' }))
    await waitFor(() =>
      expect(
        onChange.mock.calls.some(([value]) =>
          JSON.stringify(value as RichDocFieldValue).includes('art_first0001')
        )
      ).toBe(true)
    )
  })

  it('surfaces artifact list failures with a retry', async () => {
    const user = userEvent.setup()
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: null,
          error: { code: 'projects/forbidden', message: 'List denied' },
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            object: 'list',
            data: [
              {
                object: 'projects.plan-artifact',
                id: 'art_first0001',
                title: 'First viz',
                description: 'First description',
                status: 'active',
                currentVersion: 2,
                versionCount: 2,
              },
            ],
            has_more: false,
            total_count: 1,
          },
          error: null,
        })
      )
    render(
      <RichDocFieldHost
        id="body"
        label="Body"
        projectId="prj_1"
        initialFormat="richdoc"
        markdown="Body"
        richdoc={RICH}
        members={[]}
        onChange={() => {}}
      />
    )
    const editor = (await screen.findByLabelText('Body')) as HTMLElement
    await user.click(editor)
    const insertButtons = screen.getAllByRole('button', {
      name: 'Insert block',
    })
    await user.click(insertButtons[0]!)
    await user.click(screen.getByRole('button', { name: /Interactive/ }))
    expect(
      await screen.findByRole('dialog', { name: 'Insert artifact' })
    ).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('List denied')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('option', { name: 'First viz (v2)' })
  })
})
