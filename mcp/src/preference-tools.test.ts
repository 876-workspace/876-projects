import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ResolvedPreference } from '@876/projects/preferences'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { registerPreferenceTools, settingsLine } from './preference-tools.js'
import type { Config } from './config.js'

describe('settingsLine', () => {
  const preferences: ResolvedPreference[] = [
    {
      key: 'planning.repoStorage',
      value: 'ask',
      source: 'project',
      sourceScopeId: 'prj_1',
      lockedBy: null,
      revision: 1,
      enforced: true,
    },
    {
      key: 'planning.useGoals',
      value: true,
      source: 'project',
      sourceScopeId: 'prj_1',
      lockedBy: null,
      revision: 1,
      enforced: false,
    },
    {
      key: 'writing.style',
      value: 'model-discretion',
      source: 'project',
      sourceScopeId: 'prj_1',
      lockedBy: null,
      revision: 1,
      enforced: false,
    },
  ]

  it('formats settings line with all features on', () => {
    const features: AgentFeatures = {
      ...DEFAULT_FEATURES,
      goals: true,
    }
    expect(settingsLine(preferences, features)).toBe(
      'Project settings: plans in repo: ask · goals: on · writing: model discretion'
    )
  })

  it('drops the goals item when goals feature is off', () => {
    const features: AgentFeatures = {
      ...DEFAULT_FEATURES,
      goals: false,
    }
    expect(settingsLine(preferences, features)).toBe(
      'Project settings: plans in repo: ask · writing: model discretion'
    )
  })

  it('returns empty string for an empty list', () => {
    expect(settingsLine([], DEFAULT_FEATURES)).toBe('')
  })

  it('omits unknown keys and non-agent-visible preferences', () => {
    const mixed: ResolvedPreference[] = [
      {
        key: 'unknown.nonexistent',
        value: 'val',
        source: 'organization',
        sourceScopeId: 'org_1',
        lockedBy: null,
        revision: 1,
        enforced: false,
      },
      {
        key: 'delegation.maxDepth',
        value: 2,
        source: 'organization',
        sourceScopeId: 'org_1',
        lockedBy: null,
        revision: 1,
        enforced: true,
      },
      {
        key: 'planning.repoStorage',
        value: 'ask',
        source: 'project',
        sourceScopeId: 'prj_1',
        lockedBy: null,
        revision: 1,
        enforced: true,
      },
    ]
    expect(settingsLine(mixed, DEFAULT_FEATURES)).toBe(
      'Project settings: plans in repo: ask'
    )
  })
})

describe('preferences_resolve tool', () => {
  const config: Config = {
    profile: 'full',
    apiUrl: 'http://localhost:4030',
    secretKey: 'test-secret',
    organizationId: 'org_test',
  }

  it('returns formatted lines from a mocked client, including locked by organization', async () => {
    const mockPreferences: ResolvedPreference[] = [
      {
        key: 'planning.repoStorage',
        value: 'ask',
        source: 'project',
        sourceScopeId: 'prj_1',
        lockedBy: 'organization',
        revision: 1,
        enforced: true,
      },
      {
        key: 'writing.style',
        value: 'model-discretion',
        source: 'project',
        sourceScopeId: 'prj_1',
        lockedBy: null,
        revision: 2,
        enforced: false,
      },
    ]

    const listFn = vi.fn(async () => ({
      data: mockPreferences,
      error: null,
    }))

    const client = {
      preferences: {
        list: listFn,
      },
    } as unknown as ProjectsOperatorClient

    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    registerPreferenceTools(server, client, config)

    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(ct)

    try {
      const result = await mcpClient.callTool({
        name: 'preferences_resolve',
        arguments: {
          project: 'prj_1',
          teamIds: ['team_1'],
          keys: ['planning.repoStorage', 'writing.style'],
        },
      })

      expect(result.isError).not.toBe(true)
      expect(listFn).toHaveBeenCalledWith('org_test', {
        projectId: 'prj_1',
        teamIds: ['team_1'],
        keys: ['planning.repoStorage', 'writing.style'],
      })

      const expectedText = [
        'planning.repoStorage = "ask" (project, locked by organization)',
        'writing.style = "model-discretion" (project)',
      ].join('\n')

      expect((result.content[0] as { text: string }).text).toBe(expectedText)
      expect(result.structuredContent).toEqual({
        preferences: mockPreferences,
      })
    } finally {
      await mcpClient.close()
      await server.close()
    }
  })

  it('resolves project keys to project id', async () => {
    const mockPreferences: ResolvedPreference[] = [
      {
        key: 'planning.repoStorage',
        value: 'ask',
        source: 'project',
        sourceScopeId: 'prj_123',
        lockedBy: null,
        revision: 1,
        enforced: true,
      },
    ]

    const listProjectsFn = vi.fn(async () => ({
      data: {
        data: [
          {
            id: 'prj_123',
            key: 'TEST',
          },
        ],
      },
      error: null,
    }))

    const listPreferencesFn = vi.fn(async () => ({
      data: mockPreferences,
      error: null,
    }))

    const client = {
      projects: {
        list: listProjectsFn,
      },
      preferences: {
        list: listPreferencesFn,
      },
    } as unknown as ProjectsOperatorClient

    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    registerPreferenceTools(server, client, config)

    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(ct)

    try {
      const result = await mcpClient.callTool({
        name: 'preferences_resolve',
        arguments: {
          project: 'test',
        },
      })

      expect(result.isError).not.toBe(true)
      expect(listProjectsFn).toHaveBeenCalledWith('org_test', {
        limit: 100,
        includeArchived: true,
      })
      expect(listPreferencesFn).toHaveBeenCalledWith('org_test', {
        projectId: 'prj_123',
        teamIds: undefined,
        keys: undefined,
      })
      expect((result.content[0] as { text: string }).text).toBe(
        'planning.repoStorage = "ask" (project)'
      )
    } finally {
      await mcpClient.close()
      await server.close()
    }
  })

  it('resolves organization-level preferences when project is omitted', async () => {
    const mockPreferences: ResolvedPreference[] = [
      {
        key: 'planning.repoStorage',
        value: 'ask',
        source: 'organization',
        sourceScopeId: 'org_test',
        lockedBy: null,
        revision: 1,
        enforced: true,
      },
    ]

    const listPreferencesFn = vi.fn(async () => ({
      data: mockPreferences,
      error: null,
    }))

    const client = {
      preferences: {
        list: listPreferencesFn,
      },
    } as unknown as ProjectsOperatorClient

    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    registerPreferenceTools(server, client, config)

    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(ct)

    try {
      const result = await mcpClient.callTool({
        name: 'preferences_resolve',
        arguments: {},
      })

      expect(result.isError).not.toBe(true)
      expect(listPreferencesFn).toHaveBeenCalledWith('org_test', {
        projectId: undefined,
        teamIds: undefined,
        keys: undefined,
      })
      expect((result.content[0] as { text: string }).text).toBe(
        'planning.repoStorage = "ask" (organization)'
      )
    } finally {
      await mcpClient.close()
      await server.close()
    }
  })

  it('returns toolError when project key cannot be resolved', async () => {
    const listProjectsFn = vi.fn(async () => ({
      data: { data: [] },
      error: null,
    }))

    const client = {
      projects: {
        list: listProjectsFn,
      },
      preferences: {
        list: vi.fn(),
      },
    } as unknown as ProjectsOperatorClient

    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    registerPreferenceTools(server, client, config)

    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(ct)

    try {
      const result = await mcpClient.callTool({
        name: 'preferences_resolve',
        arguments: { project: 'nonexistent' },
      })

      expect(result.isError).toBe(true)
      expect((result.content[0] as { text: string }).text).toContain(
        'projects/project-not-found'
      )
    } finally {
      await mcpClient.close()
      await server.close()
    }
  })

  it('returns toolError when client.preferences.list returns an error', async () => {
    const listPreferencesFn = vi.fn(async () => ({
      data: null,
      error: {
        code: 'auth/unauthorized',
        message: 'Not authorized to read preferences',
      },
    }))

    const client = {
      preferences: {
        list: listPreferencesFn,
      },
    } as unknown as ProjectsOperatorClient

    const server = new McpServer({ name: 'test-mcp', version: '1.0.0' })
    registerPreferenceTools(server, client, config)

    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(ct)

    try {
      const result = await mcpClient.callTool({
        name: 'preferences_resolve',
        arguments: {},
      })

      expect(result.isError).toBe(true)
      expect((result.content[0] as { text: string }).text).toContain(
        'auth/unauthorized'
      )
    } finally {
      await mcpClient.close()
      await server.close()
    }
  })
})
