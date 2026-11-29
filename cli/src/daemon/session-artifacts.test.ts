import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSession, RuntimeCapabilities } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import type { DaemonApi, DaemonCommand } from './api.js'
import { startCommandChannel } from './command-channel.js'
import { commandResume } from './resume-command.js'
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
    const channel = startCommandChannel({
      api: () => api({ capabilities: async () => caps, commands, ackCommand }),
      machineId: 'host',
      launchResume,
      log: () => {},
      intervalMs: 3_600_000,
    })
    await channel.tick()
    expect(commands).not.toHaveBeenCalled()
    caps = { ...off, remoteContinue: true }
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
