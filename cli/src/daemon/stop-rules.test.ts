import { describe, expect, it } from 'vitest'

import { PROTECTED_PROCESS_RULES } from '@876/projects'

import {
  decideStop,
  IDLE_WINDOW_MS,
  SESSION_ENDED_GRACE_MS,
  type StopSubject,
} from './stop-rules.js'

const NOW = 10_000_000_000
const ended = NOW - 60 * 60_000

const subject = (overrides: Partial<StopSubject> = {}): StopSubject => ({
  pid: 4242,
  startTime: '900',
  name: 'node',
  args: ['node', 'server.js'],
  parents: [{ name: 'bash' }],
  owner: { kind: 'managed', executionId: 'exe_1', endedAt: ended },
  cwdExists: true,
  idleForMs: IDLE_WINDOW_MS,
  busyChildren: 0,
  ...overrides,
})

/** One row per protected rule: the process (and parents) that triggers it. */
const PROTECTED_CASES: Record<
  (typeof PROTECTED_PROCESS_RULES)[number],
  Partial<StopSubject>
> = {
  'init process': { pid: 1, name: 'systemd', args: ['/sbin/init'] },
  'T3 server': { name: 'node', args: ['node', '/opt/t3/bin/t3.mjs', 'serve'] },
  cloudflared: { name: 'cloudflared', args: ['cloudflared', 'tunnel', 'run'] },
  'VS Code or code-server': { name: 'code-server', args: ['code-server'] },
  'VS Code agent host': {
    name: 'node',
    args: ['node', '/home/dev/.vscode-server/bin/abc/out/server-main.js'],
  },
  'VS Code terminal': {
    name: 'claude',
    args: ['claude'],
    parents: [{ name: 'bash' }, { name: 'code' }],
  },
  sshd: { name: 'sshd', args: ['sshd: root@pts/0'] },
  systemd: {
    name: 'systemd-journald',
    args: ['/lib/systemd/systemd-journald'],
  },
  '876 daemon': { name: 'node', args: ['node', '/usr/bin/eight76 daemon run'] },
  'Codex app-server': { name: 'codex', args: ['codex', 'app-server'] },
  'opencode serve': {
    name: 'opencode',
    args: ['opencode', 'serve', '--port', '4096'],
  },
  'attached terminal session': {
    name: 'claude',
    args: ['claude'],
    parents: [{ name: 'bash' }, { name: 'tmux: server' }],
  },
}

describe('safe-to-stop rule: protected list', () => {
  it('has a case for every protected rule', () => {
    expect(Object.keys(PROTECTED_CASES).sort()).toEqual(
      [...PROTECTED_PROCESS_RULES].sort()
    )
  })

  for (const rule of PROTECTED_PROCESS_RULES)
    it(`never stops: ${rule}`, () => {
      // Every other condition would allow a stop; protection still wins.
      expect(decideStop(subject(PROTECTED_CASES[rule]), NOW)).toEqual({
        decision: 'protected',
        reason: rule,
      })
    })

  it('protects the daemon itself by pid', () => {
    expect(decideStop(subject({ pid: process.pid }), NOW).decision).toBe(
      'protected'
    )
  })
})

describe('safe-to-stop rule: owner and idleness', () => {
  it('reaps an ended managed launch that has been idle for 10 minutes', () => {
    expect(decideStop(subject(), NOW)).toEqual({
      decision: 'reap',
      reason: 'its managed Execution exe_1 ended; idle for 10 min',
    })
  })

  it('keeps a managed process whose Execution still runs', () => {
    expect(
      decideStop(
        subject({
          owner: { kind: 'managed', executionId: 'exe_1', endedAt: null },
        }),
        NOW
      )
    ).toEqual({ decision: 'keep', reason: 'owner still running' })
  })

  it('makes an observed process a candidate only 10 minutes after its session ended', () => {
    const observed = (endedAt: number | null) =>
      decideStop(
        subject({ owner: { kind: 'observed', executionId: 'exe_2', endedAt } }),
        NOW
      )
    expect(observed(NOW - SESSION_ENDED_GRACE_MS + 1)).toEqual({
      decision: 'keep',
      reason: 'session ended less than 10 min ago',
    })
    expect(observed(NOW - SESSION_ENDED_GRACE_MS)).toEqual({
      decision: 'candidate',
      reason: 'its session exe_2 ended 10 min ago; idle for 10 min',
    })
    expect(observed(null)).toEqual({
      decision: 'keep',
      reason: 'owner still running',
    })
  })

  it('never reaps an observed process, even when its owner ended', () => {
    expect(
      decideStop(
        subject({
          owner: { kind: 'observed', executionId: 'exe_2', endedAt: ended },
        }),
        NOW
      ).decision
    ).toBe('candidate')
  })

  it('keeps an unlinked process whose working directory exists', () => {
    expect(decideStop(subject({ owner: { kind: 'unknown' } }), NOW)).toEqual({
      decision: 'keep',
      reason: 'owner unknown',
    })
  })

  it('makes an unlinked process a candidate when its working directory is gone', () => {
    expect(
      decideStop(subject({ owner: { kind: 'unknown' }, cwdExists: false }), NOW)
    ).toEqual({
      decision: 'candidate',
      reason: 'its working directory no longer exists; idle for 10 min',
    })
  })

  it('keeps a process that has not been idle for 10 minutes or was never sampled', () => {
    expect(decideStop(subject({ idleForMs: IDLE_WINDOW_MS - 1 }), NOW)).toEqual(
      {
        decision: 'keep',
        reason:
          'its managed Execution exe_1 ended, but it has not been idle for 10 min',
      }
    )
    expect(decideStop(subject({ idleForMs: null }), NOW).decision).toBe('keep')
  })

  it('keeps a process with busy children', () => {
    expect(decideStop(subject({ busyChildren: 2 }), NOW)).toEqual({
      decision: 'keep',
      reason:
        'its managed Execution exe_1 ended, but 2 child processes are busy',
    })
  })
})
