/**
 * Acceptance cases for the heavy-work queue and the machine guard
 * (README: cli/src/daemon/__tests__/acceptance/README.md, rows H1–H8).
 *
 * Everything runs in one process with a real daemon and its real socket, real
 * child processes started by the test, and temporary directories. Capacity and
 * the process scan are injected; nothing reads the real machine's guard, ports
 * or worktrees. The guard's clock is virtual, so the 90 s wait takes
 * milliseconds while the daemon's own queue stays real.
 */
import { spawnSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import { commandHeavy } from '../../heavy.js'
import { runGuard } from '../../guard/runner.js'
import { runDaemon, type RunningDaemon } from '../index.js'
import { ProcScanner } from '../proc-scan.js'
import { Outbox, type QueuedOp } from '../outbox.js'

vi.setConfig({ testTimeout: 30_000 })

const HERE = dirname(fileURLToPath(import.meta.url))
const ENTRY_SH = resolve(HERE, '../../guard/entry.sh')
const node = process.execPath
const host = (homeDir: string) => ({
  homeDir,
  pathDirs: [],
  platform: 'linux' as const,
  pathSeparator: ':',
})

let home: string
let daemon: RunningDaemon | null = null
let servers: Server[] = []
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), '876-acceptance-heavy-'))
})
afterEach(async () => {
  await daemon?.stop()
  daemon = null
  for (const server of servers) await new Promise((r) => server.close(r))
  servers = []
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

const daemonEnv = () => ({ PROJECTS_DAEMON_DIR: join(home, 'daemon') })
async function startDaemon(
  options: Partial<Parameters<typeof runDaemon>[0]> = {}
): Promise<DaemonClient> {
  daemon = await runDaemon({
    homeDir: home,
    env: daemonEnv(),
    version: 'test',
    api: () => null,
    ...options,
  })
  if (!daemon) throw new Error('daemon did not start')
  return createDaemonClient(daemonPaths(home, daemonEnv()).socket)
}

/** Fake capacity: 4 GB machine with room for one typecheck, plenty of cores. */
const ONE_TYPECHECK = async () => ({
  availableMb: 4000,
  totalMb: 4096,
  pressure: 0,
  cores: 8,
})

/** A virtual clock: sleeping advances time instead of waiting. */
function virtualClock() {
  let t = Date.now()
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms
    },
  }
}

/** A directory with an executable named `name` that records that it ran. */
function fakeTool(name: string): { bin: string; ranFile: string } {
  const bin = join(home, 'real-bin')
  mkdirSync(bin, { recursive: true })
  const ranFile = join(home, `${name}.ran`)
  writeFileSync(
    join(bin, name),
    `#!/bin/sh\necho ran >> '${ranFile}'\necho 11.3.0\n`
  )
  chmodSync(join(bin, name), 0o755)
  return { bin, ranFile }
}

async function holdSlot(client: DaemonClient, key: string) {
  const ownerStartTime = await processStartTime(process.pid)
  if (!ownerStartTime) throw new Error('test process start time unavailable')
  const admitted = await client.call('heavy.enqueue', {
    jobClass: 'check',
    key,
    maxWaitMs: 60_000,
    ownerPid: process.pid,
    ownerStartTime,
    executionId: 'exec_orchestrator',
    role: 'orchestrator',
    provenance: 'guarded',
    command: 'pnpm --filter ./apps/api check',
  })
  expect(admitted.state).toBe('admitted')
  await client.call('heavy.started', {
    id: admitted.id,
    pid: process.pid,
    startTime: ownerStartTime,
  })
  return admitted.id
}

describe('fleet acceptance: heavy-work queue and guard', () => {
  it('H1. two typechecks that exceed capacity: the second waits with a visible reason and nobody is OOM-killed', async () => {
    const client = await startDaemon({ heavyCapacity: ONE_TYPECHECK })
    const log = join(home, 'order.log')
    // Each real child records when it starts and ends.
    const script = (name: string) =>
      `const fs=require('fs');fs.appendFileSync(${JSON.stringify(log)},'${name} start '+Date.now()+'\\n');` +
      `setTimeout(()=>{fs.appendFileSync(${JSON.stringify(log)},'${name} end '+Date.now()+'\\n');process.exit(0)},700)`
    const firstLines: string[] = []
    const secondLines: string[] = []
    const first = commandHeavy(
      host(home),
      { log: (line) => firstLines.push(line) },
      ['--class', 'check', '--key', 'console:typecheck', '--', node, '-e', script('first')],
      { client }
    )
    await vi.waitFor(() =>
      expect(readFileSync(log, 'utf8')).toContain('first start')
    )
    const second = commandHeavy(
      host(home),
      { log: (line) => secondLines.push(line) },
      ['--class', 'check', '--key', 'projects:typecheck', '--', node, '-e', script('second')],
      { client }
    )
    await vi.waitFor(() => expect(secondLines.length).toBeGreaterThan(0))
    // The wait is visible and says why and behind what.
    expect(secondLines[0]).toMatch(/^Queued projects:typecheck: .+behind console:typecheck/)
    expect(readFileSync(log, 'utf8')).not.toContain('second start')

    // 137 would be a SIGKILL (the OOM killer); both must finish cleanly, in order.
    expect(await first).toBe(0)
    expect(await second).toBe(0)
    expect(secondLines.at(-1)).toBe('Admitted projects:typecheck')
    const events = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split(' '))
    const at = (name: string, kind: string) =>
      Number(events.find((e) => e[0] === name && e[1] === kind)![2])
    expect(at('second', 'start')).toBeGreaterThanOrEqual(at('first', 'end'))
  })

  it('H2. a guarded second typecheck prints 15 s status lines and exits 75 at 90 s with the 876-host-busy block', async () => {
    const client = await startDaemon({ heavyCapacity: ONE_TYPECHECK })
    await holdSlot(client, 'tsc:apps-api')
    const { bin, ranFile } = fakeTool('tsc')
    const clock = virtualClock()
    const stderr: string[] = []

    const code = await runGuard('tsc', ['--noEmit'], {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        EIGHT76_GUARD_WAIT: '90',
        PROJECTS_DAEMON_DIR: daemonEnv().PROJECTS_DAEMON_DIR,
      },
      cwd: home,
      homeDir: home,
      client,
      now: clock.now,
      sleep: clock.sleep,
      resolveMachineNameFn: async () => 'claudebox',
      resolveExecutionId: async () => undefined,
      stderr: (line) => stderr.push(line),
    })

    expect(code).toBe(75)
    const waiting = stderr.filter((line) => line.startsWith('876-guard: waiting'))
    expect(waiting.map((line) => /\((\S+), (\d+)s\/90s\)/.exec(line)?.[2])).toEqual([
      '15',
      '30',
      '45',
      '60',
      '75',
    ])
    expect(waiting[0]).toContain('behind tsc:apps-api')
    const block = stderr.join('\n')
    expect(block).toMatch(/876-host-busy: machine=\S+ class=check key=tsc:\S+ waited=90s retry-after=\d+s/)
    expect(block).toContain('This command did NOT run.')
    // The tool never ran.
    expect(existsSync(ranFile)).toBe(false)
  })

  it('H3. a holder started outside the guard is observed, and the guarded waiter still waits for it', async () => {
    let busyTrees = [
      {
        pid: 9001,
        startTime: '555',
        key: 'observed:cargo:build',
        command: 'cargo build --workspace',
        argv: ['cargo', 'build', '--workspace'],
        rssMb: 2400,
        cpuCores: 1.5,
        startedAt: Date.now() - 5000,
        who: 'unattributed',
      },
    ]
    const scanner = new ProcScanner()
    vi.spyOn(scanner, 'scan').mockImplementation(async () => ({
      sampledAt: Date.now(),
      memAvailableMb: 5000,
      totalMemoryMb: 8192,
      cores: 2,
      memoryPressure: 2,
      busyTrees,
      treeRssMb: () => 0,
    }))
    const client = await startDaemon({ heavyScan: scanner })

    // The daemon sees it and calls it observed, not guarded.
    const check = await client.call('heavy.check', {})
    expect(check).toMatchObject({
      busy: true,
      holders: [expect.objectContaining({ pid: 9001, provenance: 'observed' })],
    })

    // A real tool started with the guard off goes straight through: it is not
    // queued, so only the scan can know about it.
    const { bin, ranFile } = fakeTool('tsc')
    const guardDir = join(home, 'guard-bin')
    mkdirSync(guardDir)
    symlinkSync(ENTRY_SH, join(guardDir, 'tsc'))
    const direct = spawnSync(join(guardDir, 'tsc'), ['--noEmit'], {
      env: { PATH: `${guardDir}:${bin}:/usr/bin:/bin`, EIGHT76_GUARD: 'off', HOME: home },
      encoding: 'utf8',
    })
    expect(direct.status).toBe(0)
    expect(readFileSync(ranFile, 'utf8')).toBe('ran\n')

    // The guarded waiter waits behind the observed holder and exits 75.
    const clock = virtualClock()
    const stderr: string[] = []
    let spawned = false
    const code = await runGuard('tsc', ['--noEmit'], {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        EIGHT76_GUARD_WAIT: '90',
        PROJECTS_DAEMON_DIR: daemonEnv().PROJECTS_DAEMON_DIR,
      },
      cwd: home,
      homeDir: home,
      client,
      now: clock.now,
      sleep: clock.sleep,
      resolveMachineNameFn: async () => 'claudebox',
      resolveExecutionId: async () => undefined,
      isHolderAliveFn: async () => true,
      spawnTool: async () => {
        spawned = true
        return 0
      },
      stderr: (line) => stderr.push(line),
    })
    expect(code).toBe(75)
    expect(spawned).toBe(false)
    expect(stderr.some((line) => line.includes('behind') && line.includes('9001'))).toBe(true)

    // When the outside holder exits, the same waiter is admitted and runs.
    busyTrees = []
    let ran = false
    const second = await runGuard('tsc', ['--noEmit'], {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        EIGHT76_GUARD_WAIT: '90',
        PROJECTS_DAEMON_DIR: daemonEnv().PROJECTS_DAEMON_DIR,
      },
      cwd: home,
      homeDir: home,
      client,
      resolveMachineNameFn: async () => 'claudebox',
      resolveExecutionId: async () => undefined,
      spawnTool: async () => {
        ran = true
        return 0
      },
      stderr: () => {},
    })
    expect(second).toBe(0)
    expect(ran).toBe(true)
  })

  it('H4. the host-busy block tells an agent to report could-not-run-here and not to loop or bypass', async () => {
    const client = await startDaemon({ heavyCapacity: ONE_TYPECHECK })
    await holdSlot(client, 'tsc:apps-api')
    const { bin } = fakeTool('tsc')
    const clock = virtualClock()
    const stderr: string[] = []
    await runGuard('tsc', ['--noEmit'], {
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        EIGHT76_GUARD_WAIT: '90',
        PROJECTS_DAEMON_DIR: daemonEnv().PROJECTS_DAEMON_DIR,
      },
      cwd: home,
      homeDir: home,
      client,
      now: clock.now,
      sleep: clock.sleep,
      resolveMachineNameFn: async () => 'claudebox',
      resolveExecutionId: async () => undefined,
      stderr: (line) => stderr.push(line),
    })
    const block = stderr.filter((line) => !line.startsWith('876-guard:')).join('\n')
    const lines = block.split('\n')
    expect(lines).toHaveLength(5)
    expect(lines[0]).toMatch(/^876-host-busy: /)
    expect(lines[1]).toMatch(/^holder: /)
    expect(lines[2]).toBe(
      'This command did NOT run. Do not retry it right away and do not start another heavy command.'
    )
    expect(lines[4]).toContain('could-not-run-here: host busy')
    // What an agent does with the block (reports and stops) is a model
    // behaviour, so it is checked live by acceptance/codex-host-busy.sh.
  })

  it('H5. a non-heavy command through the guard adds under 60 ms (median of 20)', () => {
    const { bin } = fakeTool('pnpm')
    const guardDir = join(home, 'guard-bin')
    mkdirSync(guardDir)
    symlinkSync(ENTRY_SH, join(guardDir, 'pnpm'))
    const env = { PATH: `${guardDir}:${bin}:/usr/bin:/bin`, HOME: home }
    const time = (command: string) => {
      const start = process.hrtime.bigint()
      const result = spawnSync(command, ['--version'], { env, encoding: 'utf8' })
      expect(result.status).toBe(0)
      expect(result.stdout.trim()).toBe('11.3.0')
      return Number(process.hrtime.bigint() - start) / 1e6
    }
    const direct: number[] = []
    const guarded: number[] = []
    for (let i = 0; i < 20; i++) {
      direct.push(time(join(bin, 'pnpm')))
      guarded.push(time(join(guardDir, 'pnpm')))
    }
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[10]!
    expect(median(guarded) - median(direct)).toBeLessThan(60)
  })

  describe('H6. deploy lock across two machines', () => {
    /** A small lock service with the API's contract: one holder per scope, fencing counter. */
    function lockService() {
      const state = new Map<string, { holder: string; machine: string; token: number; live: boolean }>()
      const counters = new Map<string, number>()
      const server = createServer((req, res) => {
        let body = ''
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          const input = body ? JSON.parse(body) : {}
          const action = req.url!.split('/').pop()
          const held = state.get(input.scope)
          const reply = (data: unknown, status = 200) => {
            res.writeHead(status, { 'content-type': 'application/json' })
            res.end(JSON.stringify(data))
          }
          if (action === 'acquire') {
            if (held?.live && held.machine !== input.machineId)
              return reply({ error: { code: 'projects/operation-lock-held', message: 'Held' } }, 409)
            const token = (counters.get(input.scope) ?? 0) + 1
            counters.set(input.scope, token)
            state.set(input.scope, { holder: input.holderExecutionId, machine: input.machineId, token, live: true })
            return reply({ data: { object: 'operation-lock', ...input, fencingToken: String(token), expiresAt: 0 } })
          }
          if (action === 'release') {
            if (held && String(held.token) === input.fencingToken) held.live = false
            return reply({ data: { released: true } })
          }
          return reply({ data: { renewed: true } })
        })
      })
      servers.push(server)
      return new Promise<{ url: string; state: typeof state }>((resolve) =>
        server.listen(0, '127.0.0.1', () =>
          resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, state })
        )
      )
    }
    /** Points the lock client at a service the way a delegated worker's environment does. */
    const useLockService = (url: string) => {
      vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'synthetic-token')
      vi.stubEnv('PROJECTS_API_URL', url)
      vi.stubEnv('PROJECTS_ORGANIZATION_ID', 'org_test')
    }
    const admit = {
      call: async (method: string) =>
        method === 'heavy.enqueue'
          ? { id: 'job', state: 'admitted' }
          : method === 'heavy.started'
            ? { accepted: true }
            : {},
    } as DaemonClient

    it('the second deploy fails closed while the first holds the lock; no double deploy', async () => {
      const { url, state } = await lockService()
      const claudebox = mkdtempSync(join(home, 'claudebox-'))
      const main = mkdtempSync(join(home, 'main-'))
      vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_orchestrator')
      useLockService(url)
      const marker = join(home, 'deploys.log')
      const deploy = (who: string) => [
        '--class',
        'deploy',
        '--lock',
        'deploy:projects',
        '--',
        node,
        '-e',
        `require('fs').appendFileSync(${JSON.stringify(marker)},'${who}\\n');setTimeout(()=>{},600)`,
      ]
      const firstLines: string[] = []
      const first = commandHeavy(host(claudebox), { log: (l) => firstLines.push(l) }, deploy('claudebox'), {
        client: admit,
      })
      await vi.waitFor(() => expect(state.get('deploy:projects')?.live).toBe(true))
      const secondLines: string[] = []
      const second = await commandHeavy(host(main), { log: (l) => secondLines.push(l) }, deploy('main'), {
        client: admit,
      })
      expect(second).toBe(75)
      expect(await first).toBe(0)
      // Only the holder deployed.
      expect(readFileSync(marker, 'utf8')).toBe('claudebox\n')
      // After release the other machine can deploy, with a higher fencing token.
      expect(
        await commandHeavy(host(main), { log: () => {} }, deploy('main'), { client: admit })
      ).toBe(0)
      expect(readFileSync(marker, 'utf8')).toBe('claudebox\nmain\n')
      expect(state.get('deploy:projects')?.token).toBe(2)
    })
  })

  describe('H7. Projects API offline', () => {
    it('checks keep running, deploy and migrate refuse, and queued updates deliver when the API returns', async () => {
      const client = await startDaemon({ heavyCapacity: ONE_TYPECHECK })
      // A closed port stands for an unreachable API.
      const dead = createServer()
      await new Promise<void>((r) => dead.listen(0, '127.0.0.1', () => r()))
      const port = (dead.address() as { port: number }).port
      await new Promise((r) => dead.close(r))
      vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'synthetic-token')
      vi.stubEnv('PROJECTS_API_URL', `http://127.0.0.1:${port}`)
      vi.stubEnv('PROJECTS_ORGANIZATION_ID', 'org_test')
      vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_orchestrator')

      // Editing and checks continue.
      const marker = join(home, 'check.ran')
      expect(
        await commandHeavy(
          host(home),
          { log: () => {} },
          ['--class', 'check', '--key', 'projects:typecheck', '--', node, '-e', `require('fs').writeFileSync(${JSON.stringify(marker)},'ok')`],
          { client }
        )
      ).toBe(0)
      expect(readFileSync(marker, 'utf8')).toBe('ok')

      // Deploy and migrate refuse and do not run.
      for (const jobClass of ['deploy', 'migrate']) {
        const ran = join(home, `${jobClass}.ran`)
        expect(
          await commandHeavy(
            host(home),
            { log: () => {} },
            ['--class', jobClass, '--lock', `${jobClass}:projects`, '--', node, '-e', `require('fs').writeFileSync(${JSON.stringify(ran)},'x')`],
            { client, stderr: () => {} }
          )
        ).toBe(75)
        expect(existsSync(ran)).toBe(false)
      }

      // The outbox holds the update while the API is down and delivers it later.
      let online = false
      const delivered: QueuedOp[] = []
      let clock = 1_800_000_000_000
      const outbox = new Outbox(
        join(home, 'outbox.jsonl'),
        async (op) => {
          if (!online) return { ok: false, retry: true, message: 'Projects API is unreachable' }
          delivered.push(op)
          return { ok: true }
        },
        { now: () => clock, warn: () => {}, onError: () => {}, onDelivered: () => {} }
      )
      await outbox.enqueue('rt:exe_1:exited', 'exe_1', {
        kind: 'runtime-update',
        body: { runtimeStatus: 'exited', endClass: 'ok' },
      })
      await outbox.flush()
      expect(delivered).toEqual([])
      expect(outbox.depth).toBe(1)
      online = true
      clock += 120_000
      await outbox.flush()
      expect(delivered.map((op) => op.key)).toEqual(['rt:exe_1:exited'])
      expect(outbox.depth).toBe(0)
    })
  })
})
