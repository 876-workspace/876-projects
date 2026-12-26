import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ExecutionBoard,
  ExecutionBoardRequest,
  ExecutionRequest,
} from '@876/projects'
import type { DaemonClient } from '@876/projects/agent-daemon'

import { parseWaitDuration } from '../cli.js'
import { ServerAdmission } from './admission-board.js'
import type { DaemonApi } from './api.js'
import { commandFleet, formatExecutionBoard } from './fleet-command.js'

const request = (over: Partial<ExecutionRequest>): ExecutionRequest => ({
  id: 'i',
  key: 'k',
  state: 'queued',
  reasonCode: null,
  reasonDetail: null,
  machineId: 'hz-main',
  orchestratorId: 'exe_orch',
  runId: 'r',
  issueId: 'iss',
  issueIdentifier: 'PROJ-215',
  memoryMb: 1500,
  accountRef: null,
  ageSeconds: 30,
  expiresAt: null,
  leaseId: null,
  attemptNumber: 0,
  ...over,
})

const boardRequest = (
  over: Partial<ExecutionBoardRequest>
): ExecutionBoardRequest => {
  const {
    leaseId: _leaseId,
    attemptNumber: _attemptNumber,
    ...rest
  } = request({})
  return {
    ...rest,
    ...over,
  }
}

const board: ExecutionBoard = {
  machines: [
    {
      machineId: 'hz-main',
      label: 'hz-main',
      online: true,
      requests: [
        request({ key: 'a', state: 'running', ageSeconds: 4000 }),
        request({
          key: 'b',
          state: 'queued',
          issueIdentifier: 'PROJ-216',
          orchestratorId: 'exe_two',
          reasonCode: 'MACHINE_AT_CAPACITY',
          reasonDetail: "3 workers hold the machine's 3 slots",
        }),
      ],
    },
    { machineId: 'foxy', label: 'foxy-boxy', online: false, requests: [] },
  ],
}

describe('eight76 fleet board', () => {
  it('lists Rex workers with machine, Issue, harness, model, block ref, age and memory', () => {
    const text = formatExecutionBoard({
      machines: [
        {
          machineId: 'hz-main',
          label: 'hz-main',
          online: true,
          requests: [
            boardRequest({
              key: 'agex_rex',
              executionId: 'agex_rex',
              state: 'running',
              issueIdentifier: 'PROJ-1066',
              harness: 'codex',
              model: 'gpt-6.2-sol',
              runtime: 'rex',
              blockRef: 'block:abcd-1234',
              memoryMb: 1500,
              ageSeconds: 125,
            }),
          ],
        },
      ],
    })
    expect(text).toMatch(
      /running\s+PROJ-1066\s+agex_rex 2m\s+\[codex gpt-6\.2-sol\]\s+rex\s+block:abcd-1234\s+1500 MB\s+parent exe_orch/
    )
  })

  it('lists every request by machine with orchestrator, Issue, age and reason', () => {
    const text = formatExecutionBoard(board)
    expect(text).toContain('hz-main (online): 1 running, 1 waiting')
    expect(text).toMatch(/running\s+PROJ-215\s+a 67m\s+parent exe_orch/)
    expect(text).toMatch(
      /queued\s+PROJ-216\s+b 30s\s+parent exe_two\s+MACHINE_AT_CAPACITY: 3 workers hold the machine's 3 slots/
    )
    expect(text).toContain('foxy-boxy (offline): 0 running, 0 waiting')
  })

  it('prints free memory and slots per machine, owners, claims and a private machine count', () => {
    const text = formatExecutionBoard({
      generatedAt: '2026-12-04T00:00:00.000Z',
      claims: [
        {
          issueIdentifier: 'PROJ-300',
          executionId: 'agex_bob',
          ownerUserId: 'usr_b',
          ownerName: 'Bob',
          state: 'running',
          ageSeconds: 600,
          claimedAt: 1,
          expiresAt: null,
        },
        {
          issueIdentifier: 'PROJ-301',
          executionId: 'agex_idle',
          ownerUserId: null,
          ownerName: null,
          state: 'idle',
          ageSeconds: 120,
          claimedAt: 1,
          expiresAt: null,
        },
      ],
      machines: [
        {
          machineId: 'hz-main',
          label: 'hz-main',
          online: true,
          freeMemoryMb: 4096,
          memorySampledAt: 0,
          workerHeadroom: { workers: 2, maxWorkers: 3 },
          slotsFree: 1,
          acceptingWork: true,
          orchestrators: [
            {
              executionId: 'agex_bob',
              runId: 'r',
              issueId: 'i',
              issueIdentifier: 'PROJ-300',
              harness: 'codex',
              title: null,
              runningWorkers: 0,
              ageSeconds: 60,
              ownerUserId: 'usr_b',
              ownerName: 'Bob',
            },
          ],
          requests: [],
        },
        {
          machineId: 'mch_priv',
          label: 'Private machine',
          private: true,
          runningCount: 2,
          online: true,
          requests: [],
        },
      ],
    })
    expect(text).toContain(
      'hz-main (online): 4096 MB free (machine snapshot at 1970-01-01T00:00:00.000Z), 1 slot free, workers 2 of 3, 2 running, 0 waiting, 1 orchestrator'
    )
    expect(text).toMatch(/orchestrator\s+PROJ-300\s+agex_bob 60s.*Bob$/m)
    expect(text).toContain('Private machine mch_priv (online): 2 running')
    expect(text).toMatch(/claim PROJ-300\s+agex_bob\s+running 10m\s+Bob/)
    expect(text).toMatch(/claim PROJ-301\s+agex_idle\s+idle 2m$/m)
  })

  it('prints the board through the command, and says so when the server is unreachable', async () => {
    const lines: string[] = []
    const out = { log: (message: string) => void lines.push(message) }
    const offlineClient = {
      call: async () => {
        throw new Error('ENOENT')
      },
    } as unknown as DaemonClient
    const api = { executionBoard: async () => board } as unknown as DaemonApi
    expect(
      await commandFleet('/h', out, ['board'], {
        client: offlineClient,
        resolveApi: async () => api,
      })
    ).toBe(0)
    expect(lines.join('\n')).toContain('PROJ-216')
    lines.length = 0
    expect(
      await commandFleet('/h', out, ['board'], {
        client: offlineClient,
        resolveApi: async () =>
          ({ executionBoard: async () => null }) as unknown as DaemonApi,
      })
    ).toBe(1)
    expect(lines.join('\n')).toContain('unavailable')
  })

  it('lists live orchestrators on each machine with Issue and running worker count', async () => {
    const withOrchestrators: ExecutionBoard = {
      machines: [
        {
          machineId: 'hz-main',
          label: 'hz-main',
          online: true,
          orchestrators: [
            {
              executionId: 'agex_orch_1',
              runId: 'run_246',
              issueId: 'iss_246',
              issueIdentifier: 'PROJ-246',
              harness: 'claude-code',
              title: 'Fleet board follow-up',
              runningWorkers: 1,
              ageSeconds: 720,
            },
            {
              executionId: 'agex_orch_2',
              runId: 'run_247',
              issueId: 'iss_247',
              issueIdentifier: 'PROJ-247',
              harness: 'codex',
              title: null,
              runningWorkers: 0,
              ageSeconds: 45,
            },
          ],
          requests: [request({ key: 'a', state: 'running', ageSeconds: 300 })],
        },
        {
          machineId: 'foxy',
          label: 'foxy-boxy',
          online: true,
          orchestrators: [],
          requests: [],
        },
      ],
    }

    const text = formatExecutionBoard(withOrchestrators)
    expect(text).toContain(
      'hz-main (online): 1 running, 0 waiting, 2 orchestrators'
    )
    expect(text).toMatch(
      /orchestrator\s+PROJ-246\s+agex_orch_1 12m\s+1 running worker\s+\[claude-code\]/
    )
    expect(text).toMatch(
      /orchestrator\s+PROJ-247\s+agex_orch_2 45s\s+0 running workers\s+\[codex\]/
    )
    expect(text).toContain('foxy-boxy (online): 0 running, 0 waiting')

    const lines: string[] = []
    const out = { log: (message: string) => void lines.push(message) }
    const offlineClient = {
      call: async () => {
        throw new Error('ENOENT')
      },
    } as unknown as DaemonClient
    const api = {
      executionBoard: async () => withOrchestrators,
    } as unknown as DaemonApi
    expect(
      await commandFleet('/h', out, ['board', '--json'], {
        client: offlineClient,
        resolveApi: async () => api,
      })
    ).toBe(0)
    const parsed = JSON.parse(lines.join('\n')) as ExecutionBoard
    expect(parsed.machines[0]!.orchestrators).toHaveLength(2)
  })

  it('displays no Issue yet when an orchestrator or request has no real Issue identifier', () => {
    const unplannedBoard: ExecutionBoard = {
      machines: [
        {
          machineId: 'hz-main',
          label: 'hz-main',
          online: true,
          orchestrators: [
            {
              executionId: 'agex_orch_unplanned',
              runId: 'run_bucket',
              issueId: 'iss_inv235',
              issueIdentifier: null,
              harness: 'claude-code',
              title: 'Claude Code session',
              runningWorkers: 0,
              ageSeconds: 30,
            },
          ],
          requests: [
            request({
              key: 'agex_req_unplanned',
              state: 'running',
              issueId: 'iss_inv235',
              issueIdentifier: null,
            }),
          ],
        },
      ],
    }
    const text = formatExecutionBoard(unplannedBoard)
    expect(text).toContain('no Issue yet')
    expect(text).not.toContain('iss_inv235')
  })

  it('lists observed external processes per machine with memory, age and cwd (PROJ-256)', () => {
    const withObserved: ExecutionBoard = {
      machines: [
        {
          machineId: 'hz-main',
          label: 'hz-main',
          online: true,
          orchestrators: [],
          observedProcesses: [
            {
              pid: 412,
              harness: 'claude',
              cwd: '/root/projects/876',
              memoryMb: 430,
              ageSeconds: 720,
              executionId: null,
              protected: true,
              protectedReason: 'attached terminal session',
            },
            {
              pid: 518,
              harness: 'mcp',
              cwd: '/root/wt/orphan',
              memoryMb: 180,
              ageSeconds: 3600,
              executionId: null,
              protected: false,
              protectedReason: null,
            },
            {
              pid: 640,
              harness: 'codex',
              cwd: '/root/wt/worker',
              memoryMb: 140,
              ageSeconds: 60,
              executionId: 'agex_rex_worker',
              protected: false,
              protectedReason: null,
            },
          ],
          requests: [
            request({
              key: 'q1',
              state: 'queued',
              reasonCode: 'MACHINE_AT_CAPACITY',
              reasonDetail: '2 workers running (limit 2)',
            }),
          ],
        },
      ],
    }

    const text = formatExecutionBoard(withObserved)
    expect(text).toContain(
      'hz-main (online): 0 running, 1 waiting, 2 observed (610 MB)'
    )
    expect(text).toMatch(
      /observed\s+claude\s+pid 412\s+430 MB\s+12m\s+\/root\/projects\/876/
    )
    expect(text).toMatch(
      /observed\s+mcp\s+pid 518\s+180 MB\s+60m\s+\/root\/wt\/orphan/
    )
    expect(text).not.toContain('pid 640')
  })
})

describe('--max-wait', () => {
  it('parses durations up to a day', () => {
    expect(parseWaitDuration('90s')).toBe(90_000)
    expect(parseWaitDuration('20m')).toBe(1_200_000)
    expect(parseWaitDuration('2h')).toBe(7_200_000)
    expect(parseWaitDuration('25h')).toBeNull()
    expect(parseWaitDuration('soon')).toBeNull()
  })
})

describe('ServerAdmission', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-sadm-'))
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({ machineId: 'm1', credential: 'secret' })
    )
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  const launch = {
    key: 'exe_1',
    runId: 'r',
    parentExecutionId: 'o',
    briefId: 'b',
    memoryMb: 1000,
    after: [],
    join: false,
  }
  const input = {
    launches: [launch],
    capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
    live: [],
    holds: [],
  }

  it('posts a launch once and claims with the machine credential', async () => {
    const post = vi.fn(async (..._args: unknown[]) => request({}))
    const claim = vi.fn(async (..._args: unknown[]) => ({
      claimed: null,
      waiting: [],
      ended: [],
    }))
    const admission = new ServerAdmission({
      api: () =>
        ({ executionRequests: { post, claim } }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'm1',
      log: () => {},
    })
    expect(await admission.round(input)).not.toBeNull()
    await admission.round(input)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith(
      'm1',
      'secret',
      expect.objectContaining({ key: 'exe_1', machineId: 'm1' })
    )
    expect(claim).toHaveBeenCalledTimes(2)
    expect(claim.mock.calls[0]![2]).toMatchObject({ keys: ['exe_1'] })
  })

  it("answers null (the machine's own checks decide) when the server fails or the machine has no credential", async () => {
    const logs: string[] = []
    const failing = new ServerAdmission({
      api: () =>
        ({
          executionRequests: {
            post: async () => {
              throw new Error('503')
            },
            claim: vi.fn(),
          },
        }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'm1',
      log: (m) => logs.push(m),
    })
    expect(await failing.round(input)).toBeNull()
    expect(logs[0]).toContain("using this machine's own checks")
    const otherMachine = new ServerAdmission({
      api: () =>
        ({
          executionRequests: { post: vi.fn(), claim: vi.fn() },
        }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'not-this-machine',
      log: () => {},
    })
    expect(await otherMachine.round(input)).toBeNull()
    const noApi = new ServerAdmission({
      api: () => null,
      homeDir: home,
      machineId: 'm1',
      log: () => {},
    })
    expect(await noApi.round(input)).toBeNull()
  })

  it('renews live workers with keys: [] when the queue is empty and skips when no workers are live', async () => {
    const claim = vi.fn(async (..._args: unknown[]) => ({
      claimed: null,
      waiting: [],
      ended: [],
    }))
    const admission = new ServerAdmission({
      api: () =>
        ({
          executionRequests: { post: vi.fn(), claim },
        }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'm1',
      log: () => {},
    })
    const capacity = { maxWorkers: 2, availableMb: 4000, pressure: 0 }
    expect(await admission.renew({ capacity, live: [] })).toBe(false)
    expect(claim).not.toHaveBeenCalled()

    const live = [{ key: 'exe_live', pid: 4242, startTime: '12345' }]
    expect(await admission.renew({ capacity, live })).toBe(true)
    expect(claim).toHaveBeenCalledWith('m1', 'secret', {
      capacity,
      live,
      holds: [],
      keys: [],
    })
  })

  it('records a Rex admission without waiting for or blocking on a refused claim', async () => {
    const post = vi.fn(async (..._args: unknown[]) => request({}))
    const claim = vi.fn(async (..._args: unknown[]) => ({
      claimed: null,
      waiting: [
        {
          ...request({
            key: 'exe_rex',
            state: 'queued',
            reasonCode: 'MACHINE_AT_CAPACITY',
            reasonDetail: "0 workers hold the machine's 1 slots",
          }),
          leaseId: null,
          attemptNumber: 0,
        },
      ],
      ended: [],
    }))
    const finish = vi.fn(async () => ({ finished: true }))
    const admission = new ServerAdmission({
      api: () =>
        ({
          executionRequests: { post, claim, finish },
        }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'm1',
      log: () => {},
    })
    const runtime = admission.runtimeAdmission(async () => ({
      capacity: { maxWorkers: 1, availableMb: 1000, pressure: 0 },
      live: [],
    }))
    const result = await runtime.claim({
      ...launch,
      key: 'exe_rex',
      memoryMb: 64,
    })
    expect(result).toMatchObject({
      key: 'exe_rex',
      leaseId: null,
      verdict: { kind: 'wait', code: 'MACHINE_AT_CAPACITY' },
    })
    expect(post).toHaveBeenCalledWith(
      'm1',
      'secret',
      expect.objectContaining({ key: 'exe_rex', memoryMb: 64 })
    )
    await runtime.finish('exe_rex', null, 'failed', 'runtime ended')
    expect(finish).toHaveBeenCalledWith(
      'm1',
      'secret',
      'exe_rex',
      expect.objectContaining({ exitClass: 'failed', summary: 'runtime ended' })
    )
  })

  it('returns null from the runtime admission adapter when posting fails', async () => {
    const admission = new ServerAdmission({
      api: () =>
        ({
          executionRequests: {
            post: vi.fn(async () => {
              throw new Error('503')
            }),
            claim: vi.fn(),
            finish: vi.fn(),
          },
        }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'm1',
      log: () => {},
    })
    const runtime = admission.runtimeAdmission(async () => ({
      capacity: { maxWorkers: 1, availableMb: 1000, pressure: 0 },
      live: [],
    }))
    expect(await runtime.claim({ ...launch, key: 'exe_rex' })).toBeNull()
  })
})

it('shows pending release numbers and redacts a private claim even without machine rows', () => {
  expect(
    formatExecutionBoard({
      machines: [],
      releaseQueues: [
        {
          repositoryId: 'repo_1',
          name: 'Projects\u001b',
          pendingNumbers: [41, 42],
          owner: { executionId: null, machineId: null, expiresAt: 10 },
          morePending: true,
        },
      ],
    })
  ).toBe(
    'No machines.\nrelease Projects  (repo_1): private owner; pending #41, #42, …'
  )
})
