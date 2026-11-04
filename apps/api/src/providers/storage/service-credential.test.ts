import { describe, expect, it, vi } from 'vitest'

import { create876StorageClient } from './client.js'
import { failingCredential, testCredential } from './test-credential.js'
import type { FileCallerAssertion } from '@876/projects/shared/storage/types/files'

const CALLER: FileCallerAssertion = {
  sourceAppId: '876-couriers',
  actorUserId: 'usr_1',
  actorOrgId: 'org_1',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const file = {
  object: 'file',
  id: 'file_1',
  owner_type: 'organization',
  owner_id: 'org_1',
  source_app_id: '876-couriers',
  purpose: 'organization_logo',
  category: 'attachment',
  audience: 'public',
  status: 'ready',
  original_name: 'logo.png',
  content_type: 'image/png',
  size_bytes: 10,
  version_id: 'ver_1',
  url: 'https://assets.876.app/logo.png',
  created_at: 1,
  updated_at: 1,
}

describe('storage service credential', () => {
  it('sends exactly the credential headers for the storage audience', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential({
      'x-876-service-token': 'tok_exact',
    })
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(json(file))
    const client = create876StorageClient({
      baseUrl: 'https://storage.example.test',
      credential,
      fetch: fetchMock,
    })

    // ACT
    const result = await client.files.retrieve('file_1', CALLER)

    // ASSERT
    expect(result.error).toBeNull()
    expect(headersFor).toHaveBeenCalledWith('storage')
    const init = fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> }
    expect(init.headers['x-876-service-token']).toBe('tok_exact')
  })

  it('never sends a legacy static header', async () => {
    // ARRANGE
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(json(file))
    const client = create876StorageClient({
      baseUrl: 'https://storage.example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    // ACT
    await client.files.retrieve('file_1', CALLER)

    // ASSERT — caller-principal headers survive; static key headers never appear
    const init = fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> }
    expect(init.headers['x-876-source-app-id']).toBe('876-couriers')
    expect(init.headers).not.toHaveProperty('x-internal-key')
    expect(init.headers).not.toHaveProperty('x-876-service-key')
    expect(init.headers).not.toHaveProperty('x-876-service-app')
    expect(init.headers).not.toHaveProperty('x-scheduler-key')
    expect(init.headers).not.toHaveProperty('x-worker-key')
  })

  it('maps a credential failure to storage/not-configured without a request', async () => {
    // ARRANGE
    const fetchMock = vi.fn<typeof fetch>()
    const client = create876StorageClient({
      baseUrl: 'https://storage.example.test',
      credential: failingCredential().credential,
      fetch: fetchMock,
    })

    // ACT
    const result = await client.files.retrieve('file_1', CALLER)

    // ASSERT
    expect(result).toEqual({
      data: null,
      error: {
        code: 'storage/not-configured',
        message: 'Files are not available right now.',
      },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('requests headers for the storage audience on every request', async () => {
    // ARRANGE
    const { credential, headersFor } = testCredential()
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json(file))
    const client = create876StorageClient({
      baseUrl: 'https://storage.example.test',
      credential,
      fetch: fetchMock,
    })

    // ACT — two requests
    await client.files.retrieve('file_1', CALLER)
    await client.files.retrieve('file_1', CALLER)

    // ASSERT
    expect(headersFor).toHaveBeenCalledTimes(2)
    expect(headersFor).toHaveBeenCalledWith('storage')
  })

  it('keeps request-scoped headers alongside the credential headers', async () => {
    // ARRANGE
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(json(file))
    const client = create876StorageClient({
      baseUrl: 'https://storage.example.test',
      credential: testCredential().credential,
      requestId: 'req_1',
      fetch: fetchMock,
    })

    // ACT
    await client.files.retrieve('file_1', CALLER)

    // ASSERT
    const init = fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> }
    expect(init.headers['x-876-service-token']).toBe('tok_test_storage')
    expect(init.headers['x-request-id']).toBe('req_1')
  })
})
