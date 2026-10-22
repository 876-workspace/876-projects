import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { createWidgetsAdminClient } from './admin'
import { createWidgetsClient } from './client'
import { failingCredential, testCredential } from '../test-credential'

const sampleNote = {
  object: 'note' as const,
  id: 'wnote_1',
  owner_account_id: 'user_alejandra',
  collection_id: null,
  title: 'Ops checklist',
  body: 'Verify Hyperdrive binding',
  color: 'yellow' as const,
  pinned: false,
  created_at: 100,
  updated_at: 200,
  source_host: null,
}

function notesList() {
  return new Response(
    JSON.stringify({
      data: {
        object: 'list',
        data: [sampleNote],
        has_more: false,
        url: '/v1/notes',
        total_count: null,
      },
      error: null,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  )
}

describe('widgets service credential', () => {
  it('sends exactly the credential headers for the widgets audience', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetchMock = vi.fn().mockResolvedValueOnce(notesList())
    const client = createWidgetsClient({
      baseUrl: 'https://widgets.876.test',
      credential,
      fetch: fetchMock as unknown as typeof fetch,
    })

    // ACT
    const result = await client.notes.list({ userId: 'user_alejandra' })

    // ASSERT
    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('widgets')
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toMatchObject({
      'x-876-service-token': 'tok_exact',
      'x-876-actor-user-id': 'user_alejandra',
    })
  })

  it('never sends a legacy static header', async () => {
    // ARRANGE
    const fetchMock = vi.fn().mockResolvedValueOnce(notesList())
    const client = createWidgetsAdminClient({
      baseUrl: 'https://widgets.876.test',
      credential: testCredential().credential,
      fetch: fetchMock as unknown as typeof fetch,
    })

    // ACT
    await client.notes.list({ userId: 'user_console_admin' })

    // ASSERT
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    const headers = init.headers as Record<string, string>
    expect(headers).not.toHaveProperty('x-internal-key')
    expect(headers).not.toHaveProperty('x-876-service-key')
    expect(headers).not.toHaveProperty('x-876-service-app')
    expect(headers['x-876-widget-role']).toBe('admin')
  })

  it('maps a credential failure to widgets/not-configured without fetching', async () => {
    // ARRANGE
    const fetchMock = vi.fn()
    const client = createWidgetsClient({
      baseUrl: 'https://widgets.876.test',
      credential: failingCredential().credential,
      fetch: fetchMock as unknown as typeof fetch,
    })

    // ACT
    const result = await client.notes.list({ userId: 'user_alejandra' })

    // ASSERT
    expect(result).toEqual({
      data: null,
      error: {
        code: 'widgets/not-configured',
        message: 'Widgets API is not configured.',
      },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests headers for the widgets audience on every request', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential()
    const fetchMock = vi.fn().mockResolvedValue(notesList())
    const client = createWidgetsClient({
      baseUrl: 'https://widgets.876.test',
      credential,
      fetch: fetchMock as unknown as typeof fetch,
    })

    // ACT — two requests
    await client.notes.list({ userId: 'user_alejandra' })
    await client.notes.list({ userId: 'user_alejandra' })

    // ASSERT
    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('widgets')
  })

  it('keeps the host header alongside the credential headers', async () => {
    // ARRANGE
    const fetchMock = vi.fn().mockResolvedValueOnce(notesList())
    const client = createWidgetsClient({
      baseUrl: 'https://widgets.876.test',
      credential: testCredential().credential,
      host: 'couriers',
      fetch: fetchMock as unknown as typeof fetch,
    })

    // ACT
    await client.notes.list({ userId: 'user_alejandra' })

    // ASSERT
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit]
    expect(init.headers).toMatchObject({
      'x-876-service-token': 'tok_test_widgets',
      'x-876-widget-host': 'couriers',
    })
  })
})
