import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readSessionState } from '@876/agent-runtime'
import type { AgentSessionStatus } from '@876/projects'

import {
  lastSessionActivity,
  withSessionActivity,
} from './agent-session-tools.js'
import { createFeatureCache, featureCacheShare } from './feature-cache.js'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsOperatorClient } from './server.js'
import { enableSharedLocalState } from './service-credential.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'mcp-shared-'))
  enableSharedLocalState(home)
})
afterEach(async () => {
  enableSharedLocalState(undefined)
  vi.unstubAllGlobals()
  await rm(home, { recursive: true, force: true })
})

describe('state shared between MCP servers of one machine', () => {
  it('reads the agent configuration once for servers that share a credential', async () => {
    const { client } = createClient()
    const retrieve = vi
      .spyOn(client.agentConfiguration, 'retrieve')
      .mockResolvedValue({
        data: {
          organizationId: config.organizationId,
          userId: null,
          role: 'agent',
          features: { ...DEFAULT_FEATURES, cycles: false },
        },
        error: null,
      })
    const share = featureCacheShare(config)
    const server = () =>
      createFeatureCache(client, config.organizationId, share).read()
    const answers = await Promise.all([server(), server(), server()])
    expect(answers.map((features) => features.cycles)).toEqual([
      false,
      false,
      false,
    ])
    expect(retrieve).toHaveBeenCalledTimes(1)
    expect(
      featureCacheShare({ ...config, secretKey: 'sk_other' })?.key
    ).not.toBe(share?.key)
  })

  it('never reuses a service token the API rejected', async () => {
    let exchanges = 0
    const revoked = new Set<string>()
    const presented: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        if (String(url).endsWith('/service-tokens')) {
          exchanges += 1
          return Response.json({
            data: {
              object: 'service-token',
              accessToken: `token-${exchanges}`,
              tokenType: 'Bearer',
              expiresIn: 300,
              expiresAt: Math.floor(Date.now() / 1000) + 300,
              audience: 'projects',
              scopes: [],
              organizationId: null,
            },
            error: null,
          })
        }
        const token = new Headers(init?.headers).get('x-876-service-token')!
        presented.push(token)
        return revoked.has(token)
          ? Response.json(
              { data: null, error: { code: 'auth/invalid', message: 'no' } },
              { status: 401 }
            )
          : Response.json({
              data: {
                id: 'agex_1',
                stage: 's',
                executionStatus: 'r',
                state: 'active',
              },
              error: null,
            })
      })
    )
    // Each copy stands for a separate server process on the same disk.
    const server = () => buildProjectsOperatorClient({ ...config })
    await server().agentSessions.retrieve(config.organizationId, 'agex_1')
    revoked.add('token-1')
    const after = await server().agentSessions.retrieve(
      config.organizationId,
      'agex_1'
    )
    expect(after.error).toBeNull()
    presented.length = 0
    await server().agentSessions.retrieve(config.organizationId, 'agex_1')
    expect(presented).toEqual(['token-2'])
    expect(exchanges).toBe(2)
  })

  it('counts an unchanged session answer as a sign of activity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL) =>
        String(url).endsWith('/service-tokens')
          ? Response.json({
              data: {
                object: 'service-token',
                accessToken: 'token',
                tokenType: 'Bearer',
                expiresIn: 300,
                expiresAt: Math.floor(Date.now() / 1000) + 300,
                audience: 'projects',
                scopes: [],
                organizationId: null,
              },
              error: null,
            })
          : new Response(null, { status: 304 })
      )
    )
    const client = buildProjectsOperatorClient(config)
    const known = { id: 'agex_304', revision: 'rev_1' } as AgentSessionStatus
    const read = await withSessionActivity('agex_304', () =>
      readSessionState(
        client.agentSessions,
        config.organizationId,
        'agex_304',
        {
          known,
        }
      )
    )
    expect(read.data).toBe(known)
    expect(lastSessionActivity('agex_304')).toBeGreaterThan(0)
  })
})
