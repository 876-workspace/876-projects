import { describe, expect, it, vi } from 'vitest'
import type { LiveAgent } from '@876/projects'
import type { HostEnvironment } from './env.js'
import { commandLive } from './live-command.js'

const env = {
  homeDir: '/tmp/none',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
} as HostEnvironment
const agent = (id: string, extra: Partial<LiveAgent> = {}): LiveAgent => ({
  executionId: id,
  role: 'orchestrator',
  issueKey: 'PROJ-1',
  title: 'Work',
  harness: 'claude-code',
  model: 'claude-opus-5-5',
  effort: 'high',
  state: 'active',
  startedAt: '2026-12-20T15:00:00.000Z',
  lastHeartbeatAt: null,
  userId: 'usr_me',
  userName: null,
  workers: [],
  ...extra,
})
const apiReturning = (rows: LiveAgent[]) => {
  const live = vi
    .fn()
    .mockResolvedValue({ data: { object: 'list', data: rows }, error: null })
  return {
    live,
    api: {
      organizationId: 'org',
      projects: { agentSessions: { live } },
    } as never,
  }
}

describe('eight76 live', () => {
  it('prints the live view as a tree and asks for the team scope and machine', async () => {
    const { live, api } = apiReturning([
      agent('agex_orch', {
        machineId: 'mach_hz',
        workers: [
          agent('agex_worker', {
            role: 'worker',
            parentId: 'agex_orch',
            issueKey: null,
            brief: { id: 'brf', title: 'Parser' },
            harness: 'codex',
            model: 'gpt-5',
            effort: 'medium',
          }),
        ],
      }),
    ])
    const lines: string[] = []
    const code = await commandLive(
      env,
      { log: (line) => lines.push(line) },
      ['--team', '--machine', 'mach_hz'],
      { api }
    )
    expect(code).toBe(0)
    expect(live).toHaveBeenCalledWith(
      'org',
      { scope: 'team', machine: 'mach_hz' },
      expect.anything()
    )
    expect(lines.join('\n').split('\n')).toEqual([
      'orchestrator agex_orch active PROJ-1 [claude-code, claude-opus-5-5, high, on mach_hz]',
      '  worker agex_worker active Parser [codex, gpt-5, medium]',
    ])
  })

  it('prints the same rows as JSON with --json', async () => {
    const rows = [agent('agex_orch')]
    const { live, api } = apiReturning(rows)
    const lines: string[] = []
    await commandLive(env, { log: (line) => lines.push(line) }, ['--json'], {
      api,
    })
    expect(live).toHaveBeenCalledWith('org', {}, expect.anything())
    expect(JSON.parse(lines[0]!)).toEqual(rows)
  })

  it('refuses unknown arguments and a missing machine value', async () => {
    const log = { log: () => undefined }
    expect(await commandLive(env, log, ['--machine'], { api: null })).toBe(2)
    expect(await commandLive(env, log, ['--everyone'], { api: null })).toBe(2)
    expect(await commandLive(env, log, ['team'], { api: null })).toBe(2)
    expect(await commandLive(env, log, [], { api: null })).toBe(1)
  })
})
