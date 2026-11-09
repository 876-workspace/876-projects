import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterAll, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'
import {
  systemGuidanceSeed,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'
import { issueDevelopmentLinksOutputSchema } from './schemas.js'
import { clearGuidanceCaches } from './guidance-tools.js'

describe('guidance protocol and populated contracts', () => {
  const directories: string[] = []
  async function isolatedConfig() {
    const directory = await mkdtemp(join(tmpdir(), '876-guidance-cache-'))
    directories.push(directory)
    return { ...config, guidanceCacheDir: directory }
  }
  afterAll(async () => {
    for (const directory of directories)
      await rm(directory, { recursive: true, force: true })
  })
  it('serves digest-identical tool and resource bodies without startup fetches', async () => {
    const { client: operator, fetchMock } = createClient()
    const server = buildProjectsMcpServer(await isolatedConfig(), operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-parity', version: '1' })
    await client.connect(ct)
    expect(fetchMock).not.toHaveBeenCalled()
    const seed = systemGuidanceSeed.find(
      (g) => g.artifact.slug === 'projects-core'
    )!
    const artifact = guidanceArtifactSchema.parse({
      scopeKey: 'system:*',
      ...seed.artifact,
      id: 'gdnc_1',
      status: 'published',
      managedBy: 'seed',
      stableRevisionId: 'gdrv_1',
      canaryRevisionId: null,
      createdAt: 1,
      updatedAt: 1,
    })
    const revision = guidanceRevisionSchema.parse({
      ...seed.revision,
      id: 'gdrv_1',
      guidanceId: 'gdnc_1',
      revision: 1,
      checksum: guidanceBodyDigest(seed.revision.bodyMarkdown),
      source: 'seed',
      createdByUserId: null,
      createdAt: 1,
    })
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ data: { artifact, revision }, error: null }),
          { headers: { 'content-type': 'application/json' } }
        )
    )
    try {
      const tool = await client.callTool({
        name: 'guidance_get',
        arguments: {
          slug: artifact.slug,
          revision: 1,
          digest: revision.checksum,
        },
      })
      const resource = await client.readResource({
        uri: `projects-guidance://system/${artifact.slug}/1`,
      })
      expect(tool.isError).not.toBe(true)
      expect(tool.content[0]).toEqual({
        type: 'text',
        text: revision.bodyMarkdown,
      })
      expect(resource.contents[0]).toMatchObject({
        text: revision.bodyMarkdown,
      })
      expect(resource.contents[0]!._meta).toEqual({
        digest: revision.checksum,
        revisionId: revision.id,
      })
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('rejects a corrupted remote body rather than trusting its declared digest', async () => {
    const { client: operator, fetchMock } = createClient()
    const server = buildProjectsMcpServer(await isolatedConfig(), operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-integrity', version: '1' })
    await client.connect(ct)
    const seed = systemGuidanceSeed.find(
      (g) => g.artifact.slug === 'projects-core'
    )!
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            artifact: {
              ...seed.artifact,
              id: 'g1',
              status: 'published',
              managedBy: 'seed',
              stableRevisionId: 'r1',
              canaryRevisionId: null,
              createdAt: 1,
              updatedAt: 1,
            },
            revision: {
              ...seed.revision,
              bodyMarkdown: 'corrupted',
              id: 'r1',
              guidanceId: 'g1',
              revision: 1,
              checksum: guidanceBodyDigest(seed.revision.bodyMarkdown),
              source: 'seed',
              createdByUserId: null,
              createdAt: 1,
            },
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    )
    try {
      expect(
        (
          await client.callTool({
            name: 'guidance_get',
            arguments: { slug: seed.artifact.slug },
          })
        ).isError
      ).toBe(true)
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('preserves every populated development-link field in the advertised output', () => {
    const link = {
      object: 'development-link',
      id: 'd1',
      tenantId: 't1',
      workItemId: 'i1',
      kind: 'pull-request',
      url: 'https://github.com/876-workspace/876/pull/832',
      label: 'Ownership',
      externalId: '832',
      state: 'merged',
      runId: 'r1',
      executionId: 'e1',
      repositoryId: 'repo1',
      codePullRequestId: null,
      referenceSource: null,
      tier: null,
      metadata: { base: 'main' },
      createdAt: 1,
      updatedAt: 2,
    }
    expect(
      issueDevelopmentLinksOutputSchema.parse({ developmentLinks: [link] })
    ).toEqual({ developmentLinks: [link] })
  })
  it('returns non-empty catalog text for guidance_resolve(mode="catalog") including recommended and optional cards', async () => {
    const { client: operator, fetchMock } = createClient()
    const server = buildProjectsMcpServer(await isolatedConfig(), operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-catalog', version: '1' })
    await client.connect(ct)
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            compliance: { tasks: 'unknown', evidence: 'unknown' },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [
              {
                slug: 'preferences/phase-naming',
                name: 'Phase naming',
                description: 'Consistent phase titles',
                kind: 'preference',
                guidanceId: 'gdnc_pref_1',
                revisionId: 'gdrv_pref_1',
                revision: 1,
                digest:
                  'sha256:1111111111111111111111111111111111111111111111111111111111111111',
                enforcement: 'recommended',
                card: {
                  summary: 'Consistent phase titles',
                  rules: ['Name plan phases Phase 1, Phase 2'],
                },
                scopeType: 'organization',
                scopeId: 'org_test',
                trustTier: 'organization',
                fetchWith: 'guidance_get',
              },
            ],
            optional: [],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    )
    try {
      const tool = await client.callTool({
        name: 'guidance_resolve',
        arguments: { mode: 'catalog' },
      })
      expect(tool.isError).not.toBe(true)
      expect((tool.content[0] as { text: string }).text).toBe(
        'preferences/phase-naming (gdrv_pref_1): Consistent phase titles'
      )
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('starts guidance_resolve text with settings line when preferences is non-empty', async () => {
    const { client: operator, fetchMock } = createClient()
    const server = buildProjectsMcpServer(await isolatedConfig(), operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-preferences', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()
    fetchMock.mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/guidance/version')) {
        return new Response(
          JSON.stringify({
            data: { object: 'guidance-version', channel: 'stable', version: 1 },
            error: null,
          }),
          { headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(
        JSON.stringify({
          data: {
            compliance: { tasks: 'unknown', evidence: 'unknown' },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [
              {
                slug: 'preferences/phase-naming',
                name: 'Phase naming',
                description: 'Consistent phase titles',
                kind: 'preference',
                guidanceId: 'gdnc_pref_1',
                revisionId: 'gdrv_pref_1',
                revision: 1,
                digest:
                  'sha256:1111111111111111111111111111111111111111111111111111111111111111',
                enforcement: 'recommended',
                card: {
                  summary: 'Consistent phase titles',
                  rules: ['Name plan phases Phase 1, Phase 2'],
                },
                scopeType: 'organization',
                scopeId: 'org_test',
                trustTier: 'organization',
                fetchWith: 'guidance_get',
              },
            ],
            optional: [],
            preferences: [
              {
                key: 'planning.repoStorage',
                value: 'ask',
                source: 'project',
                sourceScopeId: 'prj_1',
                lockedBy: null,
                revision: 1,
                enforced: true,
              },
            ],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    })
    try {
      const tool = await client.callTool({
        name: 'guidance_resolve',
        arguments: { mode: 'catalog' },
      })
      expect(tool.isError).not.toBe(true)
      const text = (tool.content[0] as { text: string }).text
      expect(text).toBe(
        'Project settings: plans in repo: ask\npreferences/phase-naming (gdrv_pref_1): Consistent phase titles'
      )
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('maps projects/invalid-response and projects/client-outdated to an actionable stale-MCP error', async () => {
    const { client: operator, fetchMock } = createClient()
    const server = buildProjectsMcpServer(await isolatedConfig(), operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-stale-error', version: '1' })
    await client.connect(ct)
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ data: { artifact: {} }, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    try {
      const tool = await client.callTool({
        name: 'guidance_get',
        arguments: { slug: 'projects/workflows' },
      })
      expect(tool.isError).toBe(true)
      const text = (tool.content[0] as { text: string }).text
      expect(text).toContain('Error [projects/client-outdated]')
      expect(text).toContain(
        'This MCP build is older than the Projects API; rebuild or update.'
      )
      expect(text).not.toContain('Error [projects/invalid-response]')
    } finally {
      await client.close()
      await server.close()
    }
  })
})
