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

  it('allows planning and tracking tools without an implement grant or native binding', async () => {
    for (const key of [
      'CODEX_THREAD_ID',
      'CODEX_SESSION_ID',
      'CLAUDE_SESSION_ID',
      'CLAUDE_CODE_SESSION_ID',
      'MUSE_SESSION_ID',
    ])
      vi.stubEnv(key, '')
    for (const [tool, input] of [
      ['runs_create', { issue: mockIssue.id }],
      ['runs_update', { run: 'run_1' }],
      [
        'run_tasks_create',
        { issue: mockIssue.id, title: 'Ship lifecycle schema' },
      ],
      ['run_tasks_update', { run: 'run_1', task: 'tsk_1' }],
      ['run_steps_create', { run: 'run_1', kind: 'plan' }],
      ['run_steps_update', { step: 'stp_1', kind: 'implement' }],
      ['execution_create', { run: 'run_1', role: 'worker' }],
      ['execution_create', { run: 'run_1', role: 'verifier' }],
    ] as const) {
      const result = await authorizeWorkMutation(client, config, tool, input)
      expect(result).toBeNull()
    }
    expect(client.delivery.sessions.currentAuthorization).not.toHaveBeenCalled()
  })

  it('still validates semantic tasks on run_tasks_create', async () => {
    const result = await authorizeWorkMutation(
      client,
      config,
      'run_tasks_create',
      {
        issue: mockIssue.id,
        title: 'Phase 1',
      }
    )
    expect(result?.isError).toBe(true)
    expect(result && textOf(result)).toContain(
      'projects/task-structural-wrapper'
    )
  })

  it('explains the missing native binding and how to provide it on gated verification tools', async () => {
    for (const key of [
      'CODEX_THREAD_ID',
      'CODEX_SESSION_ID',
      'CLAUDE_SESSION_ID',
      'CLAUDE_CODE_SESSION_ID',
      'MUSE_SESSION_ID',
    ])
      vi.stubEnv(key, '')
    const result = await authorizeWorkMutation(
      client,
      config,
      'verification_create',
      {
        issue: mockIssue.id,
      }
    )
    expect(result && textOf(result)).toContain('CLAUDE_SESSION_ID')
    expect(result && textOf(result)).toContain('MCP agent session alone')
    expect(client.delivery.sessions.currentAuthorization).not.toHaveBeenCalled()
  })

  it.each([
    ['verification_create', { issue: mockIssue.id }],
    ['verification_update', { issue: mockIssue.id }],
    ['github_merge', { issue: mockIssue.id }],
    ['run_steps_create', { issue: mockIssue.id, kind: 'verify' }],
    ['run_steps_update', { issue: mockIssue.id, kind: 'integrate' }],
  ] as const)(
    'denies record-only %s before the handler writes',
    async (tool, input) => {
      const result = await authorizeWorkMutation(client, config, tool, input)
      expect(result?.isError).toBe(true)
      expect(result && textOf(result)).toContain(
        'projects/authorization-denied'
      )
    }
  )
  it('keeps two native sessions isolated on the same Issue for verification tools', async () => {
    const a = await authorizeWorkMutation(
      client,
      config,
      'verification_create',
      {
        issue: mockIssue.id,
      }
    )
    vi.stubEnv('CODEX_THREAD_ID', 'native-b')
    const b = await authorizeWorkMutation(
      client,
      config,
      'verification_create',
      {
        issue: mockIssue.id,
      }
    )
    expect(a?.isError).toBe(true)
    expect(b).toBeNull()
  })
  it('checks each Codex request permission instead of sharing host authority', async () => {
    const results = await Promise.all(
      ['native-a', 'native-b'].map((threadId) =>
        withWorkSession({ mcpReq: { _meta: { threadId } } }, () =>
          authorizeWorkMutation(client, config, 'verification_create', {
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
  it.each([
    ['verification_create', { run: 'missing' }],
    ['run_steps_create', { run: 'missing', kind: 'verify' }],
  ] as const)(
    'fails closed when %s cannot resolve the Run',
    async (tool, input) => {
      vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
        data: null,
        error: { code: 'projects/run-not-found', message: 'Missing Run.' },
      })
      const result = await authorizeWorkMutation(client, config, tool, input)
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
