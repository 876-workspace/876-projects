import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSession, RuntimeCapabilities } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import type { DaemonApi, DaemonCommand } from './api.js'
import { startCommandChannel } from './command-channel.js'
import { CAPABILITIES_TTL_MS } from './poll-backoff.js'
import { commandResume, type ResumeDeps } from './resume-command.js'
import {
  buildResumeMetadata,
  formatResumeCommand,
  identifySession,
  resumeCommandFor,
} from './resume.js'
import { createSessionArtifacts, findTranscript } from './session-artifacts.js'

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-artifacts-'))
  await mkdir(join(home, '.claude', 'projects', '-work'), { recursive: true })
  await writeFile(
    join(home, '.claude', 'projects', '-work', 'sess1.jsonl'),
    '{}\n'
  )
})
afterEach(() => rm(home, { recursive: true, force: true }))

const off: RuntimeCapabilities = {
  transcriptUpload: false,
  remoteContinue: false,
  cloudRunners: false,
  modelGuidance: false,
  traceRetentionDays: null,
}
const entry = {
  nativeRef: 'claude-code:sess1',
  launch: null,
  cwd: '/work',
  executionId: 'agex_1',
}
const session = {
  projectId: 'prj_1',
  runId: 'run_1',
} as unknown as AgentSession

function api(parts: Partial<DaemonApi>): DaemonApi {
  return {
    session: async () => null,
    wholeSession: async () => null,
    reports: async () => [],
    briefScope: async () => null,
    deliver: async () => ({ ok: true }),
    ...parts,
  }
}

describe('resume metadata', () => {
  it('uses the documented resume form per harness', () => {
    expect(resumeCommandFor('claude-code', 'abc')).toEqual([
      'claude',
      '--resume',
      'abc',
    ])
    expect(resumeCommandFor('codex', 'abc')).toEqual(['codex', 'resume', 'abc'])
    expect(resumeCommandFor('opencode', 'abc')).toEqual([
      'opencode',
      'run',
      '--session',
      'abc',
    ])
    expect(resumeCommandFor('cursor', 'abc')).toEqual([
      'cursor-agent',
      '--resume',
      'abc',
    ])
    expect(resumeCommandFor('goose', 'abc')).toBeNull()
  })
  it('identifies a managed Claude launch by its --session-id', () => {
    expect(
      identifySession({
        nativeRef: null,
        launch: { command: ['/usr/bin/claude', '--session-id', 'u1', '-p'] },
      })
    ).toEqual({ harness: 'claude', nativeSessionId: 'u1' })
  })
  it('prints cd, parent and command on one line', () => {
    const resume = buildResumeMetadata(
      { harness: 'claude-code', nativeSessionId: 's' },
      '/my dir'
    )!
    expect(formatResumeCommand(resume, 'agex_p')).toBe(
      "cd '/my dir' && PROJECTS_PARENT_SESSION=agex_p claude --resume s"
    )
  })
})

describe('session artifacts', () => {
  it('Community records only the transcript path and never uploads', async () => {
    const upload = vi.fn(async () => true)
    const run = createSessionArtifacts({
      homeDir: home,
      api: () => api({ capabilities: async () => off }),
      upload,
    })
    const metadata = await run(entry as never, session)
    expect(metadata).toMatchObject({
      resume: { command: ['claude', '--resume', 'sess1'] },
      transcriptPath: join(home, '.claude/projects/-work/sess1.jsonl'),
    })
    expect(metadata).not.toHaveProperty('transcriptUpload')
    expect(upload).not.toHaveBeenCalled()
  })

  it('uploads only when capability, org feature and project policy all allow it', async () => {
    const on = { ...off, transcriptUpload: true }
    const cases: [boolean, string | null, boolean][] = [
      [false, 'redacted', false],
      [true, 'metadata-only', false],
      [true, 'off', false],
      [true, 'redacted', true],
    ]
    for (const [feature, policy, uploads] of cases) {
      const upload = vi.fn(async () => true)
      const run = createSessionArtifacts({
        homeDir: home,
        api: () =>
          api({
            capabilities: async () => on,
            transcriptCaptureEnabled: async () => feature,
            capturePolicy: async () => policy,
          }),
        upload,
      })
      const metadata = await run(entry as never, session)
      expect(upload.mock.calls.length > 0, `${feature}/${policy}`).toBe(uploads)
      expect(metadata?.transcriptUpload).toBe(uploads ? 'uploaded' : undefined)
    }
  })

  it('caches capabilities for ten minutes', async () => {
    const capabilities = vi.fn(async () => off)
    let now = 0
    const run = createSessionArtifacts({
      homeDir: home,
      api: () => api({ capabilities }),
      now: () => now,
    })
    await run(entry as never, session)
    await run(entry as never, session)
    expect(capabilities).toHaveBeenCalledTimes(1)
    now = 11 * 60_000
    await run(entry as never, session)
    expect(capabilities).toHaveBeenCalledTimes(2)
  })

  it('says why no resume command exists for an unverified harness', async () => {
    const run = createSessionArtifacts({ homeDir: home, api: () => null })
    expect(
      await run({ ...entry, nativeRef: 'gemini:g1' } as never, session)
    ).toMatchObject({
      resumeUnavailable: 'no verified resume command for gemini',
    })
  })

  it('finds Codex transcripts by session id and records goal state in metadata', async () => {
    const dir = join(home, '.codex/sessions/2026/11/09')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'rollout-2026-11-09T00-00-00-cx9.jsonl'),
      `${JSON.stringify({
        type: 'response_item',
        payload: { type: 'custom_tool_call', name: 'create_goal' },
      })}\n`
    )
    expect(await findTranscript(home, 'codex', 'cx9')).toBe(
      join(dir, 'rollout-2026-11-09T00-00-00-cx9.jsonl')
    )
    const run = createSessionArtifacts({ homeDir: home, api: () => null })
    const asked = { ...entry, launch: { command: [], goalRequested: true } }
    expect(
      await run({ ...asked, nativeRef: 'codex:cx9' } as never, session)
    ).toMatchObject({
      goal: 'created',
      transcriptPath: join(dir, 'rollout-2026-11-09T00-00-00-cx9.jsonl'),
    })
    expect(
      await run({ ...asked, nativeRef: 'codex:missing_id' } as never, session)
    ).toMatchObject({
      goal: 'unknown',
    })
  })

  it('records no goal state for a Codex worker that was not asked for a goal', async () => {
    const dir = join(home, '.codex/sessions/2026/11/09')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'rollout-2026-11-09T00-00-00-cx10.jsonl'),
      `${JSON.stringify({ type: 'event_msg', payload: { type: 'user_message' } })}\n`
    )
    const run = createSessionArtifacts({ homeDir: home, api: () => null })
    const metadata = await run(
      { ...entry, nativeRef: 'codex:cx10' } as never,
      session
    )
    expect(metadata).toHaveProperty('transcriptPath')
    expect(metadata).not.toHaveProperty('goal')
    expect(
      await run(
        {
          ...entry,
          nativeRef: 'codex:cx10',
          launch: { command: [], goalRequested: true },
        } as never,
        session
      )
    ).toMatchObject({ goal: 'missing' })
  })
})

describe('eight76 resume', () => {
  const out = () => {
    const lines: string[] = []
    return { lines, log: (m: string) => lines.push(m) }
  }
  const withResume = (cwd: string) =>
    ({
      parentId: 'agex_p',
      runtime: {
        provider: '876-daemon',
        authority: 'observed',
        accessMode: null,
        metadata: {
          resume: {
            harness: 'claude-code',
            nativeSessionId: 's',
            cwd,
            command: ['claude', '--resume', 's'],
          },
        },
      },
    }) as unknown as AgentSession
  const host: HostEnvironment = {
    homeDir: '/x',
    pathDirs: [],
    platform: 'linux',
    pathSeparator: ':',
  }

  const rexSession = (harness: string, command: string[]) =>
    ({
      id: 'agex_rex',
      parentId: 'agex_p',
      runId: 'run_1',
      briefId: 'brf_1',
      runtime: {
        provider: 'rex',
        authority: 'projects',
        accessMode: 'standard',
        attemptNumber: 1,
        metadata: {
          deadlineAt: '2026-12-21T00:00:00.000Z',
          resume: {
            harness,
            nativeSessionId: 's',
            cwd: home,
            command,
          },
        },
      },
    }) as unknown as AgentSession
  const rexDeps = (launched: unknown[]) => {
    const api = {
      baseUrl: 'https://projects.example.test',
      organizationId: 'org_1',
      projects: {
        agentSessions: {
          retrieve: vi.fn(async () => ({ data: null, error: null })),
        },
        delivery: {
          delegation: {
            restart: vi.fn(async () => ({
              data: {
                restarted: true,
                attemptNumber: 2,
                previousRuntimeBindingId: 'agex_rex:1',
              },
              error: null,
            })),
            runtimeUpdate: vi.fn(async () => ({
              data: { updated: true },
              error: null,
            })),
          },
        },
      },
      launch: {
        issueDelegationToken: vi.fn(async () => ({
          data: { id: 'tok_1', token: 'delegated-secret', expiresAt: 1 },
          error: null,
        })),
      },
    }
    const deps: ResumeDeps = {
      api: api as never,
      env: { PATH: '/usr/bin', HOME: home },
      rexClient: { list: vi.fn(async () => []) } as never,
      runInRex: vi.fn(async (launch) => {
        launched.push(launch)
        return { blockRef: 'block:1234', pid: 4321 }
      }) as never,
    }
    return { api, deps }
  }

  it('--print gives a working command for a Claude Code session', async () => {
    const o = out()
    expect(
      await commandResume(host, o, ['agex_1', '--print'], async () =>
        withResume(home)
      )
    ).toBe(0)
    expect(o.lines[0]).toBe(
      `cd ${home} && PROJECTS_PARENT_SESSION=agex_p claude --resume s`
    )
    expect(o.lines).toHaveLength(2)
  })
  it.each([
    ['claude-code', ['claude', '--resume', 's']],
    ['codex', ['codex', 'resume', 's']],
    ['opencode', ['opencode', 'run', '--session', 's']],
  ] as const)('builds a %s resume in Rex as attempt 2', async (harness, command) => {
    const launched: unknown[] = []
    const { api, deps } = rexDeps(launched)
    const o = out()
    expect(
      await commandResume(
        host,
        o,
        ['agex_rex'],
        async () => rexSession(harness, [...command]),
        deps
      )
    ).toBe(0)
    expect(launched).toEqual([
      expect.objectContaining({
        executionId: 'agex_rex',
        label: 'agex_rex#2',
        cwd: home,
        command: expect.arrayContaining([...command]),
        env: expect.objectContaining({
          PROJECTS_EXECUTION_ID: 'agex_rex',
          PROJECTS_DELEGATION_TOKEN: 'delegated-secret',
        }),
      }),
    ])
    expect(api.projects.delivery.delegation.restart).toHaveBeenCalledWith(
      'org_1',
      'agex_rex',
      { reason: 'resume requested' }
    )
    expect(
      api.projects.delivery.delegation.runtimeUpdate
    ).toHaveBeenCalledWith(
      'org_1',
      'agex_rex',
      expect.objectContaining({
        provider: 'rex',
        runtimeStatus: 'running',
        metadata: {
          rexRef: 'block:1234',
          rexAttempt: 2,
          deadlineAt: '2026-12-21T00:00:00.000Z',
        },
      })
    )
  })
  it('keeps process resume on spawn instead of refusing a stopped process session', async () => {
    const spawned: { command: string[]; cwd: string; env: Record<string, string> }[] = []
    const fakeSpawn = vi.fn((command: string, args: string[], options: {
      cwd: string
      env: Record<string, string>
    }) => {
      spawned.push({ command: [command, ...args], cwd: options.cwd, env: options.env })
      return {
        on: (event: string, handler: (code: number) => void) => {
          if (event === 'exit') handler(0)
        },
      }
    }) as never
    expect(
      await commandResume(
        host,
        out(),
        ['agex_1'],
        async () => withResume(home),
        { spawn: fakeSpawn, env: { PATH: '/usr/bin', HOME: home } }
      )
    ).toBe(0)
    expect(spawned).toEqual([
      {
        command: ['claude', '--resume', 's'],
        cwd: home,
        env: {
          PATH: '/usr/bin',
          HOME: home,
          PROJECTS_PARENT_SESSION: 'agex_p',
        },
      },
    ])
  })
  it('uses the attempt allocated by Projects for the Rex label', async () => {
    const launched: unknown[] = []
    const { api, deps } = rexDeps(launched)
    api.projects.delivery.delegation.restart.mockResolvedValueOnce({
      data: {
        restarted: true,
        attemptNumber: 4,
        previousRuntimeBindingId: 'agex_rex:3',
      },
      error: null,
    })

    expect(
      await commandResume(
        host,
        out(),
        ['agex_rex'],
        async () => rexSession('claude-code', ['claude', '--resume', 's']),
        deps
      )
    ).toBe(0)
    expect(launched).toEqual([
      expect.objectContaining({ label: 'agex_rex#4' }),
    ])
  })
  it('returns a typed invalid-config failure when Rex is unavailable', async () => {
    const launched: unknown[] = []
    const { deps } = rexDeps(launched)
    deps.runInRex = vi.fn(async () => {
      throw new (await import('../runtimes/rex-runner.js')).RexLaunchError(
        'rex-unavailable',
        'Rex is unavailable'
      )
    }) as never
    const o = out()
    expect(
      await commandResume(
        host,
        o,
        ['agex_rex'],
        async () => rexSession('claude-code', ['claude', '--resume', 's']),
        deps
      )
    ).toBe(1)
    expect(JSON.parse(o.lines[0]!)).toMatchObject({
      ok: false,
      reason: 'invalid-config',
      error: 'Rex is unavailable',
    })
  })
  it('explains a missing record and a missing directory', async () => {
    const o = out()
    expect(
      await commandResume(
        host,
        o,
        ['agex_1', '--print'],
        async () => ({ runtime: null }) as never
      )
    ).toBe(1)
    expect(o.lines[0]).toContain('No resume command is recorded')
    const o2 = out()
    expect(
      await commandResume(host, o2, ['agex_1', '--print'], async () =>
        withResume('/no/such/dir')
      )
    ).toBe(1)
    expect(o2.lines[0]).toContain('no longer exists')
  })
})

describe('command channel', () => {
  const command: DaemonCommand = {
    id: 'cmd_1',
    kind: 'resume',
    executionId: 'agex_1',
  }
  it('is silent without remoteContinue and acknowledges commands with it', async () => {
    const commands = vi.fn(async () => [command])
    const ackCommand = vi.fn(async () => true)
    const launchResume = vi.fn(async () => true)
    let caps = off
    let now = 0
    const channel = startCommandChannel({
      api: () => api({ capabilities: async () => caps, commands, ackCommand }),
      machineId: 'host',
      launchResume,
      log: () => {},
      intervalMs: 3_600_000,
      now: () => now,
    })
    await channel.tick()
    expect(commands).not.toHaveBeenCalled()
    caps = { ...off, remoteContinue: true }
    // Capabilities are kept until they expire.
    now = CAPABILITIES_TTL_MS
    await channel.tick()
    expect(commands).toHaveBeenCalledWith('host', expect.any(AbortSignal))
    expect(launchResume).toHaveBeenCalledWith(command)
    expect(ackCommand).toHaveBeenCalledWith('cmd_1')
    channel.stop()
  })
  it('does not acknowledge a command it could not start', async () => {
    const ackCommand = vi.fn(async () => true)
    const channel = startCommandChannel({
      api: () =>
        api({
          capabilities: async () => ({ ...off, remoteContinue: true }),
          commands: async () => [command],
          ackCommand,
        }),
      machineId: 'host',
      launchResume: async () => false,
      log: () => {},
      intervalMs: 3_600_000,
    })
    await channel.tick()
    expect(ackCommand).not.toHaveBeenCalled()
    channel.stop()
  })
})
