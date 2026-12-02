import { describe, expect, it, vi } from 'vitest'

import { commandClaim, commandWaitIssue, heldLine } from './claim-command.js'

const env = { homeDir: '/h' } as never
const logs = () => {
  const lines: string[] = []
  return { out: { log: (m: string) => void lines.push(m) }, lines }
}
const api = (claimOrCreate: unknown) =>
  ({
    organizationId: 'org_1',
    projects: { agentSessions: { claimOrCreate } },
  }) as never
const context = { machineId: 'hz-main', repository: 'github.com/acme/repo', branch: 'main' }
const base = ['--fingerprint-from', "TS2345 in apps/api/src/a.ts(10,5): Argument of type 'string'", '--title', 'TS2345 in apps/api', '--scope', 'apps/api/**', '--project', 'PROJ']

describe('eight76 claim', () => {
  it('prints one line when claimed and sends the shared fingerprint', async () => {
    const { out, lines } = logs()
    const claimOrCreate = vi.fn(async () => ({
      data: { outcome: 'created', issue: { id: 'i', identifier: 'PROJ-9' }, claimId: 'c', line: 'created and claimed PROJ-9' },
      error: null,
    }))
    const code = await commandClaim(env, out, base, { api: api(claimOrCreate), sessionId: 'ex_me', context, projectKey: null })
    expect(code).toBe(0)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^created and claimed PROJ-9 \(df1:[0-9a-f]{12}\)$/)
    expect(claimOrCreate).toHaveBeenCalledWith('org_1', expect.objectContaining({ sessionId: 'ex_me', projectKey: 'PROJ', scope: ['apps/api/**'], repository: 'github.com/acme/repo', branch: 'main', machineId: 'hz-main', title: 'TS2345 in apps/api' }))
  })

  it('gives the same fingerprint for the same failure from Linux and macOS paths', async () => {
    const hashes: string[] = []
    for (const path of ['/root/projects/876/apps/api/src/a.ts', '/Users/jo/code/876/apps/api/src/a.ts']) {
      const claimOrCreate = vi.fn(async () => ({ data: { outcome: 'claimed', issue: { id: 'i', identifier: 'P-1' }, claimId: 'c', line: 'claimed P-1' }, error: null }))
      await commandClaim(env, logs().out, ['--fingerprint-from', `${path}(12,3): error TS2345: Argument`, '--title', 't', '--project', 'P'], { api: api(claimOrCreate), sessionId: 's', context, projectKey: null })
      hashes.push((claimOrCreate.mock.calls[0] as any)[1].fingerprint)
    }
    expect(hashes[0]).toBe(hashes[1])
  })

  it('prints who holds the Issue and how to wait when refused', async () => {
    const { out, lines } = logs()
    const claimOrCreate = vi.fn(async () => ({
      data: null,
      error: { code: 'ISSUE_CLAIMED', message: 'claimed', details: { issue: { identifier: 'PROJ-9' }, holder: { label: 'codex on foxy-boxy (session ex_a, 4 min)' } } },
    }))
    const code = await commandClaim(env, out, base, { api: api(claimOrCreate), sessionId: 'ex_me', context, projectKey: null })
    expect(code).toBe(1)
    expect(lines).toEqual(['held PROJ-9 by codex on foxy-boxy (session ex_a, 4 min); wait with: eight76 wait --issue PROJ-9, or join with --join'])
  })

  it('refuses without a title, a session, a repository or a project', async () => {
    expect(await commandClaim(env, logs().out, ['--fingerprint-from', 'x'], {})).toBe(2)
    const noSession = logs()
    expect(await commandClaim(env, noSession.out, base, { api: api(vi.fn()), sessionId: null, context, projectKey: null })).toBe(1)
    expect(noSession.lines[0]).toContain('No current session')
    const noRepo = logs()
    expect(await commandClaim(env, noRepo.out, base, { api: api(vi.fn()), sessionId: 's', context: {}, projectKey: null })).toBe(1)
    const noProject = logs()
    expect(await commandClaim(env, noProject.out, base.filter((_, i) => i < 6), { api: api(vi.fn()), sessionId: 's', context, projectKey: null })).toBe(1)
    expect(noProject.lines[0]).toContain('No project')
  })
})

describe('heldLine', () => {
  it('falls back to the error code and message for other refusals', () => {
    expect(heldLine({ code: 'SCOPE_CONFLICT', message: 'overlaps' })).toBe('Error [SCOPE_CONFLICT]: overlaps')
  })
})

describe('eight76 wait --issue', () => {
  it('prints the release line and exits 0', async () => {
    const { out, lines } = logs()
    const call = vi.fn(async () => ({ released: true, line: 'PROJ-9 is no longer claimed.' }))
    expect(await commandWaitIssue(env, out, ['--issue', 'PROJ-9'], { call })).toBe(0)
    expect(lines).toEqual(['PROJ-9 is no longer claimed.'])
    expect(call).toHaveBeenCalledTimes(1)
  })
  it('exits 2 when the claim outlives the timeout and 1 when the daemon is down', async () => {
    const still = logs()
    expect(await commandWaitIssue(env, still.out, ['--issue', 'PROJ-9', '--timeout', '0'], { call: async () => ({ released: false, line: 'x' }) })).toBe(2)
    const down = logs()
    expect(await commandWaitIssue(env, down.out, ['--issue', 'PROJ-9'], { call: async () => { throw new Error('ENOENT') } })).toBe(1)
    expect(down.lines[0]).toContain('daemon is not running')
  })
  it('needs an Issue key', async () => {
    expect(await commandWaitIssue(env, logs().out, ['--issue'], {})).toBe(2)
  })
})
