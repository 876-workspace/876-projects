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

  it('calls families and family detail endpoints', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'list',
              data: [
                {
                  key: 'claude-sonnet',
                  name: 'Claude Sonnet',
                  developerOrgKey: 'anthropic',
                  parentKey: 'claude',
                  modelCount: 4,
                  childCount: 0,
                },
              ],
              has_more: false,
              total_count: 1,
              url: '/v1/organizations/org_1/delivery/ai-catalog/families',
            },
            error: null,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'projects.ai-model-family-detail',
              family: {
                key: 'claude-sonnet',
                name: 'Claude Sonnet',
                developerOrgKey: 'anthropic',
                parentKey: 'claude',
                sourceKey: 'models-dev',
                modelCount: 1,
                childCount: 0,
              },
              path: [{ key: 'claude', name: 'Claude' }],
              children: [],
              models: [SEARCH_RESULT_FIXTURE],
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

    const list = await client.delivery.catalog.families('org_1', {
      developer: 'anthropic',
      parent: 'claude',
    })
    expect(list.error).toBeNull()
    expect(list.data?.data).toHaveLength(1)
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'http://localhost/v1/organizations/org_1/delivery/ai-catalog/families?developer=anthropic&parent=claude'
    )

    const detail = await client.delivery.catalog.family(
      'org_1',
      'claude-sonnet'
    )
    expect(detail.error).toBeNull()
    expect(detail.data?.family.key).toBe('claude-sonnet')
    expect(detail.data?.models).toHaveLength(1)
    expect(fetch.mock.calls[1]?.[0]).toBe(
      'http://localhost/v1/organizations/org_1/delivery/ai-catalog/families/claude-sonnet'
    )
  })

  it('calls developers and developer detail endpoints', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'list',
              data: [
                {
                  key: 'anthropic',
                  name: 'Anthropic',
                  logoKey: 'organizations/anthropic',
                  modelCount: 8,
                  familyCount: 4,
                },
              ],
              has_more: false,
              total_count: 1,
              url: '/v1/organizations/org_1/delivery/ai-catalog/developers',
            },
            error: null,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'projects.ai-developer-detail',
              developer: {
                object: 'projects.ai-organization',
                id: 'aiorg_anthropic',
                key: 'anthropic',
                name: 'Anthropic',
                legalName: null,
                type: 'company',
                status: 'active',
                websiteUrl: 'https://www.anthropic.com',
                documentationUrl: null,
                description: null,
                countryCode: 'US',
                logoKey: 'organizations/anthropic',
                sourceKey: 'models-dev',
                verificationStatus: 'verified',
                createdAt: 1788400000,
                updatedAt: 1788400000,
              },
              families: [
                {
                  key: 'claude',
                  name: 'Claude',
                  developerOrgKey: 'anthropic',
                  parentKey: null,
                  modelCount: 0,
                  childCount: 1,
                  children: [
                    {
                      key: 'claude-sonnet',
                      name: 'Claude Sonnet',
                      developerOrgKey: 'anthropic',
                      parentKey: 'claude',
                      modelCount: 4,
                      childCount: 0,
                    },
                  ],
                },
              ],
              providers: [
                {
                  object: 'projects.ai-provider',
                  id: 'aiprv_anthropic',
                  key: 'anthropic',
                  name: 'Anthropic',
                  iconKey: 'providers/anthropic',
                  organizationKey: 'anthropic',
                  websiteUrl: null,
                  documentationUrl: null,
                  createdAt: 1788400000,
                  updatedAt: 1788400000,
                },
              ],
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

    const list = await client.delivery.catalog.developers('org_1')
    expect(list.error).toBeNull()
    expect(list.data?.data[0]?.key).toBe('anthropic')
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'http://localhost/v1/organizations/org_1/delivery/ai-catalog/developers'
    )

    const detail = await client.delivery.catalog.developer('org_1', 'anthropic')
    expect(detail.error).toBeNull()
    expect(detail.data?.developer.key).toBe('anthropic')
    expect(detail.data?.families[0]?.children[0]?.key).toBe('claude-sonnet')
    expect(fetch.mock.calls[1]?.[0]).toBe(
      'http://localhost/v1/organizations/org_1/delivery/ai-catalog/developers/anthropic'
    )
  })
})
