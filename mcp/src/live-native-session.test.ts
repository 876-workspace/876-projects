import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  pidRegistryDir,
  readPidEntry,
  registerPid,
  resolveAncestorEntry,
  type PidEntry,
  type ProcessIO,
} from '@876/projects/agent-lineage'
import { writeState } from '@876/projects/agent-session-state'
import {
  adoptPidSession,
  getCurrentSession,
  isOwnedChildSession,
  registerOwnedChildSession,
  setCurrentPidEntry,
  setCurrentSession,
} from './agent-session-tools.js'
import type { Config } from './config.js'
import { config, createClient } from './handlers.test-fixtures.js'
import { defaultProcessIO } from './client-identity.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'
import {
  guidanceSessionKey,
  nativeWorkSessionKey,
  resetNativeSession,
  withLiveWorkSession,
} from './work-session.js'

const CLAUDE_PID = 4100
const SERVER_PARENT = 4200
const START = '999'

/** A shell (4200) under Claude Code (4100), as the MCP server's ancestors. */
const io: ProcessIO = {
  platform: 'linux',
  exec: async () => '',
  readFile: async (path) => {
    const stat = (pid: number, name: string, parent: number, start: string) =>
      `${pid} (${name}) S ${parent} ${Array(17).fill('0').join(' ')} ${start}`
    if (path === `/proc/${SERVER_PARENT}/stat`)
      return stat(SERVER_PARENT, 'sh', CLAUDE_PID, '1000')
    if (path === `/proc/${CLAUDE_PID}/stat`)
      return stat(CLAUDE_PID, 'claude', 1, START)
    if (path === `/proc/${CLAUDE_PID}/cmdline`)
      return 'claude\0--model\0model-at-start'
    throw new Error('ENOENT')
  },
}

let home: string

const writeEntry = (nativeSessionId: string, change: Partial<PidEntry> = {}) =>
  registerPid(home, {
    pid: CLAUDE_PID,
    startTime: START,
    harness: 'claude-code',
    nativeSessionId,
    nativeRef: `claude-code:${nativeSessionId}`,
    executionId: null,
    cwd: home,
    registeredAt: 1,
    ...change,
  })

const claudeRequest = (meta?: Record<string, unknown>) => ({
  mcpReq: {
    ...(meta ? { _meta: meta } : {}),
    envelope: {
      'io.modelcontextprotocol/clientInfo': { name: 'claude-code' },
    },
  },
})

const keys = (
  overrides: Partial<Config> = {},
  extra: unknown = claudeRequest()
) =>
  withLiveWorkSession(
    extra,
    async () => ({
      native: nativeWorkSessionKey(),
      guidance: guidanceSessionKey(),
    }),
    { ...config, ...overrides }
  )

const nativeKey = async (overrides?: Partial<Config>, extra?: unknown) =>
  (await keys(overrides, extra)).native

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'mcp-live-native-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'first')
  resetNativeSession({ homeDir: home, io, startPid: SERVER_PARENT })
  setCurrentSession()
  setCurrentPidEntry(null, home)
  // Identity discovery must not walk the host's process tree either.
  vi.spyOn(defaultProcessIO, 'readFile').mockRejectedValue(new Error('ENOENT'))
  vi.spyOn(defaultProcessIO, 'exec').mockRejectedValue(new Error('no ps'))
})

afterEach(() => {
  resetNativeSession()
  setCurrentSession()
  setCurrentPidEntry(null)
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  rmSync(home, { recursive: true, force: true })
})

describe('live conversation id', () => {
  it('picks up a pid entry written and changed between calls', async () => {
    expect(await nativeKey()).toBe('first')
    await writeEntry('second')
    expect(await keys()).toEqual({
      native: 'second',
      guidance: `${config.organizationId}:second`,
    })
    await writeEntry('third')
    expect(await nativeKey()).toBe('third')
    // Outside a request the last reading still applies.
    expect(nativeWorkSessionKey()).toBe('third')
  })

  it('uses the entry when the environment names no conversation', async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', undefined)
    await writeEntry('second')
    expect(await nativeKey()).toBe('second')
  })

  it('keeps the request thread', async () => {
    await writeEntry('second')
    expect(await nativeKey({}, claudeRequest({ threadId: 'thread' }))).toBe(
      'thread'
    )
  })

  it.each(['CODEX_THREAD_ID', 'CODEX_SESSION_ID'])(
    'keeps the id from %s',
    async (name) => {
      vi.stubEnv(name, 'codex-id')
      await writeEntry('second')
      expect(await nativeKey()).toBe('codex-id')
    }
  )

  it('keeps the id from the Muse variable', async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', undefined)
    vi.stubEnv('MUSE_SESSION_ID', 'muse-id')
    await writeEntry('second')
    expect(await nativeKey()).toBe('muse-id')
  })

  it.each([
    'PROJECTS_EXECUTION_ID',
    'PROJECTS_CALLER_EXECUTION_ID',
    'PROJECTS_DELEGATION_TOKEN',
  ])('keeps the environment id when %s is set', async (name) => {
    vi.stubEnv(name, 'bound')
    await writeEntry('second')
    expect(await nativeKey()).toBe('first')
  })

  it('keeps the environment id for a bound principal', async () => {
    await writeEntry('second')
    expect(
      await nativeKey({
        principal: {
          role: 'worker',
          grant: { executionId: 'child' },
          capabilities: null,
          expiresAt: 9999999999,
        },
      })
    ).toBe('first')
  })

  it('keeps the environment id for another harness', async () => {
    await writeEntry('second')
    expect(
      await nativeKey(
        {},
        {
          mcpReq: {
            envelope: {
              'io.modelcontextprotocol/clientInfo': { name: 'Codex CLI' },
            },
          },
        }
      )
    ).toBe('first')
  })

  it.each([
    ['missing', async () => {}],
    [
      'unreadable',
      async () => {
        mkdirSync(join(pidRegistryDir(home), `${CLAUDE_PID}.json`), {
          recursive: true,
        })
      },
    ],
    ['stale', () => writeEntry('second', { startTime: '1' })],
    [
      'for another harness',
      () =>
        writeEntry('second', {
          harness: 'codex',
          nativeRef: 'codex:second',
        }),
    ],
    ['a placeholder', () => writeEntry('agex_placeholder')],
  ])('keeps the environment id when the entry is %s', async (_, arrange) => {
    await arrange()
    expect(await nativeKey()).toBe('first')
  })

  it('drops the cached session and its caches on change and adopts the new one', async () => {
    await writeState(home, 'second', {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: 'agex_second',
    })
    await writeEntry('first')
    await nativeKey()
    setCurrentSession('agex_first')
    registerOwnedChildSession(config.organizationId, 'agex_first', 'agex_kid')
    await nativeKey()
    expect(getCurrentSession()).toBe('agex_first')

    await writeEntry('second')
    await nativeKey()
    expect(getCurrentSession()).toBe('agex_second')
    expect(
      isOwnedChildSession(config.organizationId, 'agex_first', 'agex_kid')
    ).toBe(false)
  })

  it('leaves no current session when the new conversation has none yet', async () => {
    setCurrentSession('agex_first')
    await writeEntry('second')
    await nativeKey()
    expect(getCurrentSession()).toBeUndefined()
  })

  it('moves the session the hook opened for the new conversation on session.start', async () => {
    vi.stubEnv('PROJECTS_PROJECT_ID', 'prj_inventory')
    await writeState(home, 'first', {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: 'agex_first',
      model: 'model-first',
    })
    await writeState(home, 'second', {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: 'agex_second',
      model: 'model-second',
    })
    await writeEntry('first', { executionId: 'agex_first' })

    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.executions.notices, 'list').mockResolvedValue({
      data: { object: 'list', data: [] },
      error: null,
    } as never)
    const session = {
      id: 'agex_second',
      runId: 'run_standing',
      issueKey: 'PRJ-1',
      issueId: 'iss_1',
      stage: 'planning',
      state: 'active',
      outcome: null,
      unplanned: true,
      briefId: null,
      parentId: null,
      nativeRef: 'claude-code:second',
    }
    const retrieve = vi
      .spyOn(operator.agentSessions, 'retrieve')
      .mockResolvedValue({ data: session, error: null } as never)
    const start = vi.spyOn(operator.agentSessions, 'start').mockResolvedValue({
      data: { session, url: 'https://example.test/agents' },
      error: null,
    } as never)
    vi.spyOn(operator.agentSessions, 'update').mockResolvedValue({
      data: session,
      error: null,
    } as never)
    const end = vi.spyOn(operator.agentSessions, 'end')
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      config,
      operator
    )
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await server.connect(serverSide)
    const client = new Client({ name: 'claude-code', version: '1' })
    await client.connect(clientSide)
    try {
      setCurrentSession('agex_first')
      await writeEntry('second', { executionId: 'agex_second' })

      const result = await callOperation(registry, 'session.start', {
        title: 'Next work',
        issue: 'PRJ-1',
        role: 'orchestrator',
      })

      expect(result.isError).toBeFalsy()
      expect(retrieve).toHaveBeenCalledWith(
        config.organizationId,
        'agex_second'
      )
      expect(retrieve).not.toHaveBeenCalledWith(
        config.organizationId,
        'agex_first'
      )
      // One start on the hook's own native ref: the server moves that session.
      expect(start).toHaveBeenCalledTimes(1)
      expect(start.mock.calls[0]![1]).toMatchObject({
        nativeRef: 'claude-code:second',
        issueKey: 'PRJ-1',
        pid: CLAUDE_PID,
        pidStartTime: START,
        identity: { model: 'model-second' },
      })
      expect(start.mock.calls[0]![1]).not.toHaveProperty('parent')
      expect(getCurrentSession()).toBe('agex_second')
      expect(end).not.toHaveBeenCalled()
    } finally {
      await client.close()
      await server.close()
    }
  })
})

/**
 * Seen with `claude remote-control --spawn same-dir`: one server (300) runs
 * chat A (400) and chat B (410) of the native installer, and these tools run
 * under chat B. An earlier version registered the server as chat A.
 */
describe('tools of one of two chats under a shared server', () => {
  const SERVER = 300
  const CHAT_A = 400
  const CHAT_B = 410
  const VERSION = '/home/u/.local/share/claude/versions/2.1.358'
  const tree: Record<number, [number, string, string[]]> = {
    [SERVER]: [1, 'claude', ['claude', 'remote-control', '--name', 'box']],
    [CHAT_A]: [SERVER, '2.1.358', [VERSION, '--print', '--sdk-url', 'a']],
    [CHAT_B]: [SERVER, '2.1.358', [VERSION, '--print', '--sdk-url', 'b']],
    [process.pid]: [CHAT_B, 'node', ['node', 'dist/index.js']],
  }
  const readTree: ProcessIO['readFile'] = async (path) => {
    const [, pid, file] = /^\/proc\/(\d+)\/(stat|cmdline)$/.exec(path) ?? []
    const found = tree[Number(pid)]
    if (!found) throw new Error('ENOENT')
    const [parent, name, args] = found
    return file === 'cmdline'
      ? args.join('\0')
      : `${pid} (${name}) S ${parent} ${Array(17).fill('0').join(' ')} ${START}`
  }
  const treeIO: ProcessIO = {
    platform: 'linux',
    exec: async () => '',
    readFile: readTree,
  }
  const entryFile = (pid: number) => join(pidRegistryDir(home), `${pid}.json`)
  const stateOf = (chat: string) =>
    writeState(home, chat, {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: `agex_${chat}`,
    })
  const initialize = () =>
    adoptPidSession(
      'claude-code',
      process.env,
      home,
      treeIO,
      process.pid,
      config.organizationId
    )

  beforeEach(async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'b')
    vi.mocked(defaultProcessIO.readFile).mockImplementation(readTree)
    resetNativeSession({ homeDir: home, io: treeIO, startPid: process.pid })
    await stateOf('a')
    await writeEntry('a', { pid: SERVER, executionId: 'agex_a' })
  })

  it('act as the session of their own chat and remove the entry of the server', async () => {
    await stateOf('b')
    await initialize()
    expect(getCurrentSession()).toBe('agex_b')
    // Nothing of chat B reads the server's entry any more; a walk up does.
    await resolveAncestorEntry(home, { startPid: CHAT_B }, treeIO)
    expect(existsSync(entryFile(SERVER))).toBe(false)
  })

  it('follow their own entry after /clear', async () => {
    await stateOf('b')
    await stateOf('b2')
    await writeEntry('b2', { pid: CHAT_B })
    await initialize()
    expect(getCurrentSession()).toBe('agex_b2')
  })

  it('have no session before the chat starts one, and never end another', async () => {
    await initialize()
    expect(getCurrentSession()).toBeUndefined()

    const { client: operator } = createClient()
    const session = {
      id: 'agex_b',
      runId: 'run_b',
      issueKey: 'PRJ-2',
      issueId: 'iss_2',
      state: 'active',
      parentId: null,
      nativeRef: 'claude-code:b',
    }
    const start = vi.spyOn(operator.agentSessions, 'start').mockResolvedValue({
      data: { session, url: 'https://example.test/agents' },
      error: null,
    } as never)
    vi.spyOn(operator.agentSessions, 'update').mockResolvedValue({
      data: session,
      error: null,
    } as never)
    const end = vi.spyOn(operator.agentSessions, 'end')
    const { server, registry } = buildProjectsMcpServerWithRegistry(
      config,
      operator
    )
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await server.connect(serverSide)
    const client = new Client({ name: 'claude-code', version: '1' })
    await client.connect(clientSide)
    try {
      const ended = await callOperation(registry, 'session.end', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(ended.isError).toBe(true)
      expect(end).not.toHaveBeenCalled()

      const started = await callOperation(registry, 'session.start', {
        title: 'Work of chat B',
        issue: 'PRJ-2',
      })
      expect(started.isError).toBeFalsy()
      expect(start.mock.calls[0]![1]).toMatchObject({
        nativeRef: 'claude-code:b',
        issueKey: 'PRJ-2',
        pid: CHAT_B,
      })
      expect(getCurrentSession()).toBe('agex_b')
      expect((await readPidEntry(home, CHAT_B, treeIO))?.executionId).toBe(
        'agex_b'
      )
      expect(await readPidEntry(home, SERVER, treeIO)).toBeNull()
    } finally {
      await client.close()
      await server.close()
    }
  })
})
