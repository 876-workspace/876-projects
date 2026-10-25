import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildStorageRuntime } from './runtime.js'
import { testCredential } from './test-credential.js'

describe('buildStorageRuntime additional cases', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('carries the credential and requestId as provided', () => {
    const { credential } = testCredential()
    const runtime = buildStorageRuntime({
      baseUrl: 'https://storage.example.test',
      credential,
      requestId: 'req_1',
    })

    expect(runtime.credential).toBe(credential)
    expect(runtime.requestId).toBe('req_1')
  })

  it('falls back to globalThis.fetch when fetch is omitted', () => {
    const runtime = buildStorageRuntime({
      baseUrl: 'https://storage.example.test',
      credential: testCredential().credential,
    })

    expect(typeof runtime.fetch).toBe('function')
  })

  it('prefers explicit baseUrl over STORAGE_API_URL even when env is set', () => {
    vi.stubEnv('STORAGE_API_URL', 'https://env.example.test')

    const runtime = buildStorageRuntime({
      baseUrl: 'https://explicit.example.test',
      credential: testCredential().credential,
    })

    expect(runtime.baseUrl).toBe('https://explicit.example.test')
  })

  it('does not treat whitespace-only env as a valid base URL override of default', () => {
    vi.stubEnv('STORAGE_API_URL', '')

    const runtime = buildStorageRuntime({
      credential: testCredential().credential,
    })

    expect(runtime.baseUrl).toBe('http://localhost:4005')
  })

  it('only strips a single trailing slash', () => {
    const runtime = buildStorageRuntime({
      baseUrl: 'https://storage.example.test/',
      credential: testCredential().credential,
    })

    expect(runtime.baseUrl).toBe('https://storage.example.test')
  })
})
