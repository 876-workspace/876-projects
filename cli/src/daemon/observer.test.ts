import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  accountInstance,
  descendants,
  harnessOf,
  hasT3Ancestor,
  isMcpServerProcess,
  isT3ServeProcess,
  liveProcessGroup,
  observe,
  observedSignature,
  ProcessObserver,
  protectedReason,
  readExecutionMatches,
  readProcfs,
  readPs,
  type ProcessTable,
} from './observer.js'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), '876-observer-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A /proc entry in the layout proc(5) documents. */
async function fakeProcess(input: {
  pid: number
  ppid: number
  name: string
  args: string[]
  start?: number
  utime?: number
  rssPages?: number
  state?: string
  cwd?: string
  environ?: Record<string, string>
}) {
  const dir = join(root, String(input.pid))
  await mkdir(dir, { recursive: true })
  const fields = Array.from({ length: 50 }, () => '0')
  fields[0] = input.state ?? 'S'
  fields[1] = String(input.ppid)
  fields[11] = String(input.utime ?? 0)
  fields[19] = String(input.start ?? 1000)
  fields[21] = String(input.rssPages ?? 100)
  await writeFile(
    join(dir, 'stat'),
    `${input.pid} (${input.name}) ${fields.join(' ')}`
  )
  await writeFile(join(dir, 'cmdline'), `${input.args.join('\0')}\0`)
  await writeFile(
    join(dir, 'environ'),
    Object.entries(input.environ ?? {})
      .map(([key, value]) => `${key}=${value}\0`)
      .join('')
  )
  if (input.cwd) await symlink(input.cwd, join(dir, 'cwd'))
}

const home = '/home/dev'

describe('harness matching', () => {
  it('knows each harness by executable or by the script an interpreter runs', () => {
    expect(harnessOf('claude', ['claude', '-p'])).toBe('claude')
    expect(harnessOf('node', ['node', '/x/bin/codex.js', 'exec'])).toBe('codex')
    expect(harnessOf('agy', ['agy', '--acp'])).toBe('agy')
    expect(harnessOf('opencode', ['opencode', 'run'])).toBe('opencode')
    expect(harnessOf('node', ['node', '/x/cline', '--version'])).toBe('cline')
    expect(harnessOf('gemini', ['gemini'])).toBe('gemini')
    expect(harnessOf('python3', ['python3', '-m', 'aider'])).toBe('aider')
    expect(harnessOf('python3', ['python3', '/x/aider'])).toBe('aider')
    expect(harnessOf('bash', ['bash', '-c', 'claude'])).toBeNull()
    expect(harnessOf('node', ['node', '/x/server.js'])).toBeNull()
  })
})

describe('account attribution', () => {
  it('uses the config directory a harness runs under, relative to home', () => {
    expect(
      accountInstance(
        'claude',
        { CLAUDE_CONFIG_DIR: '/home/dev/.claude-account2' },
        home
      )
    ).toBe('~/.claude-account2')
    expect(accountInstance('claude', { HOME: home }, home)).toBe('~/.claude')
    expect(accountInstance('codex', { CODEX_HOME: '/srv/codex-b' }, home)).toBe(
      '/srv/codex-b'
    )
    expect(accountInstance('agy', { HOME: '/home/dev/agy2-home' }, home)).toBe(
      '~/agy2-home/.gemini'
    )
    expect(accountInstance('grok', { GROK_HOME: '/srv/grok-b' }, home)).toBe(
      '/srv/grok-b'
    )
    expect(accountInstance('grok', { HOME: home }, home)).toBe('~/.grok')
  })
})

describe('protected list', () => {
  const name = (value: string, args: string[] = [value]) => ({
    name: value,
    args,
  })
  it.each([
    [name('t3'), [], 'T3 server'],
    [name('t3-resource-monitor'), [], 'T3 server'],
    [name('node', ['node', '/opt/t3/t3.js']), [], 'T3 server'],
    [name('cloudflared'), [], 'cloudflared'],
    [name('code-server'), [], 'VS Code or code-server'],
    [
      name('node', ['node', '/home/dev/.vscode-server/bin/x/out/server.js']),
      [],
      'VS Code agent host',
    ],
    [name('sshd'), [], 'sshd'],
    [name('systemd'), [], 'systemd'],
    [name('systemd-logind'), [], 'systemd'],
    [name('node', ['node', '/opt/eight76/daemon.js']), [], '876 daemon'],
    [name('codex', ['codex', 'app-server']), [], 'Codex app-server'],
    [
      name('opencode', ['opencode', 'serve', '--port', '4000']),
      [],
      'opencode serve',
    ],
    [
      name('claude'),
      [{ name: 'bash' }, { name: 'tmux: server' }],
      'attached terminal session',
    ],
    [name('claude'), [{ name: 'bash' }, { name: 'code' }], 'VS Code terminal'],
  ])('protects %j', (process, parents, reason) => {
    expect(protectedReason(process, parents)).toBe(reason)
  })

  it('leaves an ordinary harness process unprotected', () => {
    expect(
      protectedReason({ name: 'claude', args: ['claude', '-p'] }, [
        { name: 'sh' },
        { name: 'node' },
      ])
    ).toBeNull()
    expect(
      protectedReason({ name: 'codex', args: ['codex', 'exec'] }, [])
    ).toBeNull()
    expect(
      protectedReason({ name: 'opencode', args: ['opencode', 'run'] }, [])
    ).toBeNull()
  })
})

describe('/proc scan', () => {
  it('reports each harness process with pid, start time, parents, cwd, memory and account', async () => {
    await mkdir(join(root, 'cwd-target'), { recursive: true })
    await writeFile(join(root, 'uptime'), '5000.00 100.00')
    await fakeProcess({
      pid: 1,
      ppid: 0,
      name: 'systemd',
      args: ['/sbin/init'],
    })
    await fakeProcess({
      pid: 20,
      ppid: 1,
      name: 'tmux: server',
      args: ['tmux: server'],
    })
    await fakeProcess({ pid: 30, ppid: 20, name: 'bash', args: ['bash'] })
    await fakeProcess({
      pid: 40,
      ppid: 30,
      name: 'claude',
      args: ['claude', '--model', 'sonnet'],
      start: 123456,
      utime: 500,
      rssPages: 1000,
      cwd: join(root, 'cwd-target'),
      environ: {
        CLAUDE_CONFIG_DIR: '/home/dev/.claude-account2',
        HOME: home,
        PROJECTS_EXECUTION_ID: 'exe_9',
        ANTHROPIC_API_KEY: 'sk-synthetic-never-read',
      },
    })
    await fakeProcess({ pid: 50, ppid: 1, name: 'bash', args: ['bash'] })
    await fakeProcess({
      pid: 60,
      ppid: 1,
      name: 'codex',
      args: ['codex', 'app-server'],
      state: 'S',
    })
    await fakeProcess({
      pid: 70,
      ppid: 1,
      name: 'codex',
      args: ['codex', 'exec'],
      state: 'Z',
    })

    const table = await readProcfs(root)
    expect(table.get(40)?.env).toEqual({
      CLAUDE_CONFIG_DIR: '/home/dev/.claude-account2',
      HOME: home,
      PROJECTS_EXECUTION_ID: 'exe_9',
    })
    expect(table.has(70)).toBe(false)

    const { processes } = observe(table, {
      homeDir: home,
      platform: 'linux',
      now: 0,
    })
    expect(processes.map((process) => process.pid)).toEqual([40, 60])
    expect(processes[0]).toMatchObject({
      pid: 40,
      startTime: '123456',
      harness: 'claude',
      parents: [
        { pid: 30, name: 'bash' },
        { pid: 20, name: 'tmux: server' },
        { pid: 1, name: 'systemd' },
      ],
      cwd: join(root, 'cwd-target'),
      rssBytes: 1000 * 4096,
      account: '~/.claude-account2',
      executionId: 'exe_9',
      protected: true,
      protectedReason: 'attached terminal session',
    })
    expect(processes[0]!.cpuPercent).toBeGreaterThan(0)
    expect(processes[1]).toMatchObject({
      pid: 60,
      harness: 'codex',
      protected: true,
      protectedReason: 'Codex app-server',
    })
    expect(JSON.stringify(processes)).not.toContain('sk-synthetic-never-read')
  })

  it('does not report a helper a harness started for itself as another agent', () => {
    const table: ProcessTable = new Map()
    const proc = (pid: number, ppid: number, name: string) =>
      table.set(pid, {
        pid,
        ppid,
        startTime: String(pid),
        name,
        args: [name],
        cpuSeconds: null,
        cpuPercent: null,
        rssBytes: null,
        elapsedSeconds: null,
        cwd: null,
        env: {},
      })
    proc(1, 0, 'init')
    proc(2, 1, 'claude')
    proc(3, 2, 'claude')
    expect(
      observe(table, { homeDir: home, platform: 'linux' }).processes.map(
        (process) => process.pid
      )
    ).toEqual([2])
  })

  it('links an unregistered process through the session registry', async () => {
    await fakeProcess({
      pid: 8,
      ppid: 1,
      name: 'claude',
      args: ['claude'],
      start: 77,
    })
    await writeFile(join(root, 'uptime'), '1.0 1.0')
    const { processes } = observe(await readProcfs(root), {
      homeDir: home,
      platform: 'linux',
      links: {
        executionOf: (pid, startTime) =>
          pid === 8 && startTime === '77' ? 'exe_linked' : null,
      },
    })
    expect(processes[0]?.executionId).toBe('exe_linked')
    const unlinked = observe(await readProcfs(root), {
      homeDir: home,
      platform: 'linux',
      links: { executionOf: () => null },
    })
    expect(unlinked.processes[0]?.executionId).toBeNull()
  })

  it('finds the live children of a process', () => {
    const table: ProcessTable = new Map()
    for (const [pid, ppid] of [
      [10, 1],
      [11, 10],
      [12, 11],
      [13, 1],
    ] as const)
      table.set(pid, {
        pid,
        ppid,
        startTime: '1',
        name: 'x',
        args: [],
        cpuSeconds: null,
        cpuPercent: null,
        rssBytes: null,
        elapsedSeconds: null,
        cwd: null,
        env: {},
      })
    expect(
      descendants(table, 10)
        .map((process) => process.pid)
        .sort()
    ).toEqual([11, 12])
    expect(descendants(table, 13)).toEqual([])
  })
})

describe('ps scan (macOS)', () => {
  it('reports harness and pid without environment attribution', async () => {
    const table = await readPs(async () =>
      [
        '  100     1  0.5  20480 Fri Nov 14 10:11:12 2026 /usr/local/bin/claude -p hello',
        '  200   100  0.0   1024 Fri Nov 14 10:11:13 2026 /bin/zsh',
        'garbage',
      ].join('\n')
    )
    const { processes } = observe(table, {
      homeDir: home,
      platform: 'darwin',
    })
    expect(processes).toHaveLength(1)
    expect(processes[0]).toMatchObject({
      pid: 100,
      harness: 'claude',
      cpuPercent: 0.5,
      rssBytes: 20480 * 1024,
      account: null,
      cwd: null,
    })
  })
})

describe('sending only changes', () => {
  it('reports a changed set once and again only when something meaningful moves', async () => {
    await writeFile(join(root, 'uptime'), '9999.0 1.0')
    await fakeProcess({
      pid: 5,
      ppid: 1,
      name: 'claude',
      args: ['claude'],
      utime: 0,
    })
    const observer = new ProcessObserver({
      homeDir: home,
      platform: 'linux',
      read: () => readProcfs(root),
      now: () => 0,
    })
    const first = await observer.scan()
    expect(first.changed).toBe(true)
    observer.sentSet(first.processes)
    expect((await observer.scan()).changed).toBe(false)

    await fakeProcess({
      pid: 6,
      ppid: 1,
      name: 'opencode',
      args: ['opencode', 'run'],
    })
    const grown = await observer.scan()
    expect(grown.changed).toBe(true)
    expect(grown.processes.map((process) => process.pid)).toEqual([5, 6])
    observer.sentSet(grown.processes)

    await rm(join(root, '6'), { recursive: true })
    expect((await observer.scan()).changed).toBe(true)
  })
})

describe('scan and stop callbacks', () => {
  it('reads PROJECTS_LIVE_CAPTURE in /proc env and invokes onScan and onStop hooks', async () => {
    await writeFile(join(root, 'uptime'), '9999.0 1.0')
    await fakeProcess({
      pid: 55,
      ppid: 1,
      name: 'claude',
      args: ['claude'],
      environ: {
        PROJECTS_LIVE_CAPTURE: 'lifecycle',
        CLAUDE_CONFIG_DIR: join(home, 'claude-custom'),
      },
    })
    const seenScans: number[] = []
    let stoppedCount = 0

    const observer = new ProcessObserver({
      homeDir: home,
      platform: 'linux',
      read: () => readProcfs(root),
      now: () => 0,
      onScan: ({ table, processes }) => {
        expect(table.get(55)?.env.PROJECTS_LIVE_CAPTURE).toBe('lifecycle')
        seenScans.push(processes.length)
      },
      onStop: () => {
        stoppedCount += 1
      },
    })

    await observer.scan()
    expect(seenScans).toEqual([1])
    await observer.stop()
    expect(stoppedCount).toBe(1)
  })
})

it('shows each chat of a remote-control server of the native installer', async () => {
  const version = '/home/u/.local/share/claude/versions/2.1.358'
  await writeFile(join(root, 'uptime'), '100.0 1.0')
  await fakeProcess({
    pid: 300,
    ppid: 1,
    name: 'claude',
    args: ['claude', '--model', 'opus', 'remote-control'],
  })
  for (const pid of [400, 410])
    await fakeProcess({
      pid,
      ppid: 300,
      name: '2.1.358',
      args: [version, '--print', '--sdk-url', 'x'],
    })
  await fakeProcess({
    pid: 500,
    ppid: 1,
    name: '2.1.358',
    args: ['/opt/other/versions/2.1.358'],
  })
  const { processes } = observe(await readProcfs(root), {
    homeDir: '/home/tester',
    platform: 'linux',
  })
  expect(processes.map((proc) => [proc.pid, proc.harness])).toEqual([
    [300, 'claude'],
    [400, 'claude'],
    [410, 'claude'],
  ])
})

describe('T3 thread attribution and wrapper aliases', () => {

  it('attributes T3 threads via env, links, or T3 serve parent without protecting child provider processes', async () => {
    await writeFile(join(root, 'uptime'), '100.0 1.0')
    await fakeProcess({
      pid: 10,
      ppid: 1,
      name: 't3',
      args: ['t3', 'serve'],
    })
    await fakeProcess({
      pid: 11,
      ppid: 10,
      name: 'claude',
      args: ['claude', '-p', 'task'],
      start: 200,
      environ: { T3_THREAD_ID: 'thr_env' },
    })
    await fakeProcess({
      pid: 12,
      ppid: 10,
      name: 'codex',
      args: ['codex'],
      start: 201,
    })
    await fakeProcess({
      pid: 13,
      ppid: 1,
      name: 't3-resource-mon',
      args: ['t3-resource-monitor'],
    })
    await fakeProcess({
      pid: 14,
      ppid: 13,
      name: 'claude2',
      args: ['claude2'],
      start: 202,
      environ: { T3CODE_THREAD_ID: 'thr_code_env' },
    })
    await fakeProcess({
      pid: 15,
      ppid: 1,
      name: 'bash',
      args: ['bash', '-c', 'cd /tmp/t3'],
    })

    expect(isT3ServeProcess({ name: 't3', args: ['t3', 'serve'] })).toBe(true)
    expect(
      isT3ServeProcess({ name: 'node', args: ['node', '/usr/lib/t3.mjs'] })
    ).toBe(true)
    expect(
      isT3ServeProcess({
        name: 't3-resource-mon',
        args: ['t3-resource-monitor'],
      })
    ).toBe(false)
    expect(
      isT3ServeProcess({ name: 'bash', args: ['bash', '-c', 'cd /tmp/t3'] })
    ).toBe(false)

    const { processes } = observe(await readProcfs(root), {
      homeDir: '/home/tester',
      platform: 'linux',
      links: {
        executionOf: () => null,
        threadOf: (pid, startTime) =>
          pid === 12 && startTime === '201' ? 'thr_linked' : null,
      },
    })

    const byPid = new Map(processes.map((proc) => [proc.pid, proc]))
    expect(byPid.get(11)).toMatchObject({
      harness: 'claude',
      t3Thread: true,
      threadRef: 'thr_env',
      protected: false,
      protectedReason: null,
    })
    expect(byPid.get(12)).toMatchObject({
      harness: 'codex',
      t3Thread: true,
      threadRef: 'thr_linked',
      protected: false,
      protectedReason: null,
    })
    expect(byPid.get(14)).toMatchObject({
      harness: 'claude',
      t3Thread: true,
      threadRef: 'thr_code_env',
      protected: false,
    })
    expect(
      observedSignature([{ ...byPid.get(12)!, threadRef: 'thr_linked' }])
    ).not.toBe(
      observedSignature([{ ...byPid.get(12)!, threadRef: 'thr_other' }])
    )
    expect(await hasT3Ancestor(12, { root, platform: 'linux' })).toBe(true)
    expect(await hasT3Ancestor(14, { root, platform: 'linux' })).toBe(false)
  })
})

describe('liveProcessGroup', () => {
  const proc = (
    pid: number,
    overrides: Partial<{
      ppid: number
      pgid: number
      sid: number
      startTime: string
      env: Record<string, string>
    }> = {}
  ) => ({
    pid,
    ppid: overrides.ppid ?? 1,
    pgid: overrides.pgid ?? pid,
    sid: overrides.sid ?? pid,
    startTime: overrides.startTime ?? '200',
    name: 'node',
    args: [],
    cpuSeconds: null,
    cpuPercent: null,
    rssBytes: null,
    elapsedSeconds: null,
    cwd: null,
    env: overrides.env ?? {},
  })

  it('finds process-group, session, executionId, tracked and transitive descendants even after the leader exits', () => {
    const table: ProcessTable = new Map([
      [101, proc(101, { ppid: 1, pgid: 100, sid: 100, startTime: '205' })],
      [102, proc(102, { ppid: 1, pgid: 102, sid: 100, startTime: '206' })],
      [103, proc(103, { ppid: 102, pgid: 103, sid: 103, startTime: '207' })],
      [
        104,
        proc(104, {
          ppid: 1,
          pgid: 104,
          sid: 104,
          startTime: '208',
          env: { PROJECTS_EXECUTION_ID: 'exe_agy' },
        }),
      ],
      [105, proc(105, { ppid: 1, pgid: 105, sid: 105, startTime: '209' })],
      [200, proc(200, { ppid: 1, pgid: 200, sid: 200, startTime: '210' })],
      // Ancient process with older startTime must not match even if pgid collides.
      [106, proc(106, { ppid: 1, pgid: 100, sid: 100, startTime: '50' })],
    ])
    const found = liveProcessGroup(table, 100, '200', {
      tracked: new Map([[105, '209']]),
      executionId: 'exe_agy',
    })
    expect(found.map((p) => p.pid).sort((a, b) => a - b)).toEqual([
      101, 102, 103, 104, 105,
    ])
  })

  it('ignores leader and pgid matches when the leader pid was reused, while preserving tracked descendants', () => {
    const table: ProcessTable = new Map([
      [100, proc(100, { startTime: '999' })],
      [101, proc(101, { ppid: 100, pgid: 100, sid: 100, startTime: '1000' })],
      [105, proc(105, { ppid: 1, pgid: 105, sid: 105, startTime: '209' })],
    ])
    const found = liveProcessGroup(table, 100, '200', {
      tracked: new Map([[105, '209']]),
    })
    expect(found.map((p) => p.pid)).toEqual([105])
  })
})

describe('readExecutionMatches cost', () => {
  it('reads a process environ once, not on every scan', async () => {
    if (process.platform !== 'linux') return
    const root = await mkdtemp(join(tmpdir(), 'procfs-'))
    try {
      await mkdir(join(root, '4242'), { recursive: true })
      const environ = join(root, '4242', 'environ')
      await writeFile(environ, 'A=1\0')
      const proc = {
        pid: 4242,
        ppid: 1,
        pgid: 4242,
        sid: 4242,
        startTime: '100',
        name: 'x',
        args: [],
        cpuSeconds: null,
        cpuPercent: null,
        rssBytes: null,
        elapsedSeconds: null,
        cwd: null,
        env: {} as Record<string, string>,
      }
      const checked = new Set<string>()
      await readExecutionMatches(
        new Map([[4242, proc]]),
        'exe_1',
        null,
        root,
        checked
      )
      await writeFile(environ, 'PROJECTS_EXECUTION_ID=exe_1\0')
      await readExecutionMatches(
        new Map([[4242, proc]]),
        'exe_1',
        null,
        root,
        checked
      )
      expect(proc.env.PROJECTS_EXECUTION_ID).toBeUndefined()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('ignores blank PROJECTS_EXECUTION_ID env values and falls back to link lookup or null', () => {
    const table: ProcessTable = new Map([
      [
        1001,
        {
          pid: 1001,
          ppid: 1,
          startTime: '500',
          name: 'claude',
          args: ['claude'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 1024,
          elapsedSeconds: 5,
          cwd: '/repo',
          env: { PROJECTS_EXECUTION_ID: '' },
        },
      ],
      [
        1002,
        {
          pid: 1002,
          ppid: 1,
          startTime: '501',
          name: 'codex',
          args: ['codex'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 1024,
          elapsedSeconds: 5,
          cwd: '/repo',
          env: { PROJECTS_EXECUTION_ID: '   ' },
        },
      ],
    ])
    const { processes } = observe(table, {
      homeDir: home,
      links: {
        executionOf: (pid) => (pid === 1001 ? 'exec_linked' : null),
      },
    })
    expect(processes.find((p) => p.pid === 1001)?.executionId).toBe(
      'exec_linked'
    )
    expect(processes.find((p) => p.pid === 1002)?.executionId).toBeNull()
  })

  it('ignores older processes with the same executionId when leader startTime is null and maxAgeSeconds is set', () => {
    const table: ProcessTable = new Map([
      [
        2001,
        {
          pid: 2001,
          ppid: 1,
          pgid: 2001,
          sid: 2001,
          startTime: '100',
          name: 'node',
          args: ['node'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 1024,
          elapsedSeconds: 600,
          cwd: '/repo',
          env: { PROJECTS_EXECUTION_ID: 'exe_1' },
        },
      ],
      [
        2002,
        {
          pid: 2002,
          ppid: 1,
          pgid: 2002,
          sid: 2002,
          startTime: '5000',
          name: 'node',
          args: ['node'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 1024,
          elapsedSeconds: 1,
          cwd: '/repo',
          env: { PROJECTS_EXECUTION_ID: 'exe_1' },
        },
      ],
    ])
    const members = liveProcessGroup(table, 9999, null, {
      executionId: 'exe_1',
      maxAgeSeconds: 5,
    })
    expect(members.map((proc) => proc.pid)).toEqual([2002])
  })
})

describe('external processes and MCP servers (PROJ-256)', () => {
  it('recognizes claude.exe and MCP server processes without misclassifying harness flags', () => {
    expect(
      harnessOf('claude.exe', ['/opt/claude/bin/claude.exe', '--print'])
    ).toBe('claude')
    expect(
      isMcpServerProcess('node', [
        '/usr/bin/node',
        '--conditions=react-server',
        '/root/projects/876-projects/mcp/dist/index.js',
      ])
    ).toBe(true)
    expect(
      isMcpServerProcess('876-projects-mc', ['/usr/local/bin/876-projects-mcp'])
    ).toBe(true)
    expect(
      isMcpServerProcess('claude.exe', [
        '/opt/claude/bin/claude.exe',
        '--mcp-config=/root/.claude/mcp.json',
      ])
    ).toBe(false)
  })

  it('includes MCP child and helper RSS in harness memory, reports standalone MCP servers, and computes external memory', () => {
    const mb = 1024 * 1024
    const table: ProcessTable = new Map([
      [
        1,
        {
          pid: 1,
          ppid: 0,
          startTime: '1',
          name: 'systemd',
          args: ['/sbin/init'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 10 * mb,
          elapsedSeconds: 1000,
          cwd: '/',
          env: {},
        },
      ],
      // Interactive claude with child 876 MCP server (250 MB + 180 MB = 430 MB)
      [
        100,
        {
          pid: 100,
          ppid: 1,
          startTime: '100',
          name: 'claude',
          args: ['claude'],
          cpuSeconds: 1,
          cpuPercent: null,
          rssBytes: 250 * mb,
          elapsedSeconds: 300,
          cwd: '/root/projects/876',
          env: { HOME: home },
        },
      ],
      [
        101,
        {
          pid: 101,
          ppid: 100,
          startTime: '101',
          name: 'node',
          args: ['node', '/root/projects/876-projects/mcp/dist/index.js'],
          cpuSeconds: 1,
          cpuPercent: null,
          rssBytes: 180 * mb,
          elapsedSeconds: 299,
          cwd: '/root/projects/876',
          env: {},
        },
      ],
      // Managed worker agy wrapper -> agy.real -> MCP server (5 + 300 + 200 = 505 MB)
      [
        200,
        {
          pid: 200,
          ppid: 1,
          startTime: '200',
          name: 'agy',
          args: ['agy', '--print', 'task'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 5 * mb,
          elapsedSeconds: 120,
          cwd: '/root/wt/a',
          env: { HOME: home, PROJECTS_EXECUTION_ID: 'agex_managed' },
        },
      ],
      [
        201,
        {
          pid: 201,
          ppid: 200,
          startTime: '201',
          name: 'agy.real',
          args: ['agy.real', '--print', 'task'],
          cpuSeconds: 1,
          cpuPercent: null,
          rssBytes: 300 * mb,
          elapsedSeconds: 119,
          cwd: '/root/wt/a',
          env: {},
        },
      ],
      [
        202,
        {
          pid: 202,
          ppid: 201,
          startTime: '202',
          name: 'node',
          args: ['node', '/root/projects/876-projects/mcp/dist/index.js'],
          cpuSeconds: 1,
          cpuPercent: null,
          rssBytes: 200 * mb,
          elapsedSeconds: 118,
          cwd: '/root/wt/a',
          env: {},
        },
      ],
      // Standalone orphaned MCP server under init (150 MB)
      [
        300,
        {
          pid: 300,
          ppid: 1,
          startTime: '300',
          name: 'node',
          args: ['node', '/root/projects/876-projects/mcp/dist/index.js'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 150 * mb,
          elapsedSeconds: 900,
          cwd: '/root/wt/orphan',
          env: {},
        },
      ],
      // claude remote-control hosting a live claude.exe session (must not swallow claude.exe)
      [
        400,
        {
          pid: 400,
          ppid: 1,
          startTime: '400',
          name: 'claude',
          args: ['claude', 'remote-control', '--name', 'orch'],
          cpuSeconds: 0,
          cpuPercent: null,
          rssBytes: 90 * mb,
          elapsedSeconds: 500,
          cwd: '/',
          env: { HOME: home },
        },
      ],
      [
        401,
        {
          pid: 401,
          ppid: 400,
          startTime: '401',
          name: 'claude.exe',
          args: [
            '/opt/claude/bin/claude.exe',
            '--print',
            '--sdk-url',
            'https://example',
          ],
          cpuSeconds: 1,
          cpuPercent: null,
          rssBytes: 170 * mb,
          elapsedSeconds: 60,
          cwd: '/root/projects/876',
          env: { HOME: home },
        },
      ],
    ])

    const { processes } = observe(table, {
      homeDir: home,
      platform: 'linux',
      now: 1_700_000_000_000,
    })

    expect(processes.map((p) => [p.pid, p.harness, p.rssBytes])).toEqual([
      [100, 'claude', 430 * mb],
      [200, 'agy', 505 * mb],
      [300, 'mcp', 150 * mb],
      [400, 'claude', 90 * mb],
      [401, 'claude', 170 * mb],
    ])
    expect(processes[0]!.startedAt).toBe(1_700_000_000 - 300)
  })
})
