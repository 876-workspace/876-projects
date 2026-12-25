import {
  mkdir,
  mkdtemp,
  readFile,
  stat,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  findHarnessPid,
  findLiveSessionByNativeRef,
  resolveParentSessionExecution,
  formatNativeRef,
  hasT3Ancestor,
  isT3ServeProcess,
  parseNativeRef,
  parseParentSession,
  processStartTime,
  readMachineId,
  readT3EnvThreadRef,
  registerPid,
  readPidEntry,
  removePidEntry,
  resolveAncestorEntry,
  resolveLineage,
  isLaunchedEnv,
  matchHarnessProcess,
  pidRegistryDir,
  type ProcessIO,
  type PidEntry,
} from './agent-lineage.js'
import { harnessCatalogKey } from './ai-catalog/seed/harnesses/harness-names.js'

const dirs: string[] = []
async function home() {
  const dir = await mkdtemp(join(tmpdir(), 'lineage-'))
  dirs.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})
function fakeProcess(name = 'codex', start = '123'): ProcessIO {
  return {
    platform: 'linux',
    exec: async () => '',
    readFile: async (path) => {
      if (path === '/proc/42/stat')
        return `42 (${name}) S 1 ${Array(17).fill('0').join(' ')} ${start}`
      if (path === '/proc/42/cmdline')
        return 'node\0/usr/lib/node_modules/@openai/codex/bin/codex.js\0exec'
      throw new Error('process gone')
    },
  }
}
function entry(): PidEntry {
  return {
    pid: 42,
    startTime: '123',
    harness: 'codex',
    nativeSessionId: 'native',
    nativeRef: 'codex:native',
    executionId: 'agex_parent',
    cwd: '/tmp',
    registeredAt: 1,
  }
}
describe('native lineage', () => {
  it('round trips references and rejects malformed identities', () => {
    const ref = {
      harness: 'claude-code' as const,
      nativeSessionId: 'uuid',
      agentId: 'agent',
    }
    expect(parseNativeRef(formatNativeRef(ref))).toEqual(ref)
    for (const bad of [
      'codex:',
      'unknown:id',
      'codex:id#',
      'codex:a b',
      'codex:id#x#y',
    ])
      expect(parseNativeRef(bad)).toBeNull()
    expect(parseParentSession('agex_parent')).toEqual({
      executionId: 'agex_parent',
    })
    expect(parseParentSession('codex:native')).toEqual({
      nativeRef: { harness: 'codex', nativeSessionId: 'native' },
    })
    expect(parseParentSession(undefined)).toBeNull()
    expect(parseParentSession('agex_')).toBeNull()
  })
  it.each(['codex', 'codex-bin-1.4.9', 'node'])(
    'finds %s including node-hosted package bins',
    async (name) => {
      expect(await findHarnessPid('codex', 42, fakeProcess(name))).toBe(42)
      expect(await findHarnessPid('opencode', 42, fakeProcess(name))).toBeNull()
    }
  )
  it('binds a Remote Control session to its own claude.exe, never the rc host', async () => {
    const cmd: Record<number, string> = {
      42: 'claude.exe\0--print\0--sdk-url\0x\0--session-id\0cse_1',
      43: 'claude\0--dangerously-skip-permissions\0rc',
    }
    const name: Record<number, string> = { 42: 'claude.exe', 43: 'claude' }
    const io: ProcessIO = {
      platform: 'linux',
      exec: async () => '',
      readFile: async (path) => {
        const pid = Number(/\/proc\/(\d+)\//.exec(path)?.[1])
        if (path.endsWith('/stat'))
          return `${pid} (${name[pid]}) S ${pid === 42 ? 43 : 1} ${Array(17).fill('0').join(' ')} 9`
        if (path.endsWith('/cmdline')) return cmd[pid]!
        throw new Error('gone')
      },
    }
    expect(await findHarnessPid('claude-code', 42, io)).toBe(42)
    expect(await findHarnessPid('claude-code', 43, io)).toBeNull()
  })
  it('writes private atomic entries and removes stale or deleted registrations', async () => {
    const dir = await home()
    await registerPid(dir, entry())
    expect(
      (await stat(join(pidRegistryDir(dir), '42.json'))).mode & 0o777
    ).toBe(0o600)
    expect(await readdir(pidRegistryDir(dir))).toEqual(['42.json'])
    expect(await readPidEntry(dir, 42, fakeProcess())).toEqual(entry())
    expect(await readPidEntry(dir, 42, fakeProcess('codex', '124'))).toBeNull()
    expect(await readdir(pidRegistryDir(dir))).toEqual([])
    await registerPid(dir, entry())
    await removePidEntry(dir, 42)
    expect(await readPidEntry(dir, 42, fakeProcess())).toBeNull()
  })
  it('resolves managed then env then ancestry and rejects self references', async () => {
    const dir = await home()
    await registerPid(dir, entry())
    const io = fakeProcess()
    expect(await resolveAncestorEntry(dir, { startPid: 42 }, io)).toEqual(
      entry()
    )
    expect(
      await resolveAncestorEntry(dir, { startPid: 42, excludePid: 42 }, io)
    ).toBeNull()
    const opts = {
      homeDir: dir,
      env: {
        PROJECTS_EXECUTION_ID: 'agex_managed',
        PROJECTS_PARENT_SESSION: 'codex:native',
        PROJECTS_BRIEF_ID: 'brief',
      },
    }
    expect(await resolveLineage(opts, io)).toEqual({
      kind: 'managed',
      executionId: 'agex_managed',
      briefId: 'brief',
    })
    expect(
      await resolveLineage(
        { ...opts, env: { PROJECTS_PARENT_SESSION: 'agex_parent' } },
        io
      )
    ).toEqual({
      kind: 'parent',
      parent: { executionId: 'agex_parent' },
      source: 'env',
    })
    expect(
      await resolveLineage(
        {
          ...opts,
          env: { PROJECTS_PARENT_SESSION: 'codex:native' },
          selfNativeRef: 'codex:native',
          selfHarnessPid: 42,
        },
        io
      )
    ).toEqual({ kind: 'none' })
  })
  it('ignores execution and parent variables inherited without a launch (PROJ-220)', async () => {
    const dir = await home()
    const io = fakeProcess()
    const inherited = {
      PROJECTS_EXECUTION_ID: 'agex_stale',
      PROJECTS_PARENT_SESSION: 'agex_stale_parent',
    }
    expect(isLaunchedEnv(inherited)).toBe(false)
    expect(await resolveLineage({ env: inherited, homeDir: dir }, io)).toEqual({
      kind: 'none',
    })
    expect(isLaunchedEnv({ ...inherited, PROJECTS_BRIEF_ID: 'b' })).toBe(true)
    expect(
      isLaunchedEnv({ ...inherited, PROJECTS_DELEGATION_TOKEN: 't' })
    ).toBe(true)
    expect(
      isLaunchedEnv({ ...inherited, PROJECTS_LAUNCHED_BY: 'eight76' })
    ).toBe(true)
    expect(isLaunchedEnv({ PROJECTS_LAUNCHED_BY: 'eight76' })).toBe(false)
  })
  it('ignores same-harness and resumed PROJECTS_PARENT_SESSION when not launcher-started', async () => {
    const dir = await home()
    const io = fakeProcess()
    // Resumed Claude Code session carrying the original session's ref stays a top-level root.
    expect(
      await resolveLineage(
        {
          homeDir: dir,
          env: { PROJECTS_PARENT_SESSION: 'claude-code:0384da93' },
          selfNativeRef: 'claude-code:2123c378',
          source: 'resume',
        },
        io
      )
    ).toEqual({ kind: 'none' })
    // Even without source=resume, a same-harness nativeRef without launcher env is ignored.
    expect(
      await resolveLineage(
        {
          homeDir: dir,
          env: { PROJECTS_PARENT_SESSION: 'claude-code:0384da93' },
          selfNativeRef: 'claude-code:2123c378',
          source: 'startup',
        },
        io
      )
    ).toEqual({ kind: 'none' })
    // Cross-harness manual delegation via PROJECTS_PARENT_SESSION still resolves.
    expect(
      await resolveLineage(
        {
          homeDir: dir,
          env: { PROJECTS_PARENT_SESSION: 'claude-code:0384da93' },
          selfNativeRef: 'codex:worker-1',
          source: 'startup',
        },
        io
      )
    ).toEqual({
      kind: 'parent',
      parent: {
        nativeRef: { harness: 'claude-code', nativeSessionId: '0384da93' },
      },
      source: 'env',
    })
    // An explicit Brief still attaches even on the same harness.
    expect(
      await resolveLineage(
        {
          homeDir: dir,
          env: {
            PROJECTS_PARENT_SESSION: 'claude-code:0384da93',
            PROJECTS_BRIEF_ID: 'impbrf_1',
          },
          selfNativeRef: 'claude-code:2123c378',
          source: 'startup',
        },
        io
      )
    ).toEqual({
      kind: 'parent',
      parent: {
        nativeRef: { harness: 'claude-code', nativeSessionId: '0384da93' },
      },
      briefId: 'impbrf_1',
      source: 'env',
    })
  })
  it('reads the live Linux process start time', async () => {
    if (process.platform === 'linux')
      expect(await processStartTime(process.pid)).toMatch(/^\d+$/)
  })
  it('reads valid machine ids, T3 env thread refs, and T3 server ancestry', async () => {
    const dir = await home()
    expect(await readMachineId(dir)).toBeNull()
    await mkdir(join(dir, '.876'), { recursive: true })
    await writeFile(join(dir, '.876', 'machine-id'), 'not-a-uuid\n')
    expect(await readMachineId(dir)).toBeNull()
    const uuid = '11111111-2222-3333-4444-555555555555'
    await writeFile(join(dir, '.876', 'machine-id'), `${uuid}\n`)
    expect(await readMachineId(dir)).toBe(uuid)

    expect(readT3EnvThreadRef({ T3_THREAD_ID: ' thr_a ' })).toBe('thr_a')
    expect(readT3EnvThreadRef({ T3CODE_THREAD_ID: 'thr_b' })).toBe('thr_b')
    expect(readT3EnvThreadRef({})).toBeUndefined()

    expect(isT3ServeProcess({ name: 't3', args: ['t3', 'serve'] })).toBe(true)
    expect(
      isT3ServeProcess({ name: 'node', args: ['node', '/usr/lib/t3.mjs'] })
    ).toBe(true)
    expect(
      isT3ServeProcess({
        name: 't3-resource-monitor',
        args: ['t3-resource-monitor'],
      })
    ).toBe(false)

    const procRoot = join(dir, 'proc')
    await mkdir(join(procRoot, '10'), { recursive: true })
    await mkdir(join(procRoot, '20'), { recursive: true })
    await writeFile(join(procRoot, '20', 'stat'), '20 (claude) S 10 0 0')
    await writeFile(join(procRoot, '20', 'cmdline'), 'claude\0')
    await writeFile(join(procRoot, '10', 'stat'), '10 (node) S 1 0 0')
    await writeFile(join(procRoot, '10', 'cmdline'), 'node\0/opt/t3.mjs\0')
    expect(await hasT3Ancestor(20, { root: procRoot, platform: 'linux' })).toBe(
      true
    )
    expect(await hasT3Ancestor(10, { root: procRoot, platform: 'linux' })).toBe(
      false
    )
  })
})

describe('resolveParentSessionExecution (PROJ-210)', () => {
  const state =
    (sessions: Record<string, unknown>) =>
    async (_home: string, nativeId: string) =>
      (sessions[nativeId] as never) ?? null

  it('resolves a Claude Code ref through the hook state binding', async () => {
    expect(
      await resolveParentSessionExecution('/h', 'claude-code:sess-1', {
        readSessionState: state({ 'sess-1': { sessionId: 'agex_orch' } }),
      })
    ).toBe('agex_orch')
    expect(
      await resolveParentSessionExecution('/h', 'claude-code:sess-1#agent-7', {
        readSessionState: state({
          'sess-1': {
            sessionId: 'agex_orch',
            children: { 'agent-7': 'agex_sub' },
          },
        }),
      })
    ).toBe('agex_sub')
  })

  it('skips an ended binding and falls back to the live lookup', async () => {
    const lookupNativeRef = async (ref: string) =>
      ref === 'claude-code:sess-1' ? 'agex_live' : null
    expect(
      await resolveParentSessionExecution('/h', 'claude-code:sess-1', {
        readSessionState: state({ 'sess-1': { sessionId: 'agex_old' } }),
        isLive: async () => false,
        lookupNativeRef,
      })
    ).toBe('agex_live')
  })

  it('resolves nothing for empty or unknown values', async () => {
    expect(await resolveParentSessionExecution('/h', undefined)).toBeNull()
    expect(await resolveParentSessionExecution('/h', 'nonsense')).toBeNull()
    expect(
      await resolveParentSessionExecution('/h', 'codex:t1', {
        readSessionState: state({}),
      })
    ).toBeNull()
  })

  it('finds the live session for a ref anywhere in a session tree', () => {
    type Node = {
      id: string
      nativeRef: string
      state: string
      endedAt: unknown
      children?: Node[]
    }
    const tree: Node[] = [
      {
        id: 'root',
        nativeRef: 'codex:x',
        state: 'active',
        endedAt: null,
        children: [
          {
            id: 'old',
            nativeRef: 'claude-code:s',
            state: 'ended',
            endedAt: 'x',
          },
          {
            id: 'live',
            nativeRef: 'claude-code:s',
            state: 'active',
            endedAt: null,
          },
        ],
      },
    ]
    expect(findLiveSessionByNativeRef(tree, 'claude-code:s')?.id).toBe('live')
    expect(findLiveSessionByNativeRef(tree, 'claude-code:none')).toBeNull()
  })
})

describe('harness from the environment', () => {
  it('builds the conversation ref only when the harness exports its session id', async () => {
    const { nativeRefFromEnv } = await import('./agent-lineage.js')
    expect(
      nativeRefFromEnv({ CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'abc' })
    ).toBe('claude-code:abc')
    expect(nativeRefFromEnv({ CODEX_THREAD_ID: 'thread-1' })).toBe(
      'codex:thread-1'
    )
    expect(nativeRefFromEnv({ CLAUDECODE: '1' })).toBeUndefined()
    expect(nativeRefFromEnv({ MUSE_SESSION_ID: 'm' })).toBeUndefined()
  })
})

describe('names of coding tools', () => {
  it.each([
    ['grok', [], 'grok'],
    ['kilo', [], 'kilo'],
    ['cline.exe', [], 'cline'],
    ['muse-bin', [], 'muse'],
    ['copilot', [], 'copilot'],
    [
      'node',
      ['node', '/usr/lib/node_modules/@openai/codex/bin/codex.js'],
      'codex',
    ],
    ['bash', ['bash'], null],
  ])('knows the process %s %j', (comm, args, harness) => {
    expect(matchHarnessProcess(comm, args)).toBe(harness)
  })

  it.each([
    ['claude', 'claude-code'],
    ['Claude Code', 'claude-code'],
    ['grok', 'grok-build'],
    ['Grok_Build', 'grok-build'],
    ['codex-mcp-client', 'codex-cli'],
    ['agy', 'antigravity'],
    ['kilo', 'kilo-code'],
    ['Some New Tool', 'some new tool'],
  ])('stores %s as %s', (name, key) => {
    expect(harnessCatalogKey(name)).toBe(key)
  })
})
