/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsNavPage } from '@876/projects/contracts'

import { DocsBulkActions } from './docs-bulk-actions.js'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function makePage(overrides: Partial<DocsNavPage> = {}): DocsNavPage {
  return {
    id: 'pg_1',
    key: 'guides/intro',
    title: 'Introduction',
    summary: 'Getting started guide',
    mode: 'overview',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: 0,
    archivedAt: null,
    ...overrides,
  }
}

describe('DocsBulkActions', () => {
  it('hides all controls and rows for readers without docs.maintain', () => {
    const { container } = render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain={false}
        initialPages={[
          makePage({ id: 'pg_1', title: 'Introduction' }),
          makePage({
            id: 'pg_2',
            key: 'guides/legacy',
            title: 'Legacy',
            archivedAt: '2026-11-18T10:00:00.000Z',
          }),
        ]}
      />
    )

    expect(container.firstChild).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByLabelText(/show archived/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /archive/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /restore/i })).toBeNull()
    expect(
      screen.queryByRole('button', { name: /delete permanently/i })
    ).toBeNull()
  })

  it('renders real labeled checkboxes, indeterminate Select all, and toggles Show archived with includeArchived=true', async () => {
    const activePage = makePage({ id: 'pg_1', title: 'Introduction' })
    const archivedPage = makePage({
      id: 'pg_2',
      key: 'guides/old',
      title: 'Old guide',
      archivedAt: '2026-11-18T10:00:00.000Z',
    })

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ data: [activePage, archivedPage], error: null })
      )
      .mockResolvedValueOnce(
        jsonResponse({ data: [activePage], error: null })
      )
    vi.stubGlobal('fetch', fetchMock)

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialPages={[activePage]}
      />
    )

    // Real <input type="checkbox"> wired via <label htmlFor="...">
    const introCheckbox = screen.getByLabelText('Select Introduction')
    expect(introCheckbox).toBeInstanceOf(HTMLInputElement)
    expect((introCheckbox as HTMLInputElement).type).toBe('checkbox')
    expect(
      document.querySelector(`label[for="${introCheckbox.id}"]`)
    ).toBeTruthy()

    const showArchived = screen.getByLabelText('Show archived')
    expect(showArchived).toBeInstanceOf(HTMLInputElement)
    expect((showArchived as HTMLInputElement).checked).toBe(false)

    // Toggle Show archived ON -> fetches includeArchived=true
    fireEvent.click(showArchived)

    await waitFor(() => {
      expect(screen.getByText('Old guide')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/projects/prj_1/docs/pages?includeArchived=true',
      expect.objectContaining({ method: 'GET' })
    )

    // Archived row is marked visually and semantically, and not a broken reader link
    const archivedRow = screen
      .getByText('Old guide')
      .closest<HTMLElement>('li[data-page-id="pg_2"]')!
    expect(archivedRow).toHaveAttribute('data-archived', 'true')
    expect(within(archivedRow).getByText(/Archived/)).toBeInTheDocument()
    expect(within(archivedRow).queryByRole('link')).toBeNull()

    // Selecting one of two rows makes Select all indeterminate
    fireEvent.click(screen.getByLabelText('Select Old guide'))
    const selectAll = screen.getByLabelText('Select all') as HTMLInputElement
    expect(selectAll.indeterminate).toBe(true)
    expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled()

    // Toggle Show archived OFF -> hides archived row and clears its selection
    fireEvent.click(showArchived)
    await waitFor(() => {
      expect(screen.queryByText('Old guide')).toBeNull()
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/projects/prj_1/docs/pages',
      expect.objectContaining({ method: 'GET' })
    )
    expect(screen.getByText('0 selected')).toBeInTheDocument()
  })

  it('batches selections over 100 into sequential requests of at most 100 relevant ids', async () => {
    const activePages = Array.from({ length: 105 }, (_, i) =>
      makePage({
        id: `pg_${i + 1}`,
        key: `guides/page-${i + 1}`,
        title: `Page ${i + 1}`,
      })
    )
    const archivedPages = Array.from({ length: 10 }, (_, i) =>
      makePage({
        id: `pg_arch_${i + 1}`,
        key: `guides/archived-${i + 1}`,
        title: `Archived ${i + 1}`,
        archivedAt: '2026-11-18T10:00:00.000Z',
      })
    )
    const pages = [...activePages, ...archivedPages]
    const sentBatches: string[][] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe('/api/projects/prj_1/docs/pages/archive')
        const body = JSON.parse(String(init?.body)) as {
          pageIds: string[]
          confirm?: unknown
        }
        expect(body.confirm).toBeUndefined()
        expect(body.pageIds.length).toBeLessThanOrEqual(100)
        sentBatches.push(body.pageIds)
        return jsonResponse({
          data: {
            updated: body.pageIds.filter((id) => id !== 'pg_105'),
            missing: body.pageIds.includes('pg_105') ? ['pg_105'] : [],
          },
          error: null,
        })
      })
    )

    const { container } = render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialShowArchived
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    expect(screen.getByText('115 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Archive'))

    await waitFor(() => {
      expect(
        screen.getByText('Archived 104 pages · 1 missing.')
      ).toBeInTheDocument()
    })
    expect(sentBatches.map((batch) => batch.length)).toEqual([100, 5])
    expect(sentBatches.flat()).toEqual(activePages.map((page) => page.id))

    const resultsList = container.querySelector(
      'ul[aria-label="Bulk action results"]'
    )!
    expect(
      resultsList.querySelectorAll('li[data-result="updated"]')
    ).toHaveLength(104)
    expect(
      resultsList.querySelectorAll('li[data-result="missing"]')
    ).toHaveLength(1)
    expect(
      within(resultsList as HTMLElement).getByText('Page 105')
    ).toBeInTheDocument()
    expect(
      within(resultsList as HTMLElement).getByText('Missing')
    ).toBeInTheDocument()
  })

  it('requires explicit confirmation naming the count and irreversibility before sending confirm: true, and returns focus after closing', async () => {
    const pages = [
      makePage({ id: 'pg_1', key: 'guides/one', title: 'Page One' }),
      makePage({ id: 'pg_2', key: 'guides/two', title: 'Page Two' }),
    ]
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: { updated: ['pg_1'], missing: ['pg_2'] },
        error: null,
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    const deleteTrigger = screen.getByRole('button', {
      name: 'Delete permanently',
    })
    deleteTrigger.focus()
    fireEvent.click(deleteTrigger)

    // Dialog opens with count and irreversibility warning; initial focus sits safely on Cancel; NO request sent yet
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText('Delete 2 pages permanently?')
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText(/This action cannot be undone\./i)
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(dialog).getByRole('button', { name: 'Cancel' })
      )
    })
    expect(fetchMock).not.toHaveBeenCalled()

    // Cancel closes dialog without calling API and returns focus to trigger button
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(document.activeElement).toBe(deleteTrigger)
    })

    // Pressing Escape also closes dialog without calling API and returns focus to trigger button
    fireEvent.click(deleteTrigger)
    const escDialog = await screen.findByRole('dialog')
    fireEvent.keyDown(escDialog, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(fetchMock).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(document.activeElement).toBe(deleteTrigger)
    })

    // Re-open and confirm deletion -> sends confirm: true
    fireEvent.click(deleteTrigger)
    const reopenedDialog = await screen.findByRole('dialog')
    fireEvent.click(
      within(reopenedDialog).getByRole('button', { name: 'Delete permanently' })
    )

    await waitFor(() => {
      expect(
        screen.getByText('Deleted 1 page permanently · 1 missing.')
      ).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/prj_1/docs/pages/delete',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ pageIds: ['pg_1', 'pg_2'], confirm: true }),
      })
    )

    // Per-page results render both updated (Deleted) and missing (Missing)
    const results = screen.getByRole('list', { name: 'Bulk action results' })
    const deletedRow = results.querySelector<HTMLElement>(
      'li[data-result="updated"]'
    )!
    const missingRow = results.querySelector<HTMLElement>(
      'li[data-result="missing"]'
    )!
    expect(within(deletedRow).getByText('Page One')).toBeInTheDocument()
    expect(within(deletedRow).getByText('Deleted')).toBeInTheDocument()
    expect(within(missingRow).getByText('Page Two')).toBeInTheDocument()
    expect(within(missingRow).getByText('Missing')).toBeInTheDocument()

    // Dialog closed and focus moved cleanly into the results status region (trigger is now disabled)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(deleteTrigger).toBeDisabled()
    await waitFor(() => {
      const statusRegion = screen.getByRole('status')
      expect(document.activeElement).not.toBe(document.body)
      expect(statusRegion.contains(document.activeElement)).toBe(true)
    })
  })

  it('marks archived rows when archiving with Show archived enabled and unmarks them on Restore', async () => {
    const pages = [
      makePage({ id: 'pg_1', key: 'guides/one', title: 'Guide One' }),
      makePage({
        id: 'pg_2',
        key: 'guides/two',
        title: 'Guide Two',
        archivedAt: '2026-11-18T10:00:00.000Z',
      }),
    ]
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: { updated: ['pg_1'], missing: [] },
          error: null,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: { updated: ['pg_1', 'pg_2'], missing: [] },
          error: null,
        })
      )
    vi.stubGlobal('fetch', fetchMock)

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialShowArchived
        initialPages={pages}
      />
    )

    // Archive sends only active page pg_1 (filters out already-archived pg_2)
    fireEvent.click(screen.getByLabelText('Select all'))
    fireEvent.click(screen.getByText('Archive'))

    await waitFor(() => {
      expect(screen.getByText('Archived 1 page.')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/projects/prj_1/docs/pages/archive',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ pageIds: ['pg_1'] }),
      })
    )

    const pagesList = screen.getByRole('list', { name: 'Documentation pages' })
    const row1 = within(pagesList)
      .getByText('Guide One')
      .closest('li[data-page-id="pg_1"]')!
    expect(row1).toHaveAttribute('data-archived', 'true')

    // Restore both archived rows
    fireEvent.click(screen.getByLabelText('Select all'))
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))

    await waitFor(() => {
      expect(screen.getByText('Restored 2 pages.')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/projects/prj_1/docs/pages/restore',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ pageIds: ['pg_1', 'pg_2'] }),
      })
    )
    expect(
      within(pagesList).getByRole('link', { name: 'Guide One' }).closest('li')
    ).toHaveAttribute('data-archived', 'false')
    expect(
      within(pagesList).getByRole('link', { name: 'Guide Two' }).closest('li')
    ).toHaveAttribute('data-archived', 'false')
  })

  it('preserves completed batch results and keeps failed rows selected on partial batch failure', async () => {
    const pages = Array.from({ length: 120 }, (_, i) =>
      makePage({
        id: `pg_${i + 1}`,
        key: `guides/page-${i + 1}`,
        title: `Page ${i + 1}`,
      })
    )
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({
            data: {
              updated: pages.slice(0, 100).map((p) => p.id),
              missing: [],
            },
            error: null,
          })
        )
        .mockResolvedValueOnce(
          jsonResponse(
            {
              data: null,
              error: {
                code: 'projects/unavailable',
                message: 'Temporary API error.',
              },
            },
            503
          )
        )
    )

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    fireEvent.click(screen.getByText('Archive'))

    await waitFor(() => {
      expect(
        screen.getByText('Archived 100 pages · 20 failed.')
      ).toBeInTheDocument()
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Temporary API error.')
    expect(screen.getByText('20 selected')).toBeInTheDocument()
  })

  it('reverts Show archived and shows an error notice if loading archived pages fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse(
          {
            data: null,
            error: {
              code: 'projects/docs-approval-forbidden',
              message: 'Maintainer permission required.',
            },
          },
          403
        )
      )
    )

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialPages={[makePage({ id: 'pg_1', title: 'Introduction' })]}
      />
    )

    const toggle = screen.getByLabelText('Show archived') as HTMLInputElement
    fireEvent.click(toggle)

    await waitFor(() => {
      expect(
        screen.getByText('Docs pages could not be loaded')
      ).toBeInTheDocument()
    })
    expect(
      screen.getByText('Maintainer permission required.')
    ).toBeInTheDocument()
    expect(toggle.checked).toBe(false)
  })

  it('batches permanent deletion over 100 ids with confirm: true on every batch and includes both active and archived pages', async () => {
    const pages = Array.from({ length: 105 }, (_, i) =>
      makePage({
        id: `pg_${i + 1}`,
        key: `guides/page-${i + 1}`,
        title: `Page ${i + 1}`,
        archivedAt: i >= 100 ? '2026-11-18T10:00:00.000Z' : null,
      })
    )
    const calls: Array<{ pageIds: string[]; confirm?: boolean }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe('/api/projects/prj_1/docs/pages/delete')
        const body = JSON.parse(String(init?.body)) as {
          pageIds: string[]
          confirm?: boolean
        }
        calls.push(body)
        return jsonResponse({
          data: { updated: body.pageIds, missing: [] },
          error: null,
        })
      })
    )

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialShowArchived
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    fireEvent.click(screen.getByText('Delete permanently'))

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText('Delete 105 pages permanently?')
    ).toBeInTheDocument()
    expect(within(dialog).getByText('and 100 more')).toBeInTheDocument()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete permanently' })
    )

    await waitFor(() => {
      expect(
        screen.getByText('Deleted 105 pages permanently.')
      ).toBeInTheDocument()
    })
    expect(calls.map((c) => [c.pageIds.length, c.confirm])).toEqual([
      [100, true],
      [5, true],
    ])
    expect(calls.flatMap((c) => c.pageIds)).toEqual(
      pages.map((page) => page.id)
    )
  })

  it('sends only active ids on Archive so 100 archived + 1 active page requires a single request', async () => {
    const pages = [
      makePage({ id: 'pg_active_1', key: 'guides/active-1', title: 'Active 1' }),
      ...Array.from({ length: 100 }, (_, i) =>
        makePage({
          id: `pg_archived_${i + 1}`,
          key: `guides/archived-${i + 1}`,
          title: `Archived ${i + 1}`,
          archivedAt: '2026-11-18T10:00:00.000Z',
        })
      ),
    ]
    const calls: Array<{ url: string; pageIds: string[] }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { pageIds: string[] }
        calls.push({ url: String(input), pageIds: body.pageIds })
        return jsonResponse({
          data: { updated: body.pageIds, missing: [] },
          error: null,
        })
      })
    )

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialShowArchived
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    expect(screen.getByText('101 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Archive'))

    await waitFor(() => {
      expect(screen.getByText('Archived 1 page.')).toBeInTheDocument()
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('/api/projects/prj_1/docs/pages/archive')
    expect(calls[0]!.pageIds).toEqual(['pg_active_1'])
  })

  it('sends only archived ids on Restore so 100 active + 2 archived pages require a single request', async () => {
    const pages = [
      ...Array.from({ length: 100 }, (_, i) =>
        makePage({
          id: `pg_active_${i + 1}`,
          key: `guides/active-${i + 1}`,
          title: `Active ${i + 1}`,
        })
      ),
      makePage({
        id: 'pg_archived_1',
        key: 'guides/archived-1',
        title: 'Archived 1',
        archivedAt: '2026-11-18T10:00:00.000Z',
      }),
      makePage({
        id: 'pg_archived_2',
        key: 'guides/archived-2',
        title: 'Archived 2',
        archivedAt: '2026-11-18T10:00:00.000Z',
      }),
    ]
    const calls: Array<{ url: string; pageIds: string[] }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { pageIds: string[] }
        calls.push({ url: String(input), pageIds: body.pageIds })
        return jsonResponse({
          data: { updated: body.pageIds, missing: [] },
          error: null,
        })
      })
    )

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialShowArchived
        initialPages={pages}
      />
    )

    fireEvent.click(screen.getByLabelText('Select all'))
    expect(screen.getByText('102 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Restore'))

    await waitFor(() => {
      expect(screen.getByText('Restored 2 pages.')).toBeInTheDocument()
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('/api/projects/prj_1/docs/pages/restore')
    expect(calls[0]!.pageIds).toEqual(['pg_archived_1', 'pg_archived_2'])
  })

  it('keeps keyboard focus off document.body during and after toggling Show archived, Archive, and Restore', async () => {
    const activePage = makePage({ id: 'pg_1', title: 'Introduction' })
    const archivedPage = makePage({
      id: 'pg_2',
      key: 'guides/old',
      title: 'Old guide',
      archivedAt: '2026-11-18T10:00:00.000Z',
    })

    let resolveShowArchived!: (response: Response) => void
    let resolveArchive!: (response: Response) => void
    let resolveRestore!: (response: Response) => void

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveShowArchived = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveArchive = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRestore = resolve
          })
      )
    vi.stubGlobal('fetch', fetchMock)

    render(
      <DocsBulkActions
        projectId="prj_1"
        base="/projects/prj_1/docs"
        canMaintain
        initialPages={[activePage]}
      />
    )

    // 1. Toggle Show archived: control stays focusable (aria-disabled, not disabled) and focus never drops to body
    const showArchived = screen.getByLabelText(
      'Show archived'
    ) as HTMLInputElement
    showArchived.focus()
    expect(document.activeElement).toBe(showArchived)

    fireEvent.click(showArchived)
    expect(showArchived).not.toBeDisabled()
    expect(showArchived).toHaveAttribute('aria-disabled', 'true')
    expect(document.activeElement).toBe(showArchived)

    // Clicking Show archived or a row checkbox while loading is ignored
    const introCheckbox = screen.getByLabelText(
      'Select Introduction'
    ) as HTMLInputElement
    expect(introCheckbox).not.toBeDisabled()
    fireEvent.click(showArchived)
    fireEvent.click(introCheckbox)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(introCheckbox.checked).toBe(false)

    resolveShowArchived(
      jsonResponse({ data: [activePage, archivedPage], error: null })
    )
    await waitFor(() => {
      expect(screen.getByText('Old guide')).toBeInTheDocument()
    })
    expect(showArchived).not.toHaveAttribute('aria-disabled')
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement).toBe(showArchived)

    // 2. Archive: button uses aria-disabled while busy, ignores duplicate clicks, and moves focus to status region on completion
    fireEvent.click(screen.getByLabelText('Select Introduction'))
    const archiveButton = screen.getByRole('button', { name: 'Archive' })
    archiveButton.focus()
    fireEvent.click(archiveButton)

    expect(archiveButton).not.toBeDisabled()
    expect(archiveButton).toHaveAttribute('aria-disabled', 'true')
    expect(document.activeElement).toBe(archiveButton)
    expect(screen.getByLabelText('Select Old guide')).not.toBeDisabled()

    // Duplicate click on Archive and row toggle while busy are ignored
    fireEvent.click(archiveButton)
    fireEvent.click(screen.getByLabelText('Select Old guide'))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(
      (screen.getByLabelText('Select Old guide') as HTMLInputElement).checked
    ).toBe(false)

    resolveArchive(
      jsonResponse({ data: { updated: ['pg_1'], missing: [] }, error: null })
    )
    await waitFor(() => {
      expect(screen.getByText('Archived 1 page.')).toBeInTheDocument()
    })
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body)
      expect(document.activeElement).toBe(screen.getByRole('status'))
    })

    // 3. Restore: focus also stays off document.body after completion
    fireEvent.click(screen.getByLabelText('Select Old guide'))
    const restoreButton = screen.getByRole('button', { name: 'Restore' })
    restoreButton.focus()
    fireEvent.click(restoreButton)

    expect(restoreButton).not.toBeDisabled()
    expect(restoreButton).toHaveAttribute('aria-disabled', 'true')
    expect(document.activeElement).toBe(restoreButton)

    resolveRestore(
      jsonResponse({ data: { updated: ['pg_2'], missing: [] }, error: null })
    )
    await waitFor(() => {
      expect(screen.getByText('Restored 1 page.')).toBeInTheDocument()
    })
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body)
      expect(document.activeElement).toBe(screen.getByRole('status'))
    })
  })
})
