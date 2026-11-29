import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsNavPage } from '@876/projects/contracts'

import {
  executeBulkDocsAction,
  fetchMaintainerDocsPages,
} from './docs-bulk-client.js'
import { DOCS_BULK_BATCH_SIZE, chunkPageIds } from './docs-bulk-contracts.js'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function makeNavPage(overrides: Partial<DocsNavPage> = {}): DocsNavPage {
  return {
    id: 'pg_1',
    key: 'guides/intro',
    title: 'Introduction',
    summary: 'Intro summary',
    mode: 'overview',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: 0,
    archivedAt: null,
    ...overrides,
  }
}

describe('chunkPageIds', () => {
  it('deduplicates, drops blank ids, and splits selections over 100 into batches of 100', () => {
    const ids = [
      ' ',
      ...Array.from({ length: 205 }, (_, i) => `pg_${i + 1}`),
      'pg_1',
      'pg_100',
    ]
    const chunks = chunkPageIds(ids)
    expect(DOCS_BULK_BATCH_SIZE).toBe(100)
    expect(chunks.map((chunk) => chunk.length)).toEqual([100, 100, 5])
    expect(chunks[0]![0]).toBe('pg_1')
    expect(chunks[0]![99]).toBe('pg_100')
    expect(chunks[1]![0]).toBe('pg_101')
    expect(chunks[2]![4]).toBe('pg_205')
  })
})

describe('fetchMaintainerDocsPages', () => {
  it('omits includeArchived by default and sends includeArchived=true when requested', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ data: [makeNavPage({ id: 'pg_1' })], error: null })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            makeNavPage({ id: 'pg_1', archivedAt: null }),
            makeNavPage({
              id: 'pg_2',
              key: 'guides/old',
              title: 'Old guide',
              archivedAt: '2026-11-18T12:00:00.000Z',
            }),
          ],
          error: null,
        })
      )
    vi.stubGlobal('fetch', fetchMock)

    const activeOnly = await fetchMaintainerDocsPages('prj_1')
    expect(activeOnly.error).toBeNull()
    expect(activeOnly.data).toHaveLength(1)
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/projects/prj_1/docs/pages',
      expect.objectContaining({ method: 'GET' })
    )

    const withArchived = await fetchMaintainerDocsPages('prj_1', {
      includeArchived: true,
    })
    expect(withArchived.error).toBeNull()
    expect(withArchived.data?.map((p) => [p.id, p.archivedAt])).toEqual([
      ['pg_1', null],
      ['pg_2', '2026-11-18T12:00:00.000Z'],
    ])
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/projects/prj_1/docs/pages?includeArchived=true',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('surfaces plain string errors from requireApiAccess (e.g. 403 Forbidden)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'Forbidden.' }, 403))
    )
    const result = await fetchMaintainerDocsPages('prj_1', {
      includeArchived: true,
    })
    expect(result).toEqual({
      data: null,
      error: { code: 'projects/forbidden', message: 'Forbidden.' },
    })
  })
})

describe('executeBulkDocsAction', () => {
  it('batches over 100 ids into sequential calls of at most 100 and aggregates updated, missing, and unchanged', async () => {
    const ids = Array.from({ length: 205 }, (_, i) => `pg_${i + 1}`)
    const calls: Array<{ url: string; body: unknown }> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { pageIds: string[] }
      calls.push({ url: String(input), body })
      if (calls.length === 1) {
        return jsonResponse({
          data: { updated: body.pageIds.slice(0, 99), missing: ['pg_100'] },
          error: null,
        })
      }
      if (calls.length === 2) {
        return jsonResponse({
          data: { updated: body.pageIds.slice(0, 99), missing: [] },
          error: null,
        })
      }
      return jsonResponse({
        data: { updated: body.pageIds, missing: [] },
        error: null,
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const progress: Array<{ completedBatches: number; totalBatches: number }> =
      []
    const outcome = await executeBulkDocsAction({
      projectId: 'prj_1',
      action: 'archive',
      pageIds: ids,
      onProgress: (p) => progress.push(p),
    })

    expect(calls).toHaveLength(3)
    expect(calls.every((call) => call.url === '/api/projects/prj_1/docs/pages/archive')).toBe(true)
    expect(
      calls.map((call) => (call.body as { pageIds: string[] }).pageIds.length)
    ).toEqual([100, 100, 5])
    expect(outcome.error).toBeNull()
    expect(outcome.updated).toHaveLength(203)
    expect(outcome.missing).toEqual(['pg_100'])
    expect(outcome.unchanged).toEqual(['pg_200'])
    expect(outcome.failed).toEqual([])
    expect(progress).toEqual([
      { completedBatches: 1, totalBatches: 3 },
      { completedBatches: 2, totalBatches: 3 },
      { completedBatches: 3, totalBatches: 3 },
    ])
  })

  it('refuses delete without confirm: true without sending any request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const outcome = await executeBulkDocsAction({
      projectId: 'prj_1',
      action: 'delete',
      pageIds: ['pg_1', 'pg_2'],
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(outcome.error?.code).toBe('projects/invalid-request')
    expect(outcome.failed).toEqual(['pg_1', 'pg_2'])
  })

  it('sends confirm: true on every delete batch when confirmed', async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `pg_${i + 1}`)
    const bodies: Array<{ pageIds: string[]; confirm?: boolean }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as {
          pageIds: string[]
          confirm?: boolean
        }
        bodies.push(body)
        return jsonResponse({
          data: { updated: body.pageIds, missing: [] },
          error: null,
        })
      })
    )

    const outcome = await executeBulkDocsAction({
      projectId: 'prj_1',
      action: 'delete',
      pageIds: ids,
      confirm: true,
    })

    expect(bodies).toHaveLength(2)
    expect(bodies[0]!.pageIds).toHaveLength(100)
    expect(bodies[0]!.confirm).toBe(true)
    expect(bodies[1]!.pageIds).toHaveLength(20)
    expect(bodies[1]!.confirm).toBe(true)
    expect(outcome.updated).toHaveLength(120)
    expect(outcome.error).toBeNull()
  })

  it('preserves earlier batch results and reports remaining ids as failed when a later batch fails', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `pg_${i + 1}`)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: { updated: ids.slice(0, 99), missing: ['pg_100'] },
          error: null,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            data: null,
            error: {
              code: 'projects/identity-unavailable',
              message: 'Identity service temporarily unavailable.',
            },
          },
          503
        )
      )
    vi.stubGlobal('fetch', fetchMock)

    const outcome = await executeBulkDocsAction({
      projectId: 'prj_1',
      action: 'restore',
      pageIds: ids,
    })

    expect(outcome.updated).toHaveLength(99)
    expect(outcome.missing).toEqual(['pg_100'])
    expect(outcome.failed).toEqual(ids.slice(100))
    expect(outcome.error).toEqual({
      code: 'projects/identity-unavailable',
      message: 'Identity service temporarily unavailable.',
    })
  })
})
