import { describe, expect, it, vi } from 'vitest'

import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

const MODEL_FIXTURE = {
  object: 'projects.ai-model' as const,
  id: 'aimod_1',
  key: 'claude-sonnet-5-5',
  name: 'Claude Sonnet 5.5',
  providerKey: 'anthropic',
  iconKey: 'organizations/anthropic',
  aliases: [],
  familyKey: 'claude-sonnet',
  familyName: 'Claude Sonnet',
  developerOrgKey: 'anthropic',
  developerName: 'Anthropic',
  lifecycle: 'active' as const,
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

const SEARCH_RESULT_FIXTURE = {
  model: MODEL_FIXTURE,
  familyPath: [
    { key: 'claude', name: 'Claude' },
    { key: 'claude-sonnet', name: 'Claude Sonnet' },
  ],
  efforts: ['low', 'medium', 'high'],
  matchedOn: 'key' as const,
  usage30d: 14,
  installed: true,
  deprecated: false,
}

describe('delivery catalog search, families, and developers SDK methods', () => {
  it('calls GET .../ai-catalog/search with repeatable capability params and validates response', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              object: 'list',
              data: [SEARCH_RESULT_FIXTURE],
              has_more: true,
              next_cursor: 'cursor_1',
              effort: 'high',
            },
            error: null,
          }),
          { status: 200 }
        )
    )
    const client = createProjectsClient({
      baseUrl: 'http://localhost',
      fetch,
      credential: testCredential().credential,
    })

    const res = await client.delivery.catalog.search('org_1', {
      q: 'sonnet high',
      developer: 'anthropic',
      family: 'claude',
      capabilities: ['tools', 'reasoning'],
      lifecycle: 'active',
      harness: 'claude-code',
      limit: 10,
      startingAfter: 'prev_cursor',
    })

    expect(res.error).toBeNull()
    expect(res.data?.effort).toBe('high')
    expect(res.data?.data[0]?.model.developerName).toBe('Anthropic')

    const calledUrl = String(fetch.mock.calls[0]?.[0])
    const parsed = new URL(calledUrl)
    expect(parsed.pathname).toBe(
      '/v1/organizations/org_1/delivery/ai-catalog/search'
    )
    expect(parsed.searchParams.get('q')).toBe('sonnet high')
    expect(parsed.searchParams.get('developer')).toBe('anthropic')
    expect(parsed.searchParams.get('family')).toBe('claude')
    expect(parsed.searchParams.getAll('capability')).toEqual([
      'tools',
      'reasoning',
    ])
    expect(parsed.searchParams.get('lifecycle')).toBe('active')
    expect(parsed.searchParams.get('harness')).toBe('claude-code')
    expect(parsed.searchParams.get('limit')).toBe('10')
    expect(parsed.searchParams.get('starting_after')).toBe('prev_cursor')
  })
})
