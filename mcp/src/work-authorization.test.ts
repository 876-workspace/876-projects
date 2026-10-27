import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizeWorkMutation } from './work-authorization.js'
import { nativeWorkSessionKey, withWorkSession } from './work-session.js'
import {
  config,
  createClient,
  mockIssue,
  textOf,
} from './handlers.test-fixtures.js'
import {
  harnessSessionSchema,
  sessionAuthorizationSchema,
} from '@876/projects/contracts'

function session() {
  const nativeId = nativeWorkSessionKey() ?? 'native-a'
  return harnessSessionSchema.parse({
    object: 'projects.harness-session',
    id: `session-${nativeId}`,
    tenantId: 'tnt_123',
    projectId: mockIssue.projectId,
    repositoryId: null,
    userId: null,
    harnessKey: null,
    harnessVersion: null,
    clientName: '876-projects-mcp',
    clientVersion: null,
    externalSessionId: nativeId,
    sourceRef: `work-authorization:${nativeId}:${mockIssue.projectId}`,
    parentSessionId: null,
    status: 'active',
    startedAt: 1000,
    endedAt: null,
    lastSeenAt: 1000,
    metadata: null,
    createdAt: 1000,
    updatedAt: 1000,
  })
}

describe('production work mutation authorization', () => {
  const { client } = createClient()
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubEnv('CODEX_THREAD_ID', 'native-a')
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    vi.spyOn(client.delivery.sessions, 'createOrResume').mockImplementation(
      async () => ({ data: session(), error: null })
    )
    vi.spyOn(
      client.delivery.sessions,
      'currentAuthorization'
    ).mockImplementation(async (_org, sessionId, issueId) => ({
      data: sessionAuthorizationSchema.parse({
        object: 'session-authorization',
        sessionId,
        issueId,
        events: [],
        permission: {
          authorizedActions:
            sessionId === 'session-native-b' ? ['implement'] : ['record'],
          prohibitions: [],
        },
      }),
      error: null,
    }))
  })
  afterEach(() => vi.unstubAllEnvs())

  it('explains the missing native binding and how to provide it', async () => {
    for (const key of [
      'CODEX_THREAD_ID',
      'CODEX_SESSION_ID',
      'CLAUDE_SESSION_ID',
      'CLAUDE_CODE_SESSION_ID',
      'MUSE_SESSION_ID',
    ])
      vi.stubEnv(key, '')
    const result = await authorizeWorkMutation(client, config, 'runs_create', {
      issue: mockIssue.id,
    })
    expect(result && textOf(result)).toContain('CLAUDE_SESSION_ID')
    expect(result && textOf(result)).toContain('MCP agent session alone')
    expect(client.delivery.sessions.currentAuthorization).not.toHaveBeenCalled()
  })

  it.each(['run_tasks_create', 'runs_create'])(
    'denies record-only %s before the handler writes',
    async (tool) => {
      const result = await authorizeWorkMutation(client, config, tool, {
        issue: mockIssue.id,
      })
      expect(result?.isError).toBe(true)
      expect(result && textOf(result)).toContain(
        'projects/authorization-denied'
      )
    }
  )
  it('keeps two native sessions isolated on the same Issue', async () => {
    const a = await authorizeWorkMutation(client, config, 'run_tasks_create', {
      issue: mockIssue.id,
    })
    vi.stubEnv('CODEX_THREAD_ID', 'native-b')
    const b = await authorizeWorkMutation(client, config, 'run_tasks_create', {
      issue: mockIssue.id,
    })
    expect(a?.isError).toBe(true)
    expect(b).toBeNull()
  })
  it('checks each Codex request permission instead of sharing host authority', async () => {
    const results = await Promise.all(
      ['native-a', 'native-b'].map((threadId) =>
        withWorkSession({ mcpReq: { _meta: { threadId } } }, () =>
          authorizeWorkMutation(client, config, 'run_tasks_create', {
            issue: mockIssue.id,
          })
        )
      )
    )
    expect(results[0]?.isError).toBe(true)
    expect(results[1]).toBeNull()
    expect(client.delivery.sessions.currentAuthorization).toHaveBeenCalledWith(
      config.organizationId,
      'session-native-b',
      mockIssue.id
    )
  })
  it.each(['run_steps_create', 'execution_create'])(
    'fails closed when %s cannot resolve the Run',
    async (tool) => {
      vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
        data: null,
        error: { code: 'projects/run-not-found', message: 'Missing Run.' },
      })
      const result = await authorizeWorkMutation(client, config, tool, {
        run: 'missing',
      })
      expect(result && textOf(result)).toContain(
        'projects/authorization-context-unavailable'
      )
      expect(client.delivery.sessions.createOrResume).not.toHaveBeenCalled()
      expect(
        client.delivery.sessions.currentAuthorization
      ).not.toHaveBeenCalled()
    }
  )
})
