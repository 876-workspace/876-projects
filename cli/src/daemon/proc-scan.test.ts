import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { daemonPaths } from '@876/projects/agent-daemon'

import { Costs } from './costs.js'

import {
  HEAVY_SAMPLE_MS,
  ProcScanner,
  isBusyHeavyTree,
  isHolderAlive,
  observedKeyFromArgv,
  parseProcessStat,
  processPrivateRssMb,
  processTreeRssMb,
  readLocalHeavyCheck,
  sanitizeHeavyKey,
} from './proc-scan.js'

const directories: string[] = []

async function createTempDir(prefix = 'eight76-proc-scan-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  directories.push(dir)
  return dir
}

type SyntheticProcess = {
  pid: number
  ppid: number
  comm?: string
  state?: string
  startTime: string
  utime?: number
  stime?: number
  rssMb: number
  args: string[]
  environ?: Record<string, string>
}

async function writeProc(
  procDir: string,
  options: {
    memTotalMb: number
    memAvailableMb: number
    cores?: number
    pressureAvg10?: number
    uptimeSeconds?: number
    processes: SyntheticProcess[]
  }
) {
  await mkdir(join(procDir, 'pressure'), { recursive: true })
  await writeFile(
    join(procDir, 'meminfo'),
    `MemTotal: ${options.memTotalMb * 1024} kB\nMemAvailable: ${options.memAvailableMb * 1024} kB\n`
  )
  await writeFile(
    join(procDir, 'pressure', 'memory'),
    `some avg10=${(options.pressureAvg10 ?? 0).toFixed(2)} avg60=0.00 avg300=0.00 total=0\n`
  )
  await writeFile(
    join(procDir, 'uptime'),
    `${(options.uptimeSeconds ?? 1000).toFixed(2)} 0.00\n`
  )
  const coreCount = options.cores ?? 4
  await writeFile(
    join(procDir, 'cpuinfo'),
    Array.from({ length: coreCount }, (_, index) => `processor\t: ${index}\n`).join('')
  )

  for (const proc of options.processes) {
    const pdir = join(procDir, String(proc.pid))
    await mkdir(pdir, { recursive: true })
    const rssPages = Math.round((proc.rssMb * 1024) / 4)
    const fields = Array(22).fill('0')
    fields[0] = proc.state ?? 'S'
    fields[1] = String(proc.ppid)
    fields[11] = String(proc.utime ?? 0)
    fields[12] = String(proc.stime ?? 0)
    fields[19] = proc.startTime
    fields[21] = String(rssPages)
    const comm = proc.comm ?? (proc.args[0] ?? 'proc').split('/').pop() ?? 'proc'
    await writeFile(join(pdir, 'stat'), `${proc.pid} (${comm}) ${fields.join(' ')}`)
    await writeFile(join(pdir, 'status'), `VmRSS:\t${Math.round(proc.rssMb * 1024)} kB\n`)
    await writeFile(join(pdir, 'cmdline'), `${proc.args.join('\0')}\0`)
    if (proc.environ) {
      await writeFile(
        join(pdir, 'environ'),
        Object.entries(proc.environ)
          .map(([k, v]) => `${k}=${v}`)
          .join('\0') + '\0'
      )
    }
  }
}

afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(
    directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('parseProcessStat and processTreeRssMb', () => {
  it('parses stat fields with spaces and nested parens in comm', () => {
    const fields = Array(22).fill('0')
    fields[0] = 'R'
    fields[1] = '42'
    fields[11] = '150'
    fields[12] = '50'
    fields[19] = '98765'
    fields[21] = '256'
    const parsed = parseProcessStat(`123 (node (worker)) ${fields.join(' ')}`)
    expect(parsed).toEqual({
      name: 'node (worker)',
      state: 'R',
      parent: 42,
      cpuTicks: 200,
      startTime: '98765',
      rssPages: 256,
    })
  })

  it('sums children and grandchildren, ignores other trees, and detects PID reuse', async () => {
    const proc = await createTempDir()
    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 4096,
      processes: [
        { pid: 100, ppid: 1, comm: 'node (worker)', startTime: '10', rssMb: 100, args: ['node'] },
        { pid: 101, ppid: 100, startTime: '11', rssMb: 200, args: ['node'] },
        { pid: 102, ppid: 101, startTime: '12', rssMb: 300, args: ['node'] },
        { pid: 200, ppid: 1, startTime: '20', rssMb: 999, args: ['node'] },
      ],
    })
    expect(await processTreeRssMb(100, '10', proc)).toBe(600)
    expect(await processTreeRssMb(100, '9', proc)).toBe(0)
  })

  it('checks holder liveness by pid, startTime, and zombie state', async () => {
    const proc = await createTempDir()
    await writeProc(proc, {
      memTotalMb: 4096,
      memAvailableMb: 2048,
      processes: [
        { pid: 301, ppid: 1, startTime: '555', state: 'S', rssMb: 100, args: ['tsc'] },
        { pid: 302, ppid: 1, startTime: '556', state: 'Z', rssMb: 0, args: ['tsc'] },
      ],
    })
    expect(await isHolderAlive(301, '555', proc)).toBe(true)
    expect(await isHolderAlive(301, '999', proc)).toBe(false)
    expect(await isHolderAlive(302, '556', proc)).toBe(false)
    expect(await isHolderAlive(999, '1', proc)).toBe(false)
  })
})

describe('key sanitization and busy-heavy threshold', () => {
  it('builds sanitized observed keys', () => {
    expect(observedKeyFromArgv(['/usr/bin/cargo', 'test', '--workspace'])).toBe('observed:cargo:test')
    expect(observedKeyFromArgv(['python3', '-m', 'pytest', 'tests/unit'])).toBe('observed:python3:pytest')
    expect(sanitizeHeavyKey('  weird key!! with $chars  ')).toBe('weird-key-with-chars')
  })

  it('marks >= 1 GB + > 0.5 cores or > 25% RAM as busy-heavy, ignoring idle 1.5 GB on 8 GB', () => {
    expect(isBusyHeavyTree(1536, 0.05, 8192)).toBe(false)
    expect(isBusyHeavyTree(1536, 0.75, 8192)).toBe(true)
    expect(isBusyHeavyTree(2500, 0.0, 8192)).toBe(true)
  })
})

describe('ProcScanner', () => {
  it('measures busy-heavy multi-process trees via CPU deltas and ignores idle large processes', async () => {
    const proc = await createTempDir()
    const home = await createTempDir('eight76-home-')
    let now = 10_000

    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 4800,
      cores: 4,
      pressureAvg10: 12.5,
      uptimeSeconds: 100,
      processes: [
        { pid: 1, ppid: 0, comm: 'systemd', startTime: '1', rssMb: 20, args: ['/sbin/systemd'] },
        { pid: 50, ppid: 1, comm: 'bash', startTime: '5', rssMb: 10, args: ['bash'] },
        {
          pid: 100,
          ppid: 50,
          comm: 'claude',
          startTime: '10',
          rssMb: 200,
          args: ['claude', '--dangerously-skip-permissions'],
          environ: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2'), PROJECTS_EXECUTION_ID: 'exec_a' },
        },
        // Active busy-heavy tree: tsc parent (600 MB) + child worker (600 MB) = 1200 MB
        {
          pid: 200,
          ppid: 100,
          comm: 'tsc',
          startTime: '20',
          utime: 100,
          stime: 20,
          rssMb: 600,
          args: ['tsc', '--noEmit'],
          environ: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
        },
        {
          pid: 201,
          ppid: 200,
          comm: 'node',
          startTime: '21',
          utime: 80,
          stime: 0,
          rssMb: 600,
          args: ['node', 'worker.js'],
        },
        // Idle large process on 8 GB host (1536 MB <= 25% of 8192 MB, CPU = 0.05 cores)
        {
          pid: 300,
          ppid: 1,
          comm: 'postgres',
          startTime: '30',
          utime: 10,
          stime: 0,
          rssMb: 1536,
          args: ['postgres', '-D', '/var/lib/pg'],
        },
      ],
    })

    const scanner = new ProcScanner({
      proc,
      homeDir: home,
      now: () => now,
      links: {
        executionOf: (pid, startTime) =>
          pid === 100 && startTime === '10' ? 'exec_linked' : null,
      },
    })

    const first = await scanner.scan()
    expect(first.busyTrees).toEqual([])

    // Throttles within HEAVY_SAMPLE_MS without advancing
    now += 1000
    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 4600,
      cores: 4,
      uptimeSeconds: 102,
      processes: [
        { pid: 1, ppid: 0, comm: 'systemd', startTime: '1', rssMb: 20, args: ['/sbin/systemd'] },
        { pid: 200, ppid: 100, comm: 'tsc', startTime: '20', utime: 300, stime: 40, rssMb: 600, args: ['tsc', '--noEmit'] },
        { pid: 201, ppid: 200, comm: 'node', startTime: '21', utime: 180, stime: 0, rssMb: 600, args: ['node', 'worker.js'] },
        { pid: 300, ppid: 1, comm: 'postgres', startTime: '30', utime: 15, stime: 0, rssMb: 1536, args: ['postgres', '-D', '/var/lib/pg'] },
      ],
    })
    const throttled = await scanner.scan()
    expect(throttled.sampledAt).toBe(first.sampledAt)

    // Advance past HEAVY_SAMPLE_MS -> fresh sample computes CPU delta
    now += HEAVY_SAMPLE_MS
    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 4600,
      cores: 4,
      pressureAvg10: 12.5,
      uptimeSeconds: 103,
      processes: [
        { pid: 1, ppid: 0, comm: 'systemd', startTime: '1', rssMb: 20, args: ['/sbin/systemd'] },
        { pid: 50, ppid: 1, comm: 'bash', startTime: '5', rssMb: 10, args: ['bash'] },
        {
          pid: 100,
          ppid: 50,
          comm: 'claude',
          startTime: '10',
          rssMb: 200,
          args: ['claude', '--dangerously-skip-permissions'],
          environ: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
        },
        // 300ms sample gap * 100 ticks/sec: tsc + worker delta = 200 + 20 + 100 = 320 ticks (~1.06 cores for 3s, 1.07 for 3000ms)
        {
          pid: 200,
          ppid: 100,
          comm: 'tsc',
          startTime: '20',
          utime: 300,
          stime: 40,
          rssMb: 600,
          args: ['tsc', '--noEmit'],
          environ: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
        },
        {
          pid: 201,
          ppid: 200,
          comm: 'node',
          startTime: '21',
          utime: 180,
          stime: 0,
          rssMb: 600,
          args: ['node', 'worker.js'],
        },
        {
          pid: 300,
          ppid: 1,
          comm: 'postgres',
          startTime: '30',
          utime: 15,
          stime: 0,
          rssMb: 1536,
          args: ['postgres', '-D', '/var/lib/pg'],
        },
      ],
    })

    const second = await scanner.scan()
    expect(second.memAvailableMb).toBe(4600)
    expect(second.totalMemoryMb).toBe(8192)
    expect(second.memoryPressure).toBe(12.5)
    expect(second.busyTrees).toHaveLength(1)
    expect(second.busyTrees[0]).toMatchObject({
      pid: 200,
      startTime: '20',
      rssMb: 1200,
      key: 'observed:tsc',
      command: 'tsc --noEmit',
      who: 'execution exec_linked',
    })
    expect(second.busyTrees[0]!.cpuCores).toBeGreaterThan(0.5)

    // Owned queue root excludes its tree from observed busyTrees
    now += HEAVY_SAMPLE_MS
    const withOwned = await scanner.scan({
      ownedRoots: [{ pid: 200, startTime: '20' }],
    })
    expect(withOwned.busyTrees).toEqual([])
  })

  it('builds a local heavy check snapshot without network calls', async () => {
    const proc = await createTempDir()
    const home = await createTempDir('eight76-home-local-')
    await writeProc(proc, {
      memTotalMb: 4096,
      memAvailableMb: 1200,
      cores: 4,
      pressureAvg10: 5,
      uptimeSeconds: 500,
      processes: [
        { pid: 1, ppid: 0, comm: 'systemd', startTime: '1', rssMb: 10, args: ['/sbin/systemd'] },
        {
          pid: 100,
          ppid: 1,
          comm: 'claude',
          startTime: '100',
          rssMb: 150,
          args: ['claude'],
          environ: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
        },
        // >25% of 4096 MB -> busy-heavy immediately without waiting for CPU delta
        {
          pid: 400,
          ppid: 100,
          comm: 'tsc',
          startTime: '40000',
          rssMb: 1400,
          args: ['/usr/bin/node', '/repo/node_modules/.bin/tsc', '--noEmit'],
        },
      ],
    })

    const check = await readLocalHeavyCheck({
      proc,
      homeDir: home,
      machine: 'dev-box',
      sampleDelayMs: 0,
    })
    expect(check.machine).toBe('dev-box')
    expect(check.busy).toBe(true)
    expect(check.observed).toHaveLength(1)
    expect(check.observed[0]).toMatchObject({
      pid: 400,
      startTime: '40000',
      rssMb: 1400,
      jobClass: 'check',
      who: 'claude (~/.claude-account2)',
    })
    expect(check.holders[0]).toMatchObject({
      pid: 400,
      provenance: 'observed',
    })
  })

  it('uses jobClass default cost and learned key costs in readLocalHeavyCheck', async () => {
    const proc = await createTempDir()
    const home = await createTempDir('eight76-home-cost-')
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 3536, // 2000 MB available after 1536 MB reserve
      cores: 4,
      pressureAvg10: 1,
      processes: [],
    })

    const installCheck = await readLocalHeavyCheck({
      proc,
      homeDir: home,
      jobClass: 'install',
      sampleDelayMs: 0,
    })
    expect(installCheck.busy).toBe(false)

    const buildCheck = await readLocalHeavyCheck({
      proc,
      homeDir: home,
      jobClass: 'build',
      key: 'projects:build',
      sampleDelayMs: 0,
    })
    expect(buildCheck.busy).toBe(true)
    expect(buildCheck.busyReason).toBe('2000 MB available, 3072 MB required')

    const costs = new Costs(join(daemonPaths(home, process.env).dir, 'costs.json'))
    await costs.record('custom:heavy-step', 4096, 8192)
    const learnedCheck = await readLocalHeavyCheck({
      proc,
      homeDir: home,
      jobClass: 'install',
      key: 'custom:heavy-step',
      sampleDelayMs: 0,
    })
    expect(learnedCheck.busy).toBe(true)
    expect(learnedCheck.busyReason).toBe('2000 MB available, 4096 MB required')
  })
})

describe('interactive sessions (PROJ-249)', () => {
  it('never reports an interactive session installed as claude.exe as a heavy job, but still reports the work it runs', async () => {
    const proc = await createTempDir()
    await writeProc(proc, {
      memTotalMb: 8192,
      memAvailableMb: 1024,
      processes: [
        { pid: 400, ppid: 1, startTime: '40', rssMb: 3000, args: ['/opt/node/lib/claude-code/bin/claude.exe', 'remote-control'] },
        { pid: 401, ppid: 400, startTime: '41', rssMb: 2500, args: ['cargo', 'build'] },
      ],
    })
    const scan = await new ProcScanner({ proc, homeDir: proc }).scan()
    expect(scan.busyTrees.map((tree) => tree.pid)).toEqual([401])
  })
})

describe('processPrivateRssMb', () => {
  it('reads only the anonymous memory of the named process instance', async () => {
    const proc = await mkdtemp(join(tmpdir(), 'proc-private-'))
    await mkdir(join(proc, '42'))
    await writeFile(
      join(proc, '42', 'stat'),
      `42 (node) S 1 ${Array(17).fill('0').join(' ')} 555 0 0\n`
    )
    await writeFile(
      join(proc, '42', 'status'),
      'VmRSS:\t  81920 kB\nRssAnon:\t  40960 kB\n'
    )

    expect(await processPrivateRssMb(42, '555', proc)).toBe(40)
    expect(await processPrivateRssMb(42, '556', proc)).toBe(0)
    expect(await processPrivateRssMb(43, '555', proc)).toBe(0)
    await rm(proc, { recursive: true, force: true })
  })
})
