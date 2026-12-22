import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'
import {
  systemGuidanceSeed,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  type GuidanceTargetResult,
} from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'
import { issueDevelopmentLinksOutputSchema } from './schemas.js'
import {
  clearGuidanceCaches,
  resolveAssignmentGuidance,
  targetLines,
} from './guidance-tools.js'
import { DEFAULT_FEATURES } from './feature-policy.js'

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
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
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
      const tool = await callOperation(registry, 'guidance.get', {
        slug: artifact.slug,
        revision: 1,
        digest: revision.checksum,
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
      const wrongRevision = await callOperation(registry, 'guidance.get', {
        slug: artifact.slug,
        revision: 99,
        projectId: 'project',
      })
      expect(wrongRevision.isError).toBe(true)
      expect(wrongRevision.content[0]).toMatchObject({
        text: expect.stringContaining(
          'did not return the requested guidance revision'
        ),
      })
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('rejects a corrupted remote body rather than trusting its declared digest', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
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
          await callOperation(registry, 'guidance.get', {
            slug: seed.artifact.slug,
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
      url: 'https://github.com/example/example-repo/pull/832',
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
  it('returns non-empty catalog text for context.guidance(mode="catalog") including recommended and optional cards', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-catalog', version: '1' })
    await client.connect(ct)
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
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
      const tool = await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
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
  it('starts context.guidance text with settings line when preferences is non-empty', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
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
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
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
      const tool = await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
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
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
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
      const tool = await callOperation(registry, 'guidance.get', {
        slug: 'projects/workflows',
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

  it('appends target lines after card lines in context.guidance text output', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-targets', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [
              {
                slug: 'workflows/core',
                name: 'Core workflow',
                description: 'Core workflow card',
                kind: 'guide',
                guidanceId: 'gdnc_core',
                revisionId: 'gdrv_core',
                revision: 1,
                digest:
                  'sha256:0000000000000000000000000000000000000000000000000000000000000000',
                enforcement: 'mandatory',
                card: {
                  summary: 'Core workflow summary',
                  rules: ['Follow instructions'],
                },
                scopeType: 'system',
                scopeId: 'sys',
                trustTier: 'system',
                fetchWith: 'guidance_get',
              },
            ],
            recommended: [],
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
            targets: [
              {
                input: { harness: 'claude', model: 'sonnet' },
                resolved: {
                  harnessKey: 'claude',
                  modelKey: 'sonnet',
                  modelFamily: 'anthropic',
                },
                guidance: [
                  {
                    slug: 'guidance/claude',
                    name: 'Claude Guidance',
                    description: 'Claude rules',
                    kind: 'harness-guide',
                    guidanceId: 'g1',
                    revisionId: 'r1',
                    revision: 1,
                    digest:
                      'sha256:1111111111111111111111111111111111111111111111111111111111111111',
                    enforcement: 'recommended',
                    card: { summary: 'Claude rules', rules: [] },
                    scopeType: 'system',
                    scopeId: 'sys',
                    trustTier: 'system',
                    fetchWith: 'guidance_get',
                  },
                ],
              },
              {
                input: { harness: 'codex', model: 'gpt-5' },
                resolved: {
                  harnessKey: 'codex',
                  modelKey: 'gpt-5',
                  modelFamily: 'openai',
                },
                guidance: [],
              },
              {
                input: { harness: 't3', model: 'unresolved' },
                resolved: null,
                guidance: [],
              },
            ],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    )
    try {
      const tool = await callOperation(registry, 'context.guidance', {
        model: 'gemini-3.8-flash-high',
        targets: [
          { harness: 'claude', model: 'sonnet' },
          { harness: 'codex', model: 'gpt-5' },
          { harness: 't3', model: 'unresolved' },
        ],
      })
      expect(tool.isError).toBeFalsy()
      expect(fetchMock).toHaveBeenCalled()
      const requestBody = JSON.parse(
        (fetchMock.mock.calls[0][1] as RequestInit).body as string
      )
      expect(requestBody.model).toBe('gemini-3.8-flash-high')
      expect(requestBody.targets).toEqual([
        { harness: 'claude', model: 'sonnet' },
        { harness: 'codex', model: 'gpt-5' },
        { harness: 't3', model: 'unresolved' },
      ])
      const text = (tool.content[0] as { text: string }).text
      expect(text).toBe(
        'Project settings: plans in repo: ask\n' +
          'workflows/core (gdrv_core): Core workflow summary\n' +
          'Target claude/sonnet: guidance/claude\n' +
          'Target codex/gpt-5: no model guidance\n' +
          'Target t3/unresolved: model not in the catalog; no model guidance'
      )
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('registered descriptions equal the guidance/tools.md strings for context.guidance and context.assignment', async () => {
    const { client: operator } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'descriptions-test', version: '1' })
    await client.connect(ct)
    try {
      const guidanceResolveTool = registry.get('context.guidance')
      const briefContextTool = registry.get('context.assignment')

      expect(guidanceResolveTool).toBeDefined()
      expect(guidanceResolveTool!.description).toBe(
        "Resolve the guidance and settings that apply to your work: call it at startup and at role, topology, resume, verification or reconciliation boundaries. Your Execution selects harness and model guidance; pass model if you have no Execution. When you plan delegation, pass targets (harness and model of each candidate worker) to get each one's guidance before you write its Brief. No guidance for a target is a normal empty result. Use mode catalog for published discovery; pass paths to narrow guidance to the files you touch and teamIds to add guidance from other teams. Guidance failures stay visibly degraded and never block authorized work."
      )

      expect(briefContextTool).toBeDefined()
      expect(briefContextTool!.description).toBe(
        'Worker entry point. Returns your assignment (Brief, Issues, Decisions, scope, verification, docs requirements, earlier attempts, the report contract and any guidance for your model) and records you as an attempt on the Brief. Call it first.'
      )
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('keeps harness-guide cards mentioning goal when goals are disabled, while filtering rule cards mentioning goal', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator,
      {
        initial: { ...DEFAULT_FEATURES, goals: false },
        onChange: () => {},
      }
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-feature-filter', version: '1' })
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
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [
              {
                slug: 'harnesses/codex/goal',
                name: 'Codex goal for every Brief',
                description: 'Goal guide for Codex',
                kind: 'harness-guide',
                guidanceId: 'gdnc_hg_1',
                revisionId: 'gdrv_hg_1',
                revision: 1,
                digest:
                  'sha256:1111111111111111111111111111111111111111111111111111111111111111',
                enforcement: 'recommended',
                card: {
                  summary: 'Codex goal guide for every Brief',
                  rules: ['Call create_goal for the objective'],
                },
                scopeType: 'system',
                scopeId: null,
                trustTier: 'system',
                fetchWith: 'guidance_get',
              },
              {
                slug: 'rules/goal-setting',
                name: 'Goal setting rule',
                description: 'Rule mentioning goal',
                kind: 'rule',
                guidanceId: 'gdnc_rule_1',
                revisionId: 'gdrv_rule_1',
                revision: 1,
                digest:
                  'sha256:2222222222222222222222222222222222222222222222222222222222222222',
                enforcement: 'recommended',
                card: {
                  summary: 'Set a goal for everything',
                  rules: ['Every goal needs acceptance criteria'],
                },
                scopeType: 'system',
                scopeId: null,
                trustTier: 'system',
                fetchWith: 'guidance_get',
              },
            ],
            optional: [],
            preferences: [],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    })
    try {
      const tool = await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
      })
      expect(tool.isError).not.toBe(true)
      const text = (tool.content[0] as { text: string }).text
      expect(text).toContain('harnesses/codex/goal')
      expect(text).not.toContain('rules/goal-setting')
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('formats shared-rule revision labels, updates stats on feature filtering, and forwards repository origin/override', async () => {
    const { execFileSync } = await import('node:child_process')
    const { client: operator, fetchMock } = createClient()
    const features = { ...DEFAULT_FEATURES, goals: false }
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator,
      {
        initial: features,
        onChange: () => {},
      }
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-14a', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()

    const resolveBodies: Array<Record<string, unknown>> = []
    fetchMock.mockImplementation(async (url, init) => {
      if (String(url).includes('/guidance/version')) {
        return new Response(
          JSON.stringify({
            data: { object: 'guidance-version', channel: 'stable', version: 1 },
            error: null,
          }),
          { headers: { 'content-type': 'application/json' } }
        )
      }
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<
        string,
        unknown
      >
      if (parsed.mode === 'catalog') resolveBodies.push(parsed)
      return new Response(
        JSON.stringify({
          data: {
            object: 'guidance-resolution',
            repoContract: 'current',
            model: null,
            targets: [],
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [
              {
                slug: 'rules/typescript',
                name: 'TypeScript Rules',
                description: 'Shared TS rules',
                kind: 'rule',
                guidanceId: 'gdnc_shared_1',
                revisionId: 'gdrv_shared_1',
                revision: 3,
                digest:
                  'sha256:3333333333333333333333333333333333333333333333333333333333333333',
                enforcement: 'recommended',
                card: {
                  summary: 'Use strict TS',
                  rules: ['Enable strict mode'],
                },
                scopeType: 'organization',
                scopeId: 'org_1',
                trustTier: 'organization',
                source: { scope: 'organization', shared: true, revision: 3 },
                stats: { lines: 10, bytes: 40, tokensEstimate: 10 },
                large: false,
                fetchWith: 'guidance_get',
              },
              {
                slug: 'rules/goal-only',
                name: 'Goal rule filtered out',
                description: 'Goal guidance',
                kind: 'rule',
                guidanceId: 'gdnc_goal_1',
                revisionId: 'gdrv_goal_1',
                revision: 1,
                digest:
                  'sha256:4444444444444444444444444444444444444444444444444444444444444444',
                enforcement: 'recommended',
                card: {
                  summary: 'Every goal must have a metric',
                  rules: ['Use goals'],
                },
                scopeType: 'organization',
                scopeId: 'org_1',
                trustTier: 'organization',
                source: { scope: 'organization', shared: true, revision: 1 },
                stats: { lines: 20, bytes: 80, tokensEstimate: 20 },
                large: false,
                fetchWith: 'guidance_get',
              },
            ],
            optional: [],
            preferences: [],
            stats: { lines: 30, bytes: 120, tokensEstimate: 30 },
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    })

    const repoDir = await mkdtemp(join(tmpdir(), '876-origin-'))
    directories.push(repoDir)
    execFileSync('git', ['init', repoDir])
    execFileSync('git', [
      '-C',
      repoDir,
      'remote',
      'add',
      'origin',
      'https://github.com/acme/detected-repo.git',
    ])

    const prevCwd = process.cwd()
    try {
      process.chdir(repoDir)
      const autoTool = await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
      })
      expect(autoTool.isError).not.toBe(true)
      const text = (autoTool.content[0] as { text: string }).text
      expect(text).toContain('TypeScript Rules (shared, revision 3)')
      expect(text).not.toContain('Goal rule filtered out')
      expect((autoTool.structuredContent as { stats?: unknown }).stats).toEqual(
        {
          lines: 10,
          bytes: 40,
          tokensEstimate: 10,
        }
      )
      expect(resolveBodies[0]?.repository).toBe(
        'https://github.com/acme/detected-repo'
      )

      await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
        repository: 'https://github.com/acme/override.git',
      })
      expect(resolveBodies[1]?.repository).toBe(
        'https://github.com/acme/override.git'
      )
    } finally {
      process.chdir(prevCwd)
      await client.close()
      await server.close()
    }
  })

  it('includes releaseState line in context.guidance text output (I42)', async () => {
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      await isolatedConfig(),
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-release-line', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes('/guidance/version')) {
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
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [],
            optional: [],
            preferences: [],
            releaseState:
              'Releases: @876/api 0.4.0 is a candidate awaiting publish; adopt @876/core 0.2.0 (PRJ-42).',
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    })
    try {
      const res = await callOperation(registry, 'context.guidance', {
        mode: 'catalog',
      })
      expect(res.isError).not.toBe(true)
      expect((res.content[0] as { text: string }).text).toContain(
        'Releases: @876/api 0.4.0 is a candidate awaiting publish; adopt @876/core 0.2.0 (PRJ-42).'
      )
    } finally {
      await client.close()
      await server.close()
    }
  })
})

describe('targetLines', () => {
  it('returns the exact three line forms (guidance, none, unresolved), with any for a missing harness or model', () => {
    const targets: GuidanceTargetResult[] = [
      // 1. With guidance
      {
        input: { harness: 'claude', model: 'claude-sonnet-5-5' },
        resolved: {
          harnessKey: 'claude',
          modelKey: 'claude-sonnet-5-5',
          modelFamily: 'anthropic',
        },
        guidance: [
          {
            slug: 'guidance/claude-rules',
            name: 'Claude Rules',
            description: 'Rules for Claude',
            kind: 'harness-guide',
            guidanceId: 'gdnc_1',
            revisionId: 'gdrv_1',
            revision: 1,
            digest: 'sha256:111',
            enforcement: 'recommended',
            card: { summary: 'Claude rules summary', rules: [] },
            scopeType: 'system',
            scopeId: 'sys',
            locked: false,
            sourceMode: 'projects',
            sourcePath: null,
            trustTier: 'system',
            fetchWith: 'guidance_get',
          },
          {
            slug: 'guidance/second-rule',
            name: 'Second Rule',
            description: 'Another rule',
            kind: 'harness-guide',
            guidanceId: 'gdnc_2',
            revisionId: 'gdrv_2',
            revision: 1,
            digest: 'sha256:222',
            enforcement: 'recommended',
            card: { summary: 'Second rule summary', rules: [] },
            scopeType: 'system',
            scopeId: 'sys',
            locked: false,
            sourceMode: 'projects',
            sourcePath: null,
            trustTier: 'system',
            fetchWith: 'guidance_get',
          },
        ],
      },
      // 2. Without guidance
      {
        input: { harness: 'codex', model: 'gpt-5' },
        resolved: {
          harnessKey: 'codex',
          modelKey: 'gpt-5',
          modelFamily: 'openai',
        },
        guidance: [],
      },
      // 3. Unresolved (model not in catalog)
      {
        input: { harness: 't3', model: 'custom-unresolved-model' },
        resolved: null,
        guidance: [],
      },
      // 4. Missing harness and model (defaults to any/any)
      {
        input: {},
        resolved: {
          harnessKey: null,
          modelKey: null,
          modelFamily: null,
        },
        guidance: [],
      },
      // 5. Missing harness only
      {
        input: { model: 'claude-opus' },
        resolved: null,
        guidance: [],
      },
      // 6. Missing model only
      {
        input: { harness: 'gemini' },
        resolved: {
          harnessKey: 'gemini',
          modelKey: null,
          modelFamily: 'google',
        },
        guidance: [],
      },
    ]

    const lines = targetLines(targets)
    expect(lines).toEqual([
      'Target claude/claude-sonnet-5-5: guidance/claude-rules, guidance/second-rule',
      'Target codex/gpt-5: no model guidance',
      'Target t3/custom-unresolved-model: model not in the catalog; no model guidance',
      'Target any/any: no model guidance',
      'Target any/claude-opus: model not in the catalog; no model guidance',
      'Target gemini/any: no model guidance',
    ])
  })

  it('returns empty array when targets is empty or null/undefined', () => {
    expect(targetLines([])).toEqual([])
    expect(targetLines(undefined)).toEqual([])
    expect(targetLines(null)).toEqual([])
  })
})

describe('project manifest resolution in resolveAssignmentGuidance', () => {
  const manifestDirs: string[] = []
  afterAll(async () => {
    for (const dir of manifestDirs)
      await rm(dir, { recursive: true, force: true })
  })

  function okResolveFetch(bodies: Array<Record<string, unknown>>) {
    return async (url: unknown, init?: RequestInit) => {
      if (String(url).includes('/guidance/version')) {
        return new Response(
          JSON.stringify({
            data: { object: 'guidance-version', channel: 'stable', version: 1 },
            error: null,
          }),
          { headers: { 'content-type': 'application/json' } }
        )
      }
      bodies.push(
        JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      )
      return new Response(
        JSON.stringify({
          data: {
            compliance: {
              tasks: 'unknown',
              evidence: 'unknown',
              docs: 'not-required',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [],
            optional: [],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    }
  }

  it('derives repoContract and projectId from .876/project.json and handles missing, invalid and explicit overrides', async () => {
    const validDir = await mkdtemp(join(tmpdir(), '876-manifest-valid-'))
    const missingDir = await mkdtemp(join(tmpdir(), '876-manifest-missing-'))
    const invalidDir = await mkdtemp(join(tmpdir(), '876-manifest-invalid-'))
    manifestDirs.push(validDir, missingDir, invalidDir)

    await mkdir(join(validDir, '.876'), { recursive: true })
    await writeFile(
      join(validDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_test_123',
        project: 'INV',
        profile: 'standard-development',
      })
    )
    await mkdir(join(invalidDir, '.876'), { recursive: true })
    await writeFile(
      join(invalidDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_test_123',
        project: 'INV',
        profile: 'standard-development',
        version: 1,
      })
    )

    const { client: operator, fetchMock } = createClient()
    const bodies: Array<Record<string, unknown>> = []
    fetchMock.mockImplementation(okResolveFetch(bodies))
    clearGuidanceCaches()

    await resolveAssignmentGuidance(operator, config, {}, validDir)
    expect(bodies[0]).toMatchObject({
      repoContract: 'current',
      projectId: 'INV',
    })

    await resolveAssignmentGuidance(operator, config, {}, missingDir)
    expect(bodies[1]).toMatchObject({ repoContract: 'missing' })
    expect(bodies[1]?.projectId).toBeUndefined()

    await resolveAssignmentGuidance(operator, config, {}, invalidDir)
    expect(bodies[2]).toMatchObject({ repoContract: 'stale' })
    expect(bodies[2]?.projectId).toBeUndefined()

    await resolveAssignmentGuidance(
      operator,
      config,
      { repoContract: 'edited-by-hand', projectId: 'EXPLICIT' },
      validDir
    )
    expect(bodies[3]).toMatchObject({
      repoContract: 'edited-by-hand',
      projectId: 'EXPLICIT',
    })

    // Through MCP operation dispatch, guidanceResolveInputSchema defaults repoContract to
    // 'unknown'; resolveAssignmentGuidance must still resolve 'current' from .876/project.json.
    clearGuidanceCaches()
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(validDir)
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      config,
      operator
    )
    try {
      const toolResult = await callOperation(registry, 'context.guidance', {})
      expect(toolResult.isError).not.toBe(true)
      expect(bodies[4]).toMatchObject({
        repoContract: 'current',
        projectId: 'INV',
      })
    } finally {
      cwdSpy.mockRestore()
      await server.close()
    }
  })
})

describe('PROJECTS_PROJECT_ID priority in resolveAssignmentGuidance', () => {
  it('lets the environment project win over the manifest project', async () => {
    const dir = await mkdtemp(join(tmpdir(), '876-manifest-env-'))
    try {
      await mkdir(join(dir, '.876'), { recursive: true })
      await writeFile(
        join(dir, '.876', 'project.json'),
        JSON.stringify({
          organization: 'org_test_123',
          project: 'INV',
          profile: 'standard-development',
        })
      )
      const { client: operator, fetchMock } = createClient()
      const bodies: Array<Record<string, unknown>> = []
      fetchMock.mockImplementation(async (url: unknown, init?: RequestInit) => {
        if (String(url).includes('/guidance/version')) {
          return new Response(
            JSON.stringify({
              data: {
                object: 'guidance-version',
                channel: 'stable',
                version: 1,
              },
              error: null,
            }),
            { headers: { 'content-type': 'application/json' } }
          )
        }
        bodies.push(
          JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        )
        return new Response(JSON.stringify({ data: null, error: null }), {
          headers: { 'content-type': 'application/json' },
        })
      })
      clearGuidanceCaches()
      vi.stubEnv('PROJECTS_PROJECT_ID', 'OTHER')
      await resolveAssignmentGuidance(operator, config, {}, dir).catch(
        () => undefined
      )
      expect(bodies[0]).toMatchObject({ projectId: 'OTHER' })
    } finally {
      vi.unstubAllEnvs()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('context.guidance when the service fails after an earlier answer', () => {
  it('returns the earlier answer marked stale, within the declared output', async () => {
    const { client: operator, fetchMock } = createClient()
    const guidanceCacheDir = await mkdtemp(
      join(tmpdir(), '876-guidance-cache-')
    )
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      { ...config, guidanceCacheDir },
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-fallback', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            compliance: {
              tasks: 'present',
              evidence: 'ready',
              docs: 'open',
            },
            coreVersion: 1,
            harnessUnknown: false,
            stale: false,
            guidanceDegraded: false,
            resolutionVersion: '1',
            warnings: [],
            required: [],
            recommended: [],
            optional: [],
          },
          error: null,
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    )
    fetchMock.mockRejectedValue(new Error('offline'))
    try {
      // An Execution is always re-resolved, so the second call reaches the
      // service, fails, and falls back to the first answer.
      const input = { executionId: 'agex_fallback' }
      await callOperation(registry, 'context.guidance', input)
      const tool = await callOperation(registry, 'context.guidance', input)
      expect(tool.isError).not.toBe(true)
      expect(tool.structuredContent).toMatchObject({
        stale: true,
        compliance: { tasks: 'unknown', evidence: 'unknown', docs: 'open' },
      })
    } finally {
      await client.close()
      await server.close()
      await rm(guidanceCacheDir, { recursive: true, force: true })
    }
  })

  it('returns the bundled rules within the declared output when nothing was read before', async () => {
    const guidanceCacheDir = await mkdtemp(
      join(tmpdir(), '876-guidance-cache-')
    )
    const { client: operator, fetchMock } = createClient()
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      { ...config, guidanceCacheDir },
      operator
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'guidance-bundled', version: '1' })
    await client.connect(ct)
    clearGuidanceCaches()
    fetchMock.mockRejectedValue(new Error('offline'))
    try {
      const tool = await callOperation(registry, 'context.guidance', {
        executionId: 'agex_bundled',
      })
      expect(tool.isError).not.toBe(true)
      expect(tool.structuredContent).toMatchObject({ guidanceDegraded: true })
    } finally {
      await client.close()
      await server.close()
      await rm(guidanceCacheDir, { recursive: true, force: true })
    }
  })
})
