import { chmodSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSession } from '@876/projects'
import { createDaemonClient, daemonPaths } from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../env.js'
import type { DaemonApi } from './api.js'
import { buildWorkerPreamble, type DelegationApi } from './delegations.js'
import { runDaemon, type RunningDaemon } from './index.js'
import { writeProfilesConfig } from './profiles.js'

const TIMING = {
  pollMs: 40,
  scanMs: 200,
  heartbeatMs: 60_000,
  admissionMs: 100,
  startupWindowMs: 60_000,
  startupPollMs: 60_000,
  reportWaitMs: 100,
  reportPollMs: 20,
  killGraceMs: 200,
}

const PROBES = {
  probeVersion: async () => '1.0.0',
  probeMcp: async () => null,
  listModels: async () => ['gpt-5.4', 'gpt-5.1'],
}

const daemonApi = {
  session: async () =>
    ({
      processStatus: 'connected',
      endedAt: null,
      state: 'active',
      children: [],
      currentTask: null,
      note: null,
      lastActivityAt: null,
    }) as unknown as AgentSession,
  reports: async () => [],
  briefScope: async () => ({ scopePaths: ['src'], forbiddenPaths: [] }),
  deliver: async () => ({ ok: true as const }),
} satisfies DaemonApi

const ok = <T>(data: T) => ({ data, error: null })

type StoredExecution = {
  id: string
  runId: string
  briefId: string
  parentExecutionId: string
  role: string
  taskId?: string
  assignedIssueId?: string
  rawProfile?: string | null
  continuationNote?: string | null
}

/** A Projects API double that records writes; cast once at this boundary. */
function fakeApi(executions: StoredExecution[]) {
  const store = new Map(
    executions.map((execution) => [execution.id, execution])
  )
  const routeHealth: Record<string, unknown>[] = []
  const upserts: Record<string, unknown>[] = []
  const created: Record<string, unknown>[] = []
  const runtimeUpdates: { id: string; body: Record<string, unknown> }[] = []
  const now = () => Math.floor(Date.now() / 1000)
  const api = {
    organizationId: 'org_test',
    projects: {
      delivery: {
        executions: {
          retrieve: async (_org: string, id: string) => {
            const execution = store.get(id)
            return execution
              ? ok({
                  rawModelIdentifier: null,
                  rawReasoningEffort: null,
                  harnessKey: null,
                  ...execution,
                })
              : { data: null, error: { message: 'not found' } }
          },
        },
        briefs: {
          retrieve: async () =>
            ok({
              id: 'brf_42',
              key: 'PRJ-42',
              title: 'Test Brief',
              objective: 'Complete the task',
              scopePaths: ['src/'],
              forbiddenPaths: [],
            }),
        },
        delegation: {
          runtimeUpdate: async (
            _org: string,
            id: string,
            body: Record<string, unknown>
          ) => {
            runtimeUpdates.push({ id, body })
            return ok({ updated: true })
          },
        },
        routeHealth: {
          list: async () =>
            ok({
              data: routeHealth.filter(
                (r) => r.resetAt === null || (r.resetAt as number) > now()
              ),
            }),
          upsert: async (_org: string, body: Record<string, unknown>) => {
            upserts.push(body)
            routeHealth.push(body)
            return ok(body)
          },
        },
        delegations: {
          create: async (_org: string, body: Record<string, unknown>) => {
            created.push(body)
            const id = `exec_fallback_${created.length}`
            store.set(id, {
              id,
              runId: 'run_test',
              role: 'implementer',
              ...body,
            } as StoredExecution)
            return ok({ executionId: id })
          },
        },
      },
      agentConfiguration: {
        routing: async () =>
          ok({
            policy: { profilesByRole: { implementer: ['fast', 'slow'] } },
          }),
      },
    },
    launch: {
      issueDelegationToken: async () =>
        ok({ id: 'tok_1', token: 'secret-token', expiresAt: now() + 7200 }),
      refreshDelegationToken: async () => ok({ expiresAt: now() + 7200 }),
      revokeDelegationToken: vi.fn(async () => ok(true)),
      revokeObserverCredential: async () => ok(true),
      registerObserver: async () => ok({ id: 'obs_1' }),
      mintObserverCredential: async () =>
        ok({ id: 'cred_1', token: 'otlp', expiresAt: now() + 7200 }),
      runtimeOtlpEndpoint: () => 'http://localhost/otlp',
    },
  }
  return {
    api: api as unknown as DelegationApi,
    launch: api.launch,
    upserts,
    created,
    runtimeUpdates,
  }
}

const initial: StoredExecution = {
  id: 'exec_initial',
  runId: 'run_test',
  briefId: 'brf_42',
  parentExecutionId: 'exec_parent',
  role: 'implementer',
}

describe('buildWorkerPreamble', () => {
  const brief = {
    key: 'PRJ-42',
    title: 'Refactor parser',
    id: 'brf_123',
    objective: 'Improve parser performance by 20%',
    scopePaths: ['src/parser.ts', 'src/lexer.ts'],
    forbiddenPaths: ['src/legacy/**'],
  }

  it('matches guidance/runtime-text.md §2 without a continuation note', () => {
    expect(buildWorkerPreamble({ brief, cwd: '/path/to/project' })).toBe(
      'You are a delegated worker for 876 Projects on Brief PRJ-42 ("Refactor parser"), id brf_123.\n' +
        'First call the 876-projects tool brief_context with brief "brf_123". It is your full assignment and records you on the Brief.\n' +
        'Objective: Improve parser performance by 20%\n' +
        'Scope: src/parser.ts, src/lexer.ts. Do not edit: src/legacy/**.\n' +
        'Work in /path/to/project. Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.\n' +
        'Before you stop for any reason, call execution_report_submit (status final, or partial naming the blocker), then session_end.\n' +
        'If the 876 tools are unavailable, do the work anyway and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.'
    )
  })

  it('adds the continuation line and fills empty fields', () => {
    const text = buildWorkerPreamble({
      brief: { ...brief, objective: null, scopePaths: [], forbiddenPaths: [] },
      cwd: '/w',
      continuationNote: 'fallback after quota on fast',
    })
    expect(text).toContain('Objective: as the Brief says')
    expect(text).toContain(
      'Scope: as the Brief says. Do not edit: nothing listed.'
    )
    expect(text).toContain(
      'This continues earlier work on the same Brief: fallback after quota on fast Continue from the existing changes; do not start over.'
    )
  })
})

describe('managed delegations through the daemon', () => {
  let home: string
  let work: string
  let env: Record<string, string>
  let daemons: RunningDaemon[] = []

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-delegation-home-'))
    work = await mkdtemp(join(tmpdir(), '876-delegation-work-'))
    const bin = join(work, 'bin')
    await mkdir(bin)
    // The fake codex hits its quota on gpt-5.4 and succeeds on any other model.
    const harness = join(work, 'fake-harness.js')
    await writeFile(
      harness,
      `const args = process.argv.slice(2)
require('node:fs').writeFileSync(
  ${JSON.stringify(join(work, 'launch.json'))},
  JSON.stringify({ args, env: process.env })
)
if (args.includes('gpt-5.4')) {
  console.error('RESOURCE_EXHAUSTED (429): Individual quota reached for model gpt-5.4. Resets in 160h28m')
  process.exit(1)
}
console.log('ran ' + args.join(' '))
`
    )
    const codex = join(bin, 'codex')
    await writeFile(
      codex,
      `#!/bin/sh\nexec "${process.execPath}" "${harness}" "$@"\n`
    )
    chmodSync(codex, 0o755)
    env = {
      ...(process.env as Record<string, string>),
      PATH: `${bin}:${process.env.PATH}`,
      HOME: home,
    }
    await writeProfilesConfig({ homeDir: home } as HostEnvironment, {
      profiles: {
        fast: { harness: 'codex', model: 'gpt-5.4' },
        slow: { harness: 'codex', model: 'gpt-5.1' },
      },
    })
  })

  afterEach(async () => {
    for (const daemon of daemons) await daemon.stop()
    daemons = []
    await rm(home, { recursive: true, force: true })
    await rm(work, { recursive: true, force: true })
  })

  async function startDaemon(
    fake: ReturnType<typeof fakeApi>,
    probes = PROBES
  ) {
    const daemon = await runDaemon({
      homeDir: home,
      env,
      version: 'test',
      timing: TIMING,
      api: () => daemonApi,
      delegationApi: fake.api,
      probes,
    })
    if (!daemon) throw new Error('daemon did not start')
    daemons.push(daemon)
    return createDaemonClient(daemonPaths(home, env).socket)
  }

  async function waitFor(done: () => boolean) {
    const deadline = Date.now() + 10_000
    while (!done() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 50))
    expect(done()).toBe(true)
  }

  it('suspends the route on quota output and launches exactly one fallback', async () => {
    const fake = fakeApi([initial])
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: true, profile: 'fast' })

    await waitFor(() => fake.created.length > 0)
    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0]).toMatchObject({
      harnessKey: 'codex',
      model: 'gpt-5.4',
      status: 'suspended',
      reason: 'quota',
      observedByExecutionId: 'exec_initial',
    })
    expect(fake.upserts[0]!.resetAt as number).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 160 * 3600
    )
    expect(fake.created).toEqual([
      {
        parentExecutionId: 'exec_parent',
        briefId: 'brf_42',
        role: 'implementer',
        continuationNote: 'fallback after quota on fast',
      },
    ])

    const { event } = await client.call('events.next', {
      executionId: 'exec_fallback_1',
      timeoutMs: 5000,
    })
    expect(event).toMatchObject({ executionId: 'exec_fallback_1' })
    expect(fake.created).toHaveLength(1)
    expect(fake.upserts).toHaveLength(1)
    expect(fake.launch.revokeDelegationToken).toHaveBeenCalledTimes(2)
  }, 20_000)

  it('does not fall back when the delegation named a target', async () => {
    const fake = fakeApi([{ ...initial, rawProfile: 'fast' }])
    const client = await startDaemon(fake)

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    await waitFor(() => fake.upserts.length > 0)
    const { event } = await client.call('events.next', {
      executionId: 'exec_initial',
      timeoutMs: 5000,
    })
    expect(event).not.toBeNull()
    expect(fake.created).toHaveLength(0)
  }, 20_000)

  it('forwards the worker credentials to the Codex MCP server', async () => {
    const fake = fakeApi([{ ...initial, rawProfile: 'slow' }])
    const client = await startDaemon(fake)

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    const { event } = await client.call('events.next', {
      executionId: 'exec_initial',
      timeoutMs: 5000,
    })
    expect(event).not.toBeNull()

    const launched = JSON.parse(
      await readFile(join(work, 'launch.json'), 'utf8')
    ) as { args: string[]; env: Record<string, string> }
    expect(launched.args.slice(0, 2)).toEqual([
      '-c',
      expect.stringMatching(/^mcp_servers\.876-projects\.env_vars=\[/),
    ])
    const forwarded = JSON.parse(launched.args[1]!.split('=')[1]!) as string[]
    expect(forwarded).toEqual(
      expect.arrayContaining([
        'PROJECTS_DELEGATION_TOKEN',
        'PROJECTS_EXECUTION_ID',
        'PROJECTS_RUN_ID',
        'PROJECTS_BRIEF_ID',
        'INIT_CWD',
      ])
    )
    for (const name of forwarded) expect(launched.env[name]).toBeDefined()
    expect(launched.env.PROJECTS_DELEGATION_TOKEN).toBe('secret-token')
    expect(launched.args[2]).toBe('exec')
  }, 20_000)

  it('does not suspend or fall back on other failures', async () => {
    const fake = fakeApi([initial])
    const client = await startDaemon(fake)
    await writeFile(
      join(work, 'fake-harness.js'),
      "console.error('segfault'); process.exit(3)\n"
    )

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    const { event } = await client.call('events.next', {
      executionId: 'exec_initial',
      timeoutMs: 5000,
    })
    expect(event).not.toBeNull()
    expect(fake.upserts).toHaveLength(0)
    expect(fake.created).toHaveLength(0)
  }, 20_000)

  it('records startup_failed when preflight fails and starts no process', async () => {
    const fake = fakeApi([{ ...initial, rawProfile: 'fast' }])
    const client = await startDaemon(fake, {
      ...PROBES,
      listModels: async () => ['gpt-5.1'],
    })

    const result = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(result).toMatchObject({ ok: false, code: 'invalid-model' })
    expect(fake.runtimeUpdates).toEqual([
      {
        id: 'exec_initial',
        body: expect.objectContaining({ runtimeStatus: 'startup_failed' }),
      },
    ])
    const { processes } = await client.call('status', {})
    expect(processes).toHaveLength(0)
  })
})
