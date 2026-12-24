import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from '../env.js'
import type { DaemonApi } from './api.js'
import { commandWait } from './commands.js'

let lines: string[]
const out = { log: (line: string) => lines.push(line) }
const host = (): HostEnvironment => ({ homeDir: '/locally-unused', pathDirs: [], platform: 'linux', pathSeparator: ':' })
const api: DaemonApi = {
  session: async () => null,
  wholeSession: async () => null,
  reports: async () => [],
  briefScope: async () => null,
  deliver: async () => ({ ok: true }),
}
beforeEach(() => { lines = [] })

describe('worker startup advisory in eight76 wait', () => {
  const id = 'agex_startup_advisory'
  const cutoff = 130000
  const local = {
    executionId: id, parentExecutionId: 'parent', nativeRef: null, pid: null,
    managed: true, phase: 'queued', cwd: '/tmp', startedAt: 3000,
    runtimeStatus: 'pending', endReason: null, reportId: null,
    startupNotice: {
      phase: 'queued', since: 3000, elapsedMs: 127000, reasonCode: 'worker-limit',
      detail: 'Waiting at the worker limit', queuePosition: 2,
    },
  }
  it('includes the active admission delay in one JSON timeout response without pretending the worker exited', async () => {
    const client = { call: vi.fn(async (method) => method === 'status'
      ? { processes: [local] }
      : { event: null }) }
    const code = await commandWait(host(), out, [id, '--timeout', '0', '--json'], {
      api: null, client: client as never, machineId: null, now: () => cutoff,
    })
    expect(code).toBe(2)
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      timedOut: true, reason: 'timeout',
      startupNotices: [{ executionId: id, phase: 'queued', reasonCode: 'worker-limit', queuePosition: 2 }],
    })
  })
  it('keeps waiting after a notice and emits a repeated reason only once', async () => {
    let t = cutoff
    let statusCalls = 0
    const client = { call: vi.fn(async (method) => {
      if (method === 'status') {
        statusCalls++
        return { processes: [{ ...local, startupNotice: { ...local.startupNotice, elapsedMs: t - 3000 } }] }
      }
      t += 25
      return statusCalls >= 2 ? { event: {
        seq: 1, executionId: id, parentExecutionId: 'parent', runtimeStatus: 'reported', endReason: null, reportId: 'report',
      } } : { event: null }
    }) }
    const result = await commandWait(host(), out, [id, '--timeout', '500'], {
      api: null, client: client as never, machineId: null, now: () => t, pollMs: 50,
    })
    expect(result).toBe(0)
    expect(lines.filter((line) => line.includes('Startup delayed'))).toHaveLength(1)
    expect(lines.at(-1)).toContain('report=report')
  })
  it('does not use an old pending API row to override a running local process', async () => {
    const client = { call: vi.fn(async (method) => method === 'status'
      ? { processes: [{ ...local, phase: 'running', runtimeStatus: 'running', startupNotice: undefined }] }
      : { event: null }) }
    const remote = { ...api, wholeSession: async () => ({
      id, processStatus: 'pending', startedAt: new Date(1000).toISOString(),
      state: 'idle', parentId: 'parent', runtime: null, report: null,
    }) as never }
    await commandWait(host(), out, [id, '--timeout', '0', '--json'], {
      api: remote, client: client as never, machineId: null, now: () => cutoff,
    })
    expect(JSON.parse(lines[0]!)).not.toHaveProperty('startupNotices')
  })
})
