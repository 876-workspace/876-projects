import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

describe('delivery attribution SDK resource', () => {
  it('calls recordExecutionChange endpoint and validates response', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: { recorded: true, changeId: 'repchg_1' },
            error: null,
          }),
          { status: 201 }
        )
    )
    const client = createProjectsClient({
      baseUrl: 'http://localhost',
      fetch,
      credential: testCredential().credential,
    })

    const res = await client.delivery.attribution.recordExecutionChange(
      'org_1',
      'agex_1',
      {
        repositoryId: 'repo_1',
        baseRevision: 'base_1',
        paths: [{ path: 'src/index.ts', status: 'modified' }],
      }
    )

    expect(res.error).toBeNull()
    expect(res.data).toEqual({ recorded: true, changeId: 'repchg_1' })
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost/v1/organizations/org_1/delivery/executions/agex_1/changes',
      expect.objectContaining({
        method: 'POST',
      })
    )
  })

  it('calls recordCommit endpoint and validates response', async () => {
    const commitData = {
      id: 'repchg_commit_1',
      repositoryId: 'repo_1',
      runId: 'imprun_1',
      sha: 'abcdef0123456789',
      committedAt: 1700000000,
    }
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: commitData,
            error: null,
          }),
          { status: 201 }
        )
    )
    const client = createProjectsClient({
      baseUrl: 'http://localhost',
      fetch,
      credential: testCredential().credential,
    })

    const res = await client.delivery.attribution.recordCommit(
      'org_1',
      'imprun_1',
      {
        repositoryId: 'repo_1',
        sha: 'abcdef0123456789',
        committedAt: 1700000000,
        paths: [{ path: 'src/index.ts', status: 'modified' }],
      }
    )

    expect(res.error).toBeNull()
    expect(res.data?.sha).toBe('abcdef0123456789')
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost/v1/organizations/org_1/delivery/runs/imprun_1/commits',
      expect.objectContaining({
        method: 'POST',
      })
    )
  })

  it('calls get endpoint by path and validates response', async () => {
    const pathAttributionData = {
      items: [
        {
          kind: 'execution',
          observedAt: 1700000000,
          status: 'modified',
          path: 'src/index.ts',
          execution: {
            id: 'agex_1',
            role: 'implementer',
            harnessKey: 'agy',
            modelKey: 'gemini-3.8-flash-high',
            rawModelIdentifier: 'gemini-3.8-flash-high',
            reasoningEffort: 'high',
            briefId: 'impbrf_1',
            runId: 'imprun_1',
            startedAt: 1700000000,
            endedAt: 1700000100,
          },
          brief: { id: 'impbrf_1', key: '09a', title: 'Brief' },
          run: { id: 'imprun_1', title: 'Run' },
          commits: [{ sha: 'c0ffee', committedAt: 1700000200 }],
        },
      ],
    }
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: pathAttributionData,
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

    const res = await client.delivery.attribution.get('org_1', {
      repositoryId: 'repo_1',
      path: 'src/index.ts',
    })

    expect(res.error).toBeNull()
    expect((res.data as typeof pathAttributionData).items).toHaveLength(1)
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/v1/organizations/org_1/delivery/attribution?'),
      expect.objectContaining({
        method: 'GET',
      })
    )
  })

  it('calls get endpoint by execution and validates response', async () => {
    const execAttributionData = {
      execution: {
        id: 'agex_1',
        role: 'implementer',
        harnessKey: 'agy',
        modelKey: 'gemini-3.8-flash-high',
        rawModelIdentifier: 'gemini-3.8-flash-high',
        reasoningEffort: 'high',
        briefId: 'impbrf_1',
        runId: 'imprun_1',
        startedAt: 1700000000,
        endedAt: 1700000100,
      },
      brief: { id: 'impbrf_1', key: '09a', title: 'Brief' },
      run: { id: 'imprun_1', title: 'Run' },
      paths: [{ path: 'src/index.ts', status: 'modified' }],
      commits: [{ sha: 'c0ffee', committedAt: 1700000200 }],
    }
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: execAttributionData,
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

    const res = await client.delivery.attribution.get('org_1', {
      executionId: 'agex_1',
    })

    expect(res.error).toBeNull()
    expect((res.data as typeof execAttributionData).paths).toEqual([
      { path: 'src/index.ts', status: 'modified' },
    ])
  })
})
