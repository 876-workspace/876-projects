import { chmodSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  onTestFinished,
} from 'vitest'

import {
  DELEGATION_REJECT_REASONS,
  type AgentSessionStatus,
  type DelegationRejectReason,
} from '@876/projects'
import { createDaemonClient, daemonPaths } from '@876/projects/agent-daemon'

import { CANONICAL_PROJECTS_MCP } from '../canonical.js'
import type { DaemonApi } from './api.js'
import {
  clearLiveCaptureCache,
  delegationRulesCachePath,
  startDelegation,
  type DelegationApi,
} from './delegations.js'
import { handleRexExit, settleDelegation } from './launch/exit.js'
import type { Engine } from './engine.js'
import type { RexTerminal } from '../runtimes/rex-forwarder.js'
import {
  runDaemon,
  type RunDaemonOptions,
  type RunningDaemon,
} from './index.js'
import { writeAccountsConfig } from './accounts.js'
import { installRefusalRecord, installScope } from './account-refusal.js'
import { machineId } from './machine.js'
import { writeInstalls } from './test-installs.js'
import { startT3Delegation } from './runtimes/t3.js'
import { UsageLedger } from './usage-ledger.js'
import { RexLaunchError, runInRex } from '../runtimes/rex-runner.js'
import { withWholeSession } from './api-fake.js'

vi.mock('../runtimes/rex-runner.js', async (orig) => ({
  ...(await orig<typeof import('../runtimes/rex-runner.js')>()),
  runInRex: vi.fn(),
}))

vi.mock('./runtimes/t3.js', async (importActual) => ({
  ...(await importActual<typeof import('./runtimes/t3.js')>()),
  startT3Delegation: vi.fn(),
}))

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

type DeliveredOp = { kind: string; body: Record<string, unknown> }
function makeDaemonApi(target: DeliveredOp[]): DaemonApi {
  return withWholeSession({
    session: async () =>
      ({
        processStatus: 'connected',
        endedAt: null,
        state: 'active',
        children: [],
        currentTask: null,
        note: null,
        lastActivityAt: null,
      }) as unknown as AgentSessionStatus,
    reports: async () => [],
    briefScope: async () => ({ scopePaths: ['src'], forbiddenPaths: [] }),
    deliver: async (op) => {
      target.push({ kind: op.kind, body: op.body as Record<string, unknown> })
      return { ok: true as const }
    },
  })
}

const ok = <T>(data: T) => ({ data, error: null })

type StoredExecution = {
  id: string
  runId: string
  briefId: string
  parentExecutionId: string
  role: string
  taskId?: string
  assignedIssueId?: string
  requestedAccount?: string
  harnessKey?: string | null
  rawModelIdentifier?: string | null
  rawReasoningEffort?: string | null
  continuationNote?: string | null
  /** What `eight76 delegate --after` recorded when the delegation was created. */
  after?: string[]
}

/** A Projects API double that records writes; cast once at this boundary. */
function fakeApi(
  executions: StoredExecution[],
  preferences: { key: string; value: unknown }[] = [],
  briefObjective = 'Complete the task',
  userId: string | null = null,
  policyRetrieve?: () => Promise<
    | { data: { liveCapture: string }; error: null }
    | { data: null; error: { message: string } }
  >,
  /** Which candidate keys the execution rules refuse; everything else is allowed. */
  refusedByRules: string[] = []
) {
  const store = new Map(
    executions.map((execution) => [execution.id, execution])
  )
  const routeHealth: Record<string, unknown>[] = []
  const upserts: Record<string, unknown>[] = []
  const created: Record<string, unknown>[] = []
  const runtimeUpdates: { id: string; body: Record<string, unknown> }[] = []
  const preferenceQueries: { keys?: string[] }[] = []
  const accessQueries: { keys?: string[] }[] = []
  const eligibilityCalls: {
    id: string
    candidates: {
      key: string
      harness: string
      model: string | null
      accountRef: string | null
    }[]
  }[] = []
  /** Reads that fail: every access read, and the first tries of the settings. */
  const failing = { access: false, settingsTries: 0 }
  const now = () => Math.floor(Date.now() / 1000)
  const api = {
    baseUrl: 'https://projects.example.test',
    organizationId: 'org_test',
    userId,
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
          policyEligibility: async (
            _org: string,
            id: string,
            body: (typeof eligibilityCalls)[number]
          ) => {
            eligibilityCalls.push({ id, candidates: body.candidates })
            return ok({
              object: 'projects.execution-policy-eligibility',
              executionId: id,
              results: body.candidates.map((candidate) =>
                refusedByRules.includes(candidate.key)
                  ? {
                      key: candidate.key,
                      eligible: false,
                      reviewers: [],
                      violations: [
                        {
                          ruleIndex: 0,
                          requirement: 'provider-not-allowed',
                          detail: 'provider deepseek is not allowed',
                          reason:
                            'Restricted code stays with frontier providers.',
                        },
                      ],
                    }
                  : {
                      key: candidate.key,
                      eligible: true,
                      violations: [],
                      reviewers: [],
                    }
              ),
            })
          },
        },
        runs: {
          retrieve: async () => ok({ id: 'run_test', projectId: 'prj_test' }),
        },
        policy: {
          retrieve:
            policyRetrieve ??
            (async () => ok({ liveCapture: 'tool-metadata' })),
        },
        briefs: {
          retrieve: async () =>
            ok({
              id: 'brf_42',
              key: 'PRJ-42',
              title: 'Test Brief',
              objective: briefObjective,
              bodyMarkdown:
                'Detailed brief instructions for offline/no-MCP workers.',
              scopePaths: ['src/'],
              forbiddenPaths: [],
            }),
        },
        delegation: {
          runtimeUpdate: vi.fn(
            async (_org: string, id: string, body: Record<string, unknown>) => {
              runtimeUpdates.push({ id, body })
              return ok({ updated: true })
            }
          ),
        },
        fleet: {
          retrieve: async () =>
            ok({
              suspendedRoutes: routeHealth.filter(
                (r) => r.resetAt === null || (r.resetAt as number) > now()
              ),
            }),
        },
        routeHealth: {
          upsert: async (_org: string, body: Record<string, unknown>) => {
            upserts.push(body)
            routeHealth.push(body)
            return ok(body)
          },
        },
        delegations: {
          list: async (
            _org: string,
            _parent: string,
            query: { taskId?: string }
          ) =>
            ok({
              data: [...store.values()]
                .filter((execution) => execution.id === query.taskId)
                .map((execution) => ({
                  executionId: execution.id,
                  requestedAccount: execution.requestedAccount,
                  ...(execution.after ? { after: execution.after } : {}),
                })),
            }),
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
      preferences: {
        list: async (_org: string, query: { keys?: string[] }) => {
          if (query.keys?.[0] === 'delegation.access.organization') {
            accessQueries.push(query)
            return failing.access
              ? { data: null, error: { message: 'boom' } }
              : ok({
                  preferences: query.keys.map(
                    (key) =>
                      preferences.find((value) => value.key === key) ?? {
                        key,
                        value: 'trusted',
                      }
                  ),
                  unknownKeys: [],
                })
          }
          preferenceQueries.push(query)
          return preferenceQueries.length <= failing.settingsTries
            ? { data: null, error: { message: 'boom' } }
            : ok({ preferences, unknownKeys: [] })
        },
      },
      agentConfiguration: {
        routing: async () =>
          ok({
            policy: { modelsByHarness: { codex: 'gpt-5.4' } },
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
    failing,
    upserts,
    created,
    runtimeUpdates,
    preferenceQueries,
    accessQueries,
    eligibilityCalls,
    routeHealth,
  }
}

const initial: StoredExecution = {
  id: 'exec_initial',
  runId: 'run_test',
  briefId: 'brf_42',
  parentExecutionId: 'exec_parent',
  role: 'implementer',
}

describe('managed delegations through the daemon', () => {
  let home: string
  let work: string
  let env: Record<string, string>
  let delivered: DeliveredOp[] = []
  let daemons: RunningDaemon[] = []

  beforeEach(async () => {
    // Root detection must not depend on who runs the suite.
    vi.spyOn(process, 'getuid').mockReturnValue(1000)
    vi.clearAllMocks()
    delivered = []
    clearLiveCaptureCache()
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
  JSON.stringify({ args, prompt: require('node:fs').readFileSync(0, 'utf8'), env: process.env })
)
if (process.env.TEST_QUOTA === '1') {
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
      PROJECTS_DAEMON_DIR: join(home, 'daemon'),
    }
    await writeInstalls(home, {
      profiles: {
        fast: {
          harness: 'codex',
          model: 'gpt-5.4',
          account: 'codex-a',
          env: { TEST_QUOTA: '1' },
        },
        slow: { harness: 'codex', model: 'gpt-5.4', account: 'codex-b' },
      },
    })
  })

  afterEach(async () => {
    if (daemons.length > 0) {
      const client = createDaemonClient(daemonPaths(home, env).socket)
      const deadline = Date.now() + 3_000
      while (Date.now() < deadline) {
        const status = await client.call('status', {}).catch(() => null)
        if (!status || status.processes.every((p) => p.phase === 'finalized'))
          break
        await new Promise((resolve) => setTimeout(resolve, 30))
      }
    }
    for (const daemon of daemons) await daemon.stop()
    daemons = []
    // Finalization writes its trailing journal entry after applying in-memory phase.
    await new Promise((resolve) => setTimeout(resolve, 400))
    await rm(home, { recursive: true, force: true })
    await rm(work, { recursive: true, force: true })
  }, 10_000)

  async function nextEvent(
    client: ReturnType<typeof createDaemonClient>,
    executionId: string
  ) {
    return client.call('events.next', { executionId, timeoutMs: 5000 }, 7_000)
  }

  /** Usage dependencies that never read the host's real harness accounts. */
  function hermeticUsage(fake: ReturnType<typeof fakeApi>) {
    return {
      host: {
        homeDir: home,
        pathDirs: [],
        platform: 'linux' as const,
        pathSeparator: ':',
      },
      ledger: new UsageLedger({
        homeDir: home,
        writeRouteRemote: async (route) => {
          await fake.api.projects.delivery.routeHealth.upsert(
            fake.api.organizationId,
            route
          )
          return true
        },
      }),
      run: vi.fn(),
      reader: async () => ({ status: 'unsupported' as const }),
    }
  }

  async function startDaemon(
    fake: ReturnType<typeof fakeApi>,
    probes: RunDaemonOptions['probes'] = PROBES
  ) {
    const apiDouble = makeDaemonApi(delivered)
    const daemon = await runDaemon({
      homeDir: home,
      env,
      version: 'test',
      timing: TIMING,
      api: () => apiDouble,
      delegationApi: fake.api,
      probes,
      usage: hermeticUsage(fake),
      readMeminfo: async () => 'MemAvailable: 8388608 kB',
      readPressure: async () => 'some avg10=0.00',
    })
    if (!daemon) throw new Error('daemon did not start')
    daemons.push(daemon)
    return createDaemonClient(daemonPaths(home, env).socket)
  }

  async function waitFor(done: () => boolean) {
    const deadline = Date.now() + 10_000
    while (!done() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 50))
    if (!done())
      throw new Error(await readFile(daemonPaths(home, env).log, 'utf8'))
  }

  it('retries startup on the same execution without a terminal notice or consuming the fallback', async () => {
    const fake = fakeApi([initial])
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: true, route: 'fast·gpt-5.4' })

    await waitFor(
      () =>
        delivered.filter(
          (op) =>
            op.body.runtimeStatus === 'starting' && op.body.model === 'gpt-5.4'
        ).length === 2
    )
    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0]).toMatchObject({
      harnessKey: 'codex',
      model: null,
      bucket: 'codex',
      accountRef: 'codex-a',
      status: 'suspended',
      reason: 'quota',
      observedByExecutionId: 'exec_initial',
    })
    expect(fake.upserts[0]!.resetAt as number).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 160 * 3600
    )
    // The binding records what was launched, and the end is classified as quota.
    expect(
      delivered.find((op) => op.body.runtimeStatus === 'starting')?.body
    ).toMatchObject({
      model: 'gpt-5.4',
      pidStartTime: expect.any(String),
      account: expect.any(String),
    })
    expect(delivered.filter((op) => op.body.endClass === 'quota')).toEqual([])
    expect(fake.created).toEqual([])

    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).toMatchObject({ executionId: 'exec_initial' })
    expect(fake.created).toHaveLength(0)
    expect(fake.upserts).toHaveLength(1)
    await waitFor(
      () => fake.launch.revokeDelegationToken.mock.calls.length === 2
    )
  }, 20_000)

  it('ends the execution when the daemon’s start throws', async () => {
    const fake = fakeApi([initial])
    fake.launch.issueDelegationToken = async () => {
      throw new Error('socket hang up')
    }
    const client = await startDaemon(fake)

    await expect(
      client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
    ).rejects.toThrow('socket hang up')

    expect(fake.runtimeUpdates).toContainEqual({
      id: 'exec_initial',
      body: {
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
        endDetail: 'socket hang up',
      },
    })
  })

  it('records route suspension once and does not stop the retry when startup polling races with exit under slow I/O', async () => {
    await writeFile(
      join(work, 'fake-harness.js'),
      `const args = process.argv.slice(2)
if (process.env.TEST_QUOTA === '1') {
  console.error("You've hit your usage limit. Resets in 20h48m")
  setTimeout(() => process.exit(1), 110)
} else {
  setTimeout(() => {
    console.log('ran ' + args.join(' '))
    process.exit(0)
  }, 300)
}
`
    )
    const fake = fakeApi([initial])
    const originalUpsert = fake.api.projects.delivery.routeHealth.upsert
    fake.api.projects.delivery.routeHealth.upsert = async (org, body) => {
      await new Promise((resolve) => setTimeout(resolve, 250))
      return originalUpsert(org, body)
    }
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: true, route: 'fast·gpt-5.4' })

    const { event } = await nextEvent(client, 'exec_initial')
    // It ended at once without a report, so it is a failed launch.
    expect(event).toMatchObject({
      executionId: 'exec_initial',
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
    })
    expect(fake.upserts).toHaveLength(1)
    expect(fake.created).toHaveLength(0)
    expect(delivered.filter((op) => op.body.endClass === 'quota')).toEqual([])
    expect(
      delivered.some(
        (op) =>
          op.kind === 'runtime-update' &&
          op.body.runtimeStatus === 'startup_failed' &&
          // The retry was not stopped: it reached its own clean exit.
          op.body.exitCode === 0
      )
    ).toBe(true)
    await waitFor(
      () => fake.launch.revokeDelegationToken.mock.calls.length === 2
    )
  }, 20_000)

  it('skips a denied install and starts the next allowed one', async () => {
    const fake = fakeApi([initial], [], 'Complete the task', null, undefined, [
      'fast·gpt-5.4',
    ])
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: true, route: 'slow·gpt-5.4' })
    await nextEvent(client, 'exec_initial')
  }, 20_000)

  it.each(['quota', 'auth'] as const)(
    'watches a live %s line, suspends its scope once and retries before notifying the parent',
    async (reason) => {
      const message =
        reason === 'quota'
          ? "You've hit your usage limit. Resets in 20h48m"
          : 'Not logged in. Please run codex login.'
      await writeFile(
        join(work, 'fake-harness.js'),
        `
const args = process.argv.slice(2)
if (process.env.TEST_QUOTA === '1') {
  process.on('SIGTERM', () => {})
  console.error(${JSON.stringify(message)})
  setInterval(() => {}, 1000)
} else console.log('finished')
`
      )
      const fake = fakeApi([initial])
      const client = await startDaemon(fake)
      await client.call(
        'delegation.start',
        {
          executionId: 'exec_initial',
          cwd: work,
        },
        7000
      )
      await nextEvent(client, 'exec_initial')
      await waitFor(
        () => fake.launch.revokeDelegationToken.mock.calls.length === 2
      )
      expect(fake.upserts).toHaveLength(1)
      expect(fake.upserts[0]).toMatchObject({
        reason,
        accountRef: 'codex-a',
        model: null,
        bucket:
          reason === 'quota'
            ? 'codex'
            : expect.stringMatching(/^install:.*:~\/\.codex$/),
        resetAt: reason === 'quota' ? expect.any(Number) : null,
      })
      expect(fake.created).toEqual([])
      expect(delivered.filter((op) => op.body.endClass === reason)).toEqual([])
    },
    20_000
  )

  it('fails with route-unavailable when no candidate is allowed', async () => {
    const fake = fakeApi(
      [initial],
      [{ key: 'delegation.models.allowed', value: [{ harness: 'agy' }] }]
    )
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({
      ok: false,
      code: 'route-unavailable',
      error: 'No allowed model route for this Brief. Allowed: agy.',
    })
  }, 20_000)

  it('makes no fallback attempt when autoFallback is never', async () => {
    const fake = fakeApi(
      [initial],
      [{ key: 'delegation.autoFallback', value: 'never' }]
    )
    const client = await startDaemon(fake)
    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    // The failure happened and was classified as quota: the route was suspended.
    await waitFor(() => fake.upserts.length > 0)
    expect(fake.upserts[0]).toMatchObject({
      status: 'suspended',
      reason: 'quota',
      observedByExecutionId: 'exec_initial',
    })
    await nextEvent(client, 'exec_initial')
    expect(fake.created).toHaveLength(0)
  }, 20_000)

  it('saves the rules that the fallback reads, for an offline launch', async () => {
    const preferences: { key: string; value: unknown }[] = []
    const fake = fakeApi([initial], preferences)
    const list = fake.api.projects.preferences.list
    // The rules change after the first read, before the failed worker is handled.
    fake.api.projects.preferences.list = async (...args) => {
      // A copy: the answer holds the same list that changes next.
      const answer = structuredClone(await list(...args))
      preferences.splice(
        0,
        preferences.length,
        { key: 'delegation.autoFallback', value: 'never' },
        { key: 'delegation.models.denied', value: [{ model: 'gpt-5.5' }] }
      )
      return answer
    }
    const client = await startDaemon(fake)
    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    await waitFor(() => fake.upserts.length > 0)
    await nextEvent(client, 'exec_initial')
    const path = delegationRulesCachePath(home, 'org_test', 'prj_test')!
    await vi.waitFor(async () =>
      expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({
        denied: [{ model: 'gpt-5.5' }],
        autoFallback: 'never',
      })
    )
  }, 20_000)

  // Regression: PROJ-1554, a failed read started the worker without any rule
  it('starts no worker when the rules cannot be read, and says why on the session', async () => {
    const fake = fakeApi(
      [initial],
      [{ key: 'delegation.models.denied', value: [{ model: 'gpt-5.4' }] }]
    )
    fake.failing.settingsTries = Number.POSITIVE_INFINITY
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({
      ok: false,
      code: 'launch-rules-unavailable',
      error: expect.stringContaining('No rule was changed. Try again'),
    })
    expect(fake.preferenceQueries).toHaveLength(3)
    expect(fake.runtimeUpdates).toMatchObject([
      {
        id: 'exec_initial',
        body: {
          runtimeStatus: 'startup_failed',
          endDetail: expect.stringContaining(
            'The launch rules could not be read'
          ),
        },
      },
    ])
  }, 20_000)

  it('launches with its rules when the third read works', async () => {
    const fake = fakeApi(
      [initial],
      [{ key: 'delegation.models.denied', value: [{ model: 'gpt-5.4' }] }]
    )
    fake.failing.settingsTries = 2
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: false, code: 'route-unavailable' })
    expect(fake.preferenceQueries).toHaveLength(3)
  }, 20_000)

  it('keeps the install’s own standard access when the preferences cannot be read', async () => {
    await writeInstalls(home, {
      profiles: {
        fast: { harness: 'codex', account: 'codex-a', access: 'standard' },
      },
    })
    const fake = fakeApi([initial])
    fake.failing.access = true
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({ ok: true })
    expect((started as { warnings: string[] }).warnings).toContainEqual(
      expect.stringContaining('using standard access from the route')
    )
    await nextEvent(client, 'exec_initial')
  }, 20_000)

  it('refuses to guess an access when the preferences cannot be read and the install sets none', async () => {
    const fake = fakeApi([initial])
    fake.failing.access = true
    const client = await startDaemon(fake)
    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(started).toMatchObject({
      ok: false,
      code: 'access-unverified',
      error: expect.stringContaining('the Projects API answered: boom'),
    })
    expect((started as { error: string }).error).toContain('set "access"')
  }, 20_000)

  it('does not fall back when the delegation named a target', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
    ])
    const client = await startDaemon(fake)

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    await waitFor(() => fake.upserts.length > 0)
    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).not.toBeNull()
    expect(fake.created).toHaveLength(0)
  }, 20_000)

  it('forwards the worker credentials to the Codex MCP server', async () => {
    // A Codex home without the server, whatever the machine's own home holds.
    vi.stubEnv('CODEX_HOME', join(work, 'codex-home'))
    onTestFinished(() => void vi.unstubAllEnvs())
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.1', requestedAccount: 'slow' },
    ])
    const client = await startDaemon(fake)

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).not.toBeNull()

    const launched = JSON.parse(
      await readFile(join(work, 'launch.json'), 'utf8')
    ) as { args: string[]; env: Record<string, string> }
    expect(launched.args.slice(0, 6)).toEqual([
      '-c',
      `mcp_servers.876-projects.command=${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`,
      '-c',
      `mcp_servers.876-projects.args=${JSON.stringify(CANONICAL_PROJECTS_MCP.args)}`,
      '-c',
      expect.stringMatching(/^mcp_servers\.876-projects\.env_vars=\[/),
    ])
    const forwarded = JSON.parse(launched.args[5]!.split('=')[1]!) as string[]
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
    expect(launched.args[6]).toBe('exec')
    expect(launched.args).toContain('--json')
  }, 20_000)

  it.each([
    {
      route: 'named',
      target: { rawModelIdentifier: 'gpt-5.1', requestedAccount: 'slow' },
    },
    {
      route: 'harness and model',
      target: { harnessKey: 'codex', rawModelIdentifier: 'gpt-5.1' },
    },
  ])(
    'launches Codex at the requested effort over matching profile defaults ($route)',
    async ({ target }) => {
      await writeInstalls(home, {
        profiles: {
          slow: {
            harness: 'codex',
            model: 'gpt-5.1',
            effort: 'medium',
            account: 'codex-b',
            args: [
              '--config',
              'model_reasoning_effort = "medium"',
              '-c',
              'hide_agent_reasoning=true',
            ],
          },
        },
      })
      const fake = fakeApi([
        { ...initial, ...target, rawReasoningEffort: 'high' },
      ])
      const client = await startDaemon(fake)

      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({
        ok: true,
        route: 'slow·gpt-5.1·high',
        harness: 'codex',
        model: 'gpt-5.1',
        effort: 'high',
      })
      await nextEvent(client, 'exec_initial')
      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[] }
      expect(launched.args).toContain('model_reasoning_effort="high"')
      expect(launched.args).not.toContain('model_reasoning_effort = "medium"')
      expect(launched.args).toContain('hide_agent_reasoning=true')
    },
    20_000
  )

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
    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).not.toBeNull()
    expect(fake.upserts).toHaveLength(0)
    expect(fake.created).toHaveLength(0)
  }, 20_000)

  it('launches an unknown model with a warning, and records startup_failed without starting a process when a flag-like model is refused', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
      {
        ...initial,
        id: 'exec_bad_model',
        harnessKey: 'codex',
        rawModelIdentifier: '-p',
      },
    ])
    const client = await startDaemon(fake, {
      ...PROBES,
      listModels: async () => ['gpt-5.1'],
    })

    const launched = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(launched).toMatchObject({
      ok: true,
      route: 'fast·gpt-5.4',
      warnings: expect.arrayContaining([
        expect.stringContaining('model "gpt-5.4" is not in the known models'),
      ]),
    })
    await nextEvent(client, 'exec_initial')

    const result = await client.call('delegation.start', {
      executionId: 'exec_bad_model',
      cwd: work,
    })

    expect(result).toMatchObject({ ok: false, code: 'invalid-model' })
    expect(fake.runtimeUpdates).toContainEqual({
      id: 'exec_bad_model',
      body: expect.objectContaining({ runtimeStatus: 'startup_failed' }),
    })
  }, 20_000)

  it('surfaces a harness model rejection as a model error and never suspends the account', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
    ])
    const client = await startDaemon(fake)
    await writeFile(
      join(work, 'fake-harness.js'),
      'console.error(\'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}\'); process.exit(1)\n'
    )

    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).not.toBeNull()
    expect(fake.upserts).toHaveLength(0)
    expect(fake.created).toHaveLength(0)
    const terminalUpdate = delivered.find(
      (op) =>
        op.kind === 'runtime-update' &&
        (op.body.runtimeStatus === 'startup_failed' ||
          op.body.runtimeStatus === 'exited')
    )
    expect(terminalUpdate?.body).toMatchObject({
      endReason: 'crashed',
      endDetail:
        'The model is not supported when using Codex with a ChatGPT account.',
      endNotice: expect.stringContaining('876-ended: invalid-model'),
    })
  }, 20_000)

  it('asks the execution rules about every candidate and its account before launch', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
    ])
    const client = await startDaemon(fake)
    await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(fake.eligibilityCalls).toHaveLength(1)
    expect(fake.eligibilityCalls[0]).toMatchObject({
      id: 'exec_initial',
      candidates: [
        expect.objectContaining({
          key: 'fast·gpt-5.4',
          harness: expect.any(String),
          accountRef: expect.any(String),
        }),
      ],
    })
  })

  it('refuses a route the execution rules forbid, naming the rule, and starts no process', async () => {
    const fake = fakeApi(
      [{ ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' }],
      [],
      'Complete the task',
      null,
      undefined,
      ['fast·gpt-5.4']
    )
    const client = await startDaemon(fake)

    const result = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(result).toMatchObject({
      ok: false,
      code: 'policy-refused',
      error: expect.stringContaining(
        'Restricted code stays with frontier providers.'
      ),
    })
    expect(fake.runtimeUpdates).toEqual([
      {
        id: 'exec_initial',
        body: expect.objectContaining({
          runtimeStatus: 'startup_failed',
          endReason: 'permission-denied',
        }),
      },
    ])
    expect((await client.call('status', {})).processes).toHaveLength(0)
  })

  /** A recorded billing or authentication refusal on a Codex account. */
  /** A sign-in refusal on this machine's default Codex install of the account. */
  const refusalOn = async (
    accountRef: string,
    observedAt: number,
    machine?: string
  ) =>
    installRefusalRecord({
      harness: 'codex',
      accountRef,
      install: installScope(
        machine ?? (await machineId(home)),
        'codex',
        undefined,
        home
      ),
      detail: 'Account subscription refused (billing)',
      observedAt,
      observedByExecutionId: 'agex_1',
    })

  it('launches anyway when every candidate has an earlier refusal, and warns with its time', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
    ])
    const observedAt = Math.floor(Date.now() / 1000) - 3600
    fake.routeHealth.push(await refusalOn('codex-a', observedAt))
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(started).toMatchObject({ ok: true, route: 'fast·gpt-5.4' })
    expect((started as { warnings: string[] }).warnings).toContain(
      `fast·gpt-5.4 was refused by the provider at ${new Date(observedAt * 1000).toISOString()} (Account subscription refused (billing)); launching anyway.`
    )
  }, 20_000)

  it('launches on a healthy install when another machine’s install of the account was refused, naming it', async () => {
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.4', requestedAccount: 'fast' },
    ])
    const observedAt = Math.floor(Date.now() / 1000) - 60
    fake.routeHealth.push(await refusalOn('codex-a', observedAt, 'hz-main'))
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(started).toMatchObject({ ok: true, route: 'fast·gpt-5.4' })
    const warnings = (started as { warnings: string[] }).warnings
    expect(warnings).toContain(
      `fast·gpt-5.4: the install at ~/.codex on machine hz-main was refused sign-in at ${new Date(observedAt * 1000).toISOString()}; this install is not affected.`
    )
    expect(warnings.some((line) => line.includes('launching anyway'))).toBe(
      false
    )
  }, 20_000)

  it('tries the candidate without an earlier refusal first and drops none', async () => {
    const fake = fakeApi([{ ...initial, rawModelIdentifier: 'gpt-5.4' }])
    const observedAt = Math.floor(Date.now() / 1000) - 60
    fake.routeHealth.push(await refusalOn('codex-a', observedAt))
    const client = await startDaemon(fake)

    const started = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(started).toMatchObject({ ok: true, route: 'slow·gpt-5.4' })
    expect((started as { warnings: string[] }).warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          `fast·gpt-5.4 was refused by the provider at ${new Date(observedAt * 1000).toISOString()}`
        ),
      ])
    )
    expect(fake.eligibilityCalls[0]!.candidates.map((c) => c.key)).toEqual([
      'slow·gpt-5.4',
      'fast·gpt-5.4',
    ])
  }, 20_000)

  it('fails a launch for a signed-out account and leaves no Execution running', async () => {
    await writeInstalls(home, {
      profiles: {
        signed: {
          harness: 'codex',
          model: 'gpt-5.1',
          account: 'codex-b',
          authCheck: ['codex', 'login', 'status'],
        },
      },
    })
    const fake = fakeApi([
      { ...initial, rawModelIdentifier: 'gpt-5.1', requestedAccount: 'signed' },
    ])
    const client = await startDaemon(fake, {
      ...PROBES,
      runAuthCheck: async () => ({ ok: false, detail: 'Not logged in' }),
    })

    const result = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })

    expect(result).toMatchObject({
      ok: false,
      code: 'auth-required',
      error: 'Not logged in. Run codex login.',
    })
    expect(fake.runtimeUpdates).toEqual([
      {
        id: 'exec_initial',
        body: expect.objectContaining({
          runtimeStatus: 'startup_failed',
          endReason: 'auth',
        }),
      },
    ])
    expect((await client.call('status', {})).processes).toHaveLength(0)
  })

  it('adds the ask note and strips disallowed trigger words with warnings', async () => {
    const triggerWord = 'ultra' + 'code'
    const fake = fakeApi(
      [{ ...initial, rawModelIdentifier: 'gpt-5.1', requestedAccount: 'slow' }],
      [{ key: 'agents.feature.codex-goals', value: 'ask' }],
      `Ship the feature using ${triggerWord} now.`
    )
    const client = await startDaemon(fake)

    const result = await client.call('delegation.start', {
      executionId: 'exec_initial',
      cwd: work,
    })
    expect(result).toMatchObject({
      ok: true,
      warnings: expect.arrayContaining([
        'Codex goal not requested: the codex:goals setting is "ask"; confirm with the user and retry with continuationNote "create a Codex goal".',
        `Removed a feature keyword that is not allowed here: ${triggerWord}.`,
      ]),
    })

    const { event } = await nextEvent(client, 'exec_initial')
    expect(event).not.toBeNull()

    const launched = JSON.parse(
      await readFile(join(work, 'launch.json'), 'utf8')
    ) as { args: string[]; prompt: string }
    expect(launched.args.join(' ')).not.toContain('Objective:')
    const prompt = launched.prompt
    expect(prompt).toContain('Objective: Ship the feature using [removed] now.')
    expect(prompt).not.toContain(triggerWord)
    expect(prompt).not.toContain('call create_goal')
  }, 20_000)

  describe('personal feature choice', () => {
    const goalWarning = (warnings: unknown) =>
      (warnings as string[]).some((w) =>
        w.startsWith('Codex goal not requested')
      )
    const start = async (
      preferences: { key: string; value: unknown }[],
      userId: string | null
    ) => {
      const fake = fakeApi(
        [
          {
            ...initial,
            rawModelIdentifier: 'gpt-5.1',
            requestedAccount: 'slow',
          },
        ],
        preferences,
        'Complete the task',
        userId
      )
      const client = await startDaemon(fake)
      const result = (await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })) as { ok: boolean; warnings?: string[] }
      return { fake, result, client }
    }

    it("asks for the person's keys with their user id", async () => {
      const { fake } = await start([], 'usr_1')
      expect(fake.preferenceQueries[0]).toMatchObject({ userId: 'usr_1' })
      expect(fake.preferenceQueries[0]!.keys).toContain(
        'agents.feature.codex-goals.personal'
      )
    })

    it('policy allow with personal disable is not allowed', async () => {
      const { result, client } = await start(
        [
          { key: 'agents.feature.codex-goals', value: 'allow' },
          { key: 'agents.feature.codex-goals.personal', value: 'disable' },
        ],
        'usr_1'
      )
      expect(result.ok).toBe(true)
      await nextEvent(client, 'exec_initial')
      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[]; prompt: string }
      expect(launched.prompt).not.toContain('call create_goal')
      expect(goalWarning(result.warnings ?? [])).toBe(false)
    }, 20_000)

    it('policy disable with personal allow is not allowed', async () => {
      const { result } = await start(
        [
          { key: 'agents.feature.codex-goals', value: 'ask' },
          { key: 'agents.feature.codex-goals.personal', value: 'allow' },
        ],
        'usr_1'
      )
      expect(goalWarning(result.warnings ?? [])).toBe(true)
    })

    it('uses the policy when the personal value is missing', async () => {
      const { result } = await start(
        [{ key: 'agents.feature.codex-goals', value: 'ask' }],
        'usr_1'
      )
      expect(goalWarning(result.warnings ?? [])).toBe(true)
    })

    it('ignores the personal value without a user id', async () => {
      const { fake, result } = await start(
        [
          { key: 'agents.feature.codex-goals', value: 'ask' },
          { key: 'agents.feature.codex-goals.personal', value: 'disable' },
        ],
        null
      )
      expect(fake.preferenceQueries[0]).not.toHaveProperty('userId')
      expect(goalWarning(result.warnings ?? [])).toBe(true)
    })
  })

  describe('on a T3 profile', () => {
    beforeEach(async () => {
      await writeInstalls(home, {
        profiles: {
          remote: {
            harness: 'codex',
            model: 'gpt-5.1',
            runtime: 't3',
            environmentUrl: 'http://127.0.0.1:1',
          },
        },
      })
      vi.mocked(startT3Delegation).mockReset()
      vi.mocked(startT3Delegation).mockResolvedValue({
        ok: true,
      } as Awaited<ReturnType<typeof startT3Delegation>>)
    })

    it('passes the shared launch inputs to T3, including access, token context and preflight', async () => {
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'remote',
        },
      ])
      const client = await startDaemon(fake)
      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({ ok: true, route: 'remote·gpt-5.1' })
      expect(fake.accessQueries.length).toBeGreaterThan(0)
      const input = vi.mocked(startT3Delegation).mock.calls.at(-1)![0]
      expect(input).toMatchObject({
        executionId: 'exec_initial',
        organizationId: 'org_test',
        routeName: expect.stringContaining('remote'),
        route: expect.objectContaining({
          harness: 'codex',
          runtime: 't3',
          environmentUrl: 'http://127.0.0.1:1',
        }),
        brief: expect.objectContaining({ id: 'brf_42' }),
        execution: expect.objectContaining({
          runId: 'run_test',
          parentExecutionId: 'exec_parent',
        }),
        initiatingUser: null,
        goal: 'allow',
        allowedFeatures: expect.any(Array),
      })
      expect(input.launch).toBe(fake.api.launch)
      expect(input.candidates?.length).toBeGreaterThan(0)
    })

    it('passes the disabled goal and allowed features to T3', async () => {
      const fake = fakeApi(
        [
          {
            ...initial,
            rawModelIdentifier: 'gpt-5.1',
            requestedAccount: 'remote',
          },
        ],
        [{ key: 'agents.feature.codex-goals', value: 'disable' }]
      )
      const client = await startDaemon(fake)
      await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      const input = vi.mocked(startT3Delegation).mock.calls.at(-1)![0]
      expect(input.goal).toBe('disable')
      expect(input.allowedFeatures).toEqual([])
    })

    it('refuses to start a T3 thread when --after requires the local queue', async () => {
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'remote',
          after: ['agex_first'],
        },
      ])
      const client = await startDaemon(fake)

      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })

      expect(started).toEqual({
        ok: false,
        executionId: 'exec_initial',
        error:
          'A local process route is required to queue a delegation with --after.',
      })
      expect(startT3Delegation).not.toHaveBeenCalled()
    })
  })

  describe('stream tap command and liveCapture policy', () => {
    const rootClaudeSetup = async (profile: string) => {
      vi.spyOn(process, 'getuid').mockReturnValue(0)
      const claude = join(work, 'bin', 'claude')
      await writeFile(
        claude,
        `#!/bin/sh\nexec "${process.execPath}" "${join(work, 'fake-harness.js')}" "$@"\n`
      )
      chmodSync(claude, 0o755)
      await writeInstalls(home, {
        profiles: {
          bare: { harness: 'claude', model: 'sonnet' },
          boxed: { harness: 'claude', model: 'sonnet', rootSandbox: true },
        },
      })
      return await startDaemon(
        fakeApi([
          {
            ...initial,
            rawModelIdentifier: 'sonnet',
            requestedAccount: profile,
          },
        ]),
        { ...PROBES, listModels: async () => ['sonnet'] }
      )
    }

    it('gives a root trusted Claude worker IS_SANDBOX=1 from rootSandbox', async () => {
      const client = await rootClaudeSetup('boxed')
      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({ ok: true, route: 'boxed·sonnet' })
      await nextEvent(client, 'exec_initial')
      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { env: Record<string, string> }
      expect(launched.env.IS_SANDBOX).toBe('1')
    })

    it('fails a root trusted Claude launch fast, naming rootSandbox, without the setting', async () => {
      const client = await rootClaudeSetup('bare')
      const refused = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(refused).toMatchObject({ ok: false })
      expect(JSON.stringify(refused)).toContain('rootSandbox')
    })

    it('adds Claude stream flags and a single --session-id while stripping parent OTLP and observer env', async () => {
      const claude = join(work, 'bin', 'claude')
      await writeFile(
        claude,
        `#!/bin/sh\nexec "${process.execPath}" "${join(work, 'fake-harness.js')}" "$@"\n`
      )
      chmodSync(claude, 0o755)
      await writeInstalls(home, {
        profiles: {
          claude_stream: { harness: 'claude', model: 'sonnet' },
        },
      })
      env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT = 'https://parent/otlp'
      env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = 'https://parent/otlp'
      env.OTEL_EXPORTER_OTLP_HEADERS = 'authorization=Bearer parent'
      env.PROJECTS_OBSERVER_CREDENTIAL = 'stale-cred'
      env.PROJECTS_OBSERVER_ID = 'stale-obs'
      env.PROJECTS_EXTERNAL_SESSION_ID = 'stale-ext'

      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'sonnet',
          requestedAccount: 'claude_stream',
        },
      ])
      const client = await startDaemon(fake, {
        ...PROBES,
        listModels: async () => ['sonnet'],
      })

      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({
        ok: true,
        route: 'claude_stream·sonnet',
      })
      await nextEvent(client, 'exec_initial')

      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[]; env: Record<string, string> }
      expect(launched.args).toContain('--output-format')
      expect(launched.args).toContain('stream-json')
      expect(launched.args).toContain('--verbose')
      const sessionIdCount = launched.args.filter(
        (arg) => arg === '--session-id'
      ).length
      expect(sessionIdCount).toBe(1)
      const sessionIdx = launched.args.indexOf('--session-id')
      expect(launched.args[sessionIdx + 1]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      )
      expect(launched.env.PROJECTS_OBSERVER_CREDENTIAL).toBeUndefined()
      expect(launched.env.PROJECTS_OBSERVER_ID).toBeUndefined()
      expect(launched.env.PROJECTS_EXTERNAL_SESSION_ID).toBeUndefined()
      expect(launched.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBeUndefined()
      expect(launched.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined()
      expect(launched.env.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined()
    }, 20_000)

    it('strips orchestrator PROJECTS_PARENT_SESSION and PROJECTS_PARENT_EXECUTION_ID from spawned worker env', async () => {
      env.PROJECTS_PARENT_SESSION = 'claude-code:31fc5ee3-orchestrator'
      env.PROJECTS_PARENT_EXECUTION_ID = 'agex_orchestrator'
      await writeInstalls(home, {
        profiles: {
          codex_worker: { harness: 'codex', model: 'gpt-5.1' },
        },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_worker',
        },
      ])
      const client = await startDaemon(fake)

      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({
        ok: true,
        route: 'codex_worker·gpt-5.1',
      })
      await nextEvent(client, 'exec_initial')

      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { env: Record<string, string> }
      expect(launched.env.PROJECTS_EXECUTION_ID).toBe('exec_initial')
      expect(launched.env.PROJECTS_PARENT_SESSION).toBeUndefined()
      expect(launched.env.PROJECTS_PARENT_EXECUTION_ID).toBeUndefined()
    }, 20_000)

    it('preserves caller --output-format text profile args without duplicating --output-format', async () => {
      const claude = join(work, 'bin', 'claude')
      await writeFile(
        claude,
        `#!/bin/sh\nexec "${process.execPath}" "${join(work, 'fake-harness.js')}" "$@"\n`
      )
      chmodSync(claude, 0o755)
      await writeInstalls(home, {
        profiles: {
          claude_text: {
            harness: 'claude',
            model: 'sonnet',
            args: ['--output-format', 'text'],
          },
        },
      })

      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'sonnet',
          requestedAccount: 'claude_text',
        },
      ])
      const client = await startDaemon(fake, {
        ...PROBES,
        listModels: async () => ['sonnet'],
      })

      await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      await nextEvent(client, 'exec_initial')

      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[] }
      expect(
        launched.args.filter((arg) => arg === '--output-format')
      ).toHaveLength(1)
      expect(launched.args).toContain('text')
      expect(launched.args).not.toContain('stream-json')
    }, 20_000)

    it('spawns a delegated worker only after both predecessors finalize', async () => {
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'slow',
          after: ['agex_first', 'agex_second'],
        },
      ])
      const client = await startDaemon(fake)
      for (const executionId of ['agex_first', 'agex_second']) {
        const predecessor = await client.call('launch', {
          executionId,
          command: ['sleep', '30'],
          env: {},
          cwd: work,
        })
        expect(predecessor.state).toBe('running')
      }

      const result = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(result).toMatchObject({
        ok: true,
        state: 'queued',
        queuedReason: 'waiting for agex_first, agex_second',
      })
      await client.call('cancel', { executionId: 'agex_first' })
      expect((await nextEvent(client, 'agex_first')).event?.runtimeStatus).toBe(
        'cancelled'
      )
      const { processes } = await client.call('status', {})
      expect(
        processes.find((process) => process.executionId === 'exec_initial')
      ).toMatchObject({
        phase: 'queued',
        pid: null,
      })

      await client.call('cancel', { executionId: 'agex_second' })
      expect((await nextEvent(client, 'exec_initial')).event?.executionId).toBe(
        'exec_initial'
      )
      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[] }
      expect(launched.args).toContain('gpt-5.1')
    }, 20_000)

    it('does not start a worker when its delegation snapshot is missing', async () => {
      const fake = fakeApi([
        { ...initial, rawModelIdentifier: 'gpt-5.1', requestedAccount: 'slow' },
      ])
      vi.spyOn(
        fake.api.projects.delivery.delegations,
        'list'
      ).mockResolvedValueOnce(
        ok({
          data: [],
          object: 'list',
          has_more: false,
          url: '',
          total_count: 0,
        })
      )
      const client = await startDaemon(fake)

      const result = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })

      expect(result).toEqual({
        ok: false,
        executionId: 'exec_initial',
        error:
          'Could not read what exec_initial waits for: delegation was not found',
      })
      expect((await client.call('status', {})).processes).toEqual([])
    })

    it.each([undefined, 60_000])(
      'launches a Rex install with maxRuntimeMs %s',
      async (maxRuntimeMs) => {
        await writeInstalls(home, {
          profiles: {
            codex_rex: { harness: 'codex', runtime: 'rex' },
          },
        })
        const fake = fakeApi([
          {
            ...initial,
            rawModelIdentifier: 'gpt-5.1',
            requestedAccount: 'codex_rex',
          },
        ])
        const launch = vi.fn()
        const engine = { launch } as unknown as Engine
        const recordRexLaunch = vi.fn()
        vi.mocked(runInRex).mockResolvedValue({
          blockRef: 'block:123',
          pid: 123,
        })
        try {
          const result = await startDelegation({
            api: fake.api,
            engine,
            homeDir: home,
            env,
            usage: hermeticUsage(fake),
            probes: PROBES,
            executionId: 'exec_initial',
            cwd: work,
            recordRexLaunch,
            maxRuntimeMs,
            now: () => 1_800_000_000,
          })
          expect(result).toMatchObject({ ok: true, state: 'running' })
          expect(launch).not.toHaveBeenCalled()
          expect(runInRex).toHaveBeenCalledWith(
            expect.objectContaining({
              executionId: 'exec_initial',
              cwd: work,
              command: expect.arrayContaining(['codex']),
              env: expect.objectContaining({
                PROJECTS_DELEGATION_TOKEN: 'secret-token',
              }),
            }),
            expect.anything()
          )
          expect(recordRexLaunch).toHaveBeenCalledWith(
            'block:123',
            'exec_initial',
            123,
            maxRuntimeMs === undefined
              ? undefined
              : 1_800_000_000_000 + maxRuntimeMs,
            expect.objectContaining({
              cwd: expect.any(String),
              reportPath: null,
              harness: 'codex',
              accountRef: 'codex_rex',
              usageAccount: 'codex_rex',
              nativeRef: null,
              tap: expect.objectContaining({
                harness: 'codex',
                level: 'tool-metadata',
              }),
              key: 'exec_initial',
              runId: 'run_test',
              parentExecutionId: 'exec_parent',
              briefId: 'brf_42',
              memoryMb: 1500,
              after: [],
              join: false,
              model: 'gpt-5.1',
              tapRuntime: expect.objectContaining({
                registerObserver: expect.any(Function),
                revokeObserverCredential: expect.any(Function),
              }),
            })
          )
        } finally {
          await settleDelegation(engine, fake.api, 'exec_initial')
        }
      }
    )

    it('runs the access, token, prompt, env and route steps for a Rex launch', async () => {
      await writeInstalls(home, {
        profiles: { codex_rex: { harness: 'codex', runtime: 'rex' } },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_rex',
        },
      ])
      const issue = vi.spyOn(fake.api.launch, 'issueDelegationToken')
      const engine = { launch: vi.fn() } as unknown as Engine
      vi.mocked(runInRex).mockResolvedValue({ blockRef: 'block:123', pid: 123 })
      try {
        const result = await startDelegation({
          api: fake.api,
          engine,
          homeDir: home,
          env,
          usage: hermeticUsage(fake),
          probes: PROBES,
          executionId: 'exec_initial',
          cwd: work,
          recordRexLaunch: vi.fn(),
        })
        // Route: the install resolves to the Rex route and passes preflight.
        expect(result).toMatchObject({
          ok: true,
          state: 'running',
          route: expect.stringContaining('codex_rex'),
        })
        // Access: the worker access policy was read before launch.
        expect(fake.accessQueries.length).toBeGreaterThan(0)
        // Token: one delegation token for this Execution.
        expect(issue).toHaveBeenCalledOnce()
        const launched = vi.mocked(runInRex).mock.calls.at(-1)![0]
        // Env: injected variables, with the token the API issued.
        expect(launched.env).toMatchObject({
          PROJECTS_EXECUTION_ID: 'exec_initial',
          PROJECTS_RUN_ID: 'run_test',
          PROJECTS_BRIEF_ID: 'brf_42',
          PROJECTS_DELEGATION_TOKEN: 'secret-token',
          INIT_CWD: work,
        })
        // Prompt and Codex MCP env forwarding in the worker command.
        expect(launched.command.join(' ')).not.toContain(
          'You are a delegated worker'
        )
        const promptFile = launched.command.find((arg) => arg.endsWith('.txt'))!
        expect(await readFile(promptFile, 'utf8')).toContain(
          'You are a delegated worker'
        )
        expect(launched.command.join(' ')).toContain(
          'PROJECTS_DELEGATION_TOKEN'
        )
        expect(launched.command).toContain('-c')
      } finally {
        await settleDelegation(engine, fake.api, 'exec_initial')
      }
    })

    describe('Rex workspace', () => {
      const initRepo = async (dir: string) => {
        const { execFile } = await import('node:child_process')
        const { promisify } = await import('node:util')
        const git = promisify(execFile)
        await mkdir(dir, { recursive: true })
        await git('git', ['init', '-b', 'main'], { cwd: dir })
        await writeFile(join(dir, 'README.md'), 'hello\n')
        await git('git', ['add', 'README.md'], { cwd: dir })
        await git(
          'git',
          [
            '-c',
            'user.name=F',
            '-c',
            'user.email=f@example.test',
            'commit',
            '-m',
            'init',
          ],
          { cwd: dir }
        )
      }
      const start = async (repoDir: string, extra: Record<string, unknown>) => {
        await writeInstalls(home, {
          profiles: { codex_rex: { harness: 'codex', runtime: 'rex' } },
        })
        const fake = fakeApi([
          {
            ...initial,
            rawModelIdentifier: 'gpt-5.1',
            requestedAccount: 'codex_rex',
          },
        ])
        const engine = { launch: vi.fn() } as unknown as Engine
        vi.mocked(runInRex).mockResolvedValue({
          blockRef: 'block:123',
          pid: 123,
        })
        const result = await startDelegation({
          api: fake.api,
          engine,
          homeDir: home,
          env,
          usage: hermeticUsage(fake),
          probes: PROBES,
          executionId: 'exec_initial',
          cwd: repoDir,
          recordRexLaunch: vi.fn(),
          ...extra,
        })
        return { result, engine, fake }
      }

      it('launches a Rex worker in an isolated worktree with the git environment', async () => {
        const repoDir = join(work, 'rex-wt-repo')
        await initRepo(repoDir)
        const { result, engine, fake } = await start(repoDir, {
          worktree: true,
        })
        try {
          expect(result).toMatchObject({ ok: true, state: 'running' })
          const launched = vi.mocked(runInRex).mock.calls.at(-1)![0]
          expect(launched.cwd).not.toBe(repoDir)
          expect(launched.cwd).toContain('.876/worktrees')
          expect(launched.env).toMatchObject({
            GIT_TERMINAL_PROMPT: '0',
            INIT_CWD: launched.cwd,
          })
          if (result.ok) expect(result.cwd).toBe(launched.cwd)
        } finally {
          await settleDelegation(engine, fake.api, 'exec_initial')
        }
      })

      it('launches a Rex worker in the given folder without --worktree', async () => {
        const repoDir = join(work, 'rex-plain-repo')
        await initRepo(repoDir)
        const { result, engine, fake } = await start(repoDir, {})
        try {
          expect(result).toMatchObject({ ok: true })
          expect(vi.mocked(runInRex).mock.calls.at(-1)![0].cwd).toBe(repoDir)
          if (result.ok) expect(result.cwd).toBeUndefined()
        } finally {
          await settleDelegation(engine, fake.api, 'exec_initial')
        }
      })
    })

    it('launches a Rex install whose account has an exhausted usage reading', async () => {
      await writeInstalls(home, {
        profiles: {
          codex_rex: { harness: 'codex', runtime: 'rex' },
        },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_rex',
        },
      ])
      const engine = { launch: vi.fn() } as unknown as Engine
      const usage = hermeticUsage(fake)
      const now = Math.floor(Date.now() / 1000)
      await usage.ledger.record(
        ['codex_rex', 'codex'].map((accountRef) => ({
          harnessKey: 'codex',
          accountRef,
          bucket: 'codex',
          windowKind: '5h',
          windowMinutes: 300,
          scopeModel: null,
          state: 'exhausted' as const,
          provenance: 'reported' as const,
          usedPercent: 100,
          resetsAt: now + 3600,
          observedAt: now,
        })) as never
      )
      vi.mocked(runInRex).mockResolvedValue({ blockRef: 'block:123', pid: 123 })
      try {
        const result = await startDelegation({
          api: fake.api,
          engine,
          homeDir: home,
          env,
          usage,
          probes: PROBES,
          executionId: 'exec_initial',
          cwd: work,
          recordRexLaunch: vi.fn(),
        })
        expect(result).toMatchObject({ ok: true, state: 'running' })
        expect(runInRex).toHaveBeenCalled()
      } finally {
        await settleDelegation(engine, fake.api, 'exec_initial')
      }
    })

    describe('Rex exits', () => {
      const terminal = (over: Partial<RexTerminal> = {}): RexTerminal => ({
        exitCode: 0,
        signal: null,
        terminationReason: null,
        lost: false,
        outputTail: '',
        durationMs: 5000,
        report: 'none',
        startup: false,
        ...over,
      })
      async function launchRex() {
        await writeInstalls(home, {
          profiles: {
            rex_a: {
              harness: 'codex',
              runtime: 'rex',
              account: 'codex-a',
              access: 'trusted',
            },
            rex_b: {
              harness: 'codex',
              runtime: 'rex',
              account: 'codex-b',
              access: 'trusted',
            },
          },
        })
        const fake = fakeApi([initial])
        const engine = {
          launch: vi.fn(),
          recordRouteEvent: vi.fn(),
        } as unknown as Engine
        const usage = hermeticUsage(fake)
        const queueReport = vi.fn(async () => {})
        vi.mocked(runInRex).mockResolvedValue({
          blockRef: 'block:123',
          pid: 123,
        })
        const context = {
          api: fake.api,
          engine,
          homeDir: home,
          env,
          usage,
          probes: PROBES,
          recordRexLaunch: vi.fn(),
          now: () => Math.floor(Date.now() / 1000),
        }
        const started = await startDelegation({
          ...context,
          executionId: 'exec_initial',
          cwd: work,
        })
        expect(started).toMatchObject({
          ok: true,
          route: expect.stringContaining('rex_a'),
        })
        vi.mocked(runInRex).mockClear()
        const exit = (t: RexTerminal) =>
          handleRexExit({
            ...context,
            executionId: 'exec_initial',
            terminal: t,
            queueReport,
          })
        return { fake, engine, queueReport, exit }
      }

      it.each([
        [
          'usage-limit',
          'quota',
          "You've hit your usage limit. Resets in 20h48m",
        ],
        ['auth', 'auth', 'Not logged in. Please run codex login.'],
      ])(
        'suspends the route on a %s exit and falls back once',
        async (_name, reason, tail) => {
          const { fake, exit, queueReport } = await launchRex()
          await exit(
            terminal({ exitCode: 1, terminationReason: tail, outputTail: tail })
          )
          expect(fake.upserts).toHaveLength(1)
          expect(fake.upserts[0]).toMatchObject({
            status: 'suspended',
            reason,
            observedByExecutionId: 'exec_initial',
          })
          expect(fake.created).toHaveLength(1)
          expect(fake.created[0]).toMatchObject({
            parentExecutionId: 'exec_parent',
            briefId: 'brf_42',
            // Regression: PROJ-1580, the note named a report that nobody filed.
            continuationNote: expect.stringMatching(
              /^fallback after .* read the recovery report for exec_initial/
            ),
          })
          expect(queueReport).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
              kind: 'recovery',
              sourceRef: 'daemon:recovery:exec_initial',
              bodyMarkdown: expect.stringContaining(tail),
            })
          )
          expect(runInRex).toHaveBeenCalledOnce()
          expect(fake.launch.revokeDelegationToken).toHaveBeenCalled()
        }
      )

      it('names no recovery report for a worker that its quota stopped at the start', async () => {
        const { fake, exit, queueReport } = await launchRex()
        const tail = "You've hit your usage limit. Resets in 20h48m"
        await exit(
          terminal({
            exitCode: 1,
            terminationReason: tail,
            outputTail: tail,
            startup: true,
          })
        )
        expect(queueReport).not.toHaveBeenCalled()
        expect(fake.created).toMatchObject([
          { continuationNote: expect.not.stringContaining('recovery report') },
        ])
      })

      it.each(['filed', 'unreadable'] as const)(
        'files no recovery report for a lost worker whose reports are %s',
        async (report) => {
          const { exit, queueReport } = await launchRex()
          await exit(terminal({ exitCode: null, lost: true, report }))
          expect(queueReport).not.toHaveBeenCalled()
        }
      )

      it('suspends nothing and starts nothing on a clean exit', async () => {
        const { fake, exit, queueReport } = await launchRex()
        await exit(terminal())
        expect(fake.upserts).toEqual([])
        expect(fake.created).toEqual([])
        expect(queueReport).not.toHaveBeenCalled()
        expect(fake.launch.revokeDelegationToken).toHaveBeenCalledOnce()
      })

      it('files a recovery report for a lost worker and does not fall back', async () => {
        const { fake, exit, queueReport } = await launchRex()
        await exit(
          terminal({
            exitCode: null,
            lost: true,
            terminationReason: 'Rex server restarted',
          })
        )
        expect(queueReport).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            kind: 'recovery',
            sourceRef: 'daemon:recovery:exec_initial',
          })
        )
        expect(fake.created).toEqual([])
        expect(fake.launch.revokeDelegationToken).toHaveBeenCalledOnce()
      })

      it.each(['cancelled', 'max-runtime'] as const)(
        'classifies a %s stop and never falls back',
        async (stopReason) => {
          const { fake, exit, queueReport } = await launchRex()
          await exit(
            terminal({
              exitCode: null,
              stopReason,
              terminationReason: stopReason,
              outputTail: "You've hit your usage limit. Resets in 20h48m",
            })
          )
          expect(fake.upserts).toEqual([])
          expect(fake.created).toEqual([])
          expect(queueReport).not.toHaveBeenCalled()
          expect(runInRex).not.toHaveBeenCalled()
          expect(fake.launch.revokeDelegationToken).toHaveBeenCalledOnce()
        }
      )
    })

    it('only refuses a delegation with a DelegationRejectReason (D17)', () => {
      const refusal = { ok: false as const, executionId: 'x', error: 'no' }
      expect(refusal.ok).toBe(false)
      const reasons: DelegationRejectReason[] = [
        'unauthorized',
        'invalid-config',
        'invalid-credentials',
      ]
      expect(reasons).toEqual([...DELEGATION_REJECT_REASONS])
      // @ts-expect-error quota is advice and cannot be a reject reason
      const quota: DelegationRejectReason = 'quota'
      // @ts-expect-error memory is advice and cannot be a reject reason
      const memory: DelegationRejectReason = 'memory'
      expect([quota, memory]).toHaveLength(2)
    })

    it('keeps a started Rex delegation running and pending when the binding cannot be recorded', async () => {
      await writeInstalls(home, {
        profiles: {
          codex_rex: { harness: 'codex', runtime: 'rex' },
        },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_rex',
        },
      ])
      const launch = vi.fn()
      const queueRuntimeUpdate = vi.fn(async () => undefined)
      const engine = { launch, queueRuntimeUpdate } as unknown as Engine
      vi.mocked(runInRex).mockResolvedValue({ blockRef: 'block:123', pid: 123 })
      const update = vi.mocked(
        fake.api.projects.delivery.delegation.runtimeUpdate
      )
      update.mockRejectedValueOnce(new Error('first failure'))
      update.mockResolvedValueOnce({
        data: null,
        error: { message: 'still failing' },
      } as never)
      update.mockRejectedValue(new Error('runtime update failed'))
      try {
        const result = await startDelegation({
          api: fake.api,
          engine,
          homeDir: home,
          env,
          usage: hermeticUsage(fake),
          probes: PROBES,
          executionId: 'exec_initial',
          cwd: work,
          bindingRetryDelaysMs: [0, 0, 0],
        })

        expect(result).toMatchObject({
          ok: true,
          state: 'running',
          bindingPending: true,
          warnings: expect.arrayContaining([
            expect.stringContaining('has not recorded its runtime binding'),
          ]),
        })
        expect(runInRex).toHaveBeenCalledOnce()
        expect(update).toHaveBeenCalledTimes(4)
        expect(queueRuntimeUpdate).toHaveBeenCalledWith(
          'exec_initial',
          'ru:exec_initial:rex-binding',
          expect.objectContaining({ provider: 'rex', threadRef: 'block:123' })
        )
        expect(fake.runtimeUpdates).not.toContainEqual({
          id: 'exec_initial',
          body: expect.objectContaining({ endReason: 'startup-failed' }),
        })
      } finally {
        await settleDelegation(engine, fake.api, 'exec_initial')
      }
    })

    it('reports the Rex fallback once when Rex is unavailable', async () => {
      await writeInstalls(home, {
        profiles: {
          codex_rex: { harness: 'codex', runtime: 'rex' },
        },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_rex',
        },
      ])
      const launch = vi.fn()
      const engine = { launch } as unknown as Engine
      vi.mocked(runInRex).mockRejectedValue(
        new RexLaunchError(
          'rex-unavailable',
          'Rex is unavailable: Rex server is not running'
        )
      )

      const result = await startDelegation({
        api: fake.api,
        engine,
        homeDir: home,
        env,
        usage: hermeticUsage(fake),
        probes: PROBES,
        executionId: 'exec_initial',
        cwd: work,
      })

      expect(result).toMatchObject({
        ok: false,
        error: 'Rex is unavailable: Rex server is not running',
      })
      expect(result).not.toMatchObject({
        error: expect.stringContaining('--runtime none'),
      })
      expect(fake.runtimeUpdates).toContainEqual({
        id: 'exec_initial',
        body: expect.objectContaining({ endReason: 'startup-failed' }),
      })
    })

    it('uses the initiating person’s standard worker policy before a managed launch', async () => {
      await writeInstalls(home, {
        profiles: {
          codex_restricted: {
            harness: 'codex',
            model: 'gpt-5.1',
            args: ['--dangerously-bypass-approvals-and-sandbox'],
            env: { IS_SANDBOX: '1' },
          },
        },
      })
      const fake = fakeApi(
        [
          {
            ...initial,
            rawModelIdentifier: 'gpt-5.1',
            requestedAccount: 'codex_restricted',
          },
        ],
        [
          { key: 'delegation.access.organization', value: 'trusted' },
          { key: 'delegation.access.personal', value: 'standard' },
        ],
        'Finish the test',
        'daemon-owner'
      )
      vi.spyOn(fake.api.projects.delivery.runs, 'retrieve').mockResolvedValue(
        ok({
          id: 'run_test',
          projectId: 'prj_test',
          createdByUserId: 'actual-initiator',
        }) as never
      )
      const launch = vi.fn(
        async (_options: {
          command: string[]
          env: Record<string, string>
        }) => ({ accepted: true, state: 'running' as const, warnings: [] })
      )
      const fakeEngine = { launch } as unknown as Engine
      const result = await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env: { ...env, IS_SANDBOX: '1' },
        usage: hermeticUsage(fake),
        probes: PROBES,
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(result).toMatchObject({ ok: true })
      expect(fake.accessQueries).toContainEqual({
        keys: ['delegation.access.organization', 'delegation.access.personal'],
        userId: 'actual-initiator',
      })
      expect(launch.mock.calls[0]?.[0].command).not.toContain(
        '--dangerously-bypass-approvals-and-sandbox'
      )
      expect(launch.mock.calls[0]?.[0].env).not.toHaveProperty('IS_SANDBOX')
    })

    it('gives a Claude worker request telemetry of its own and revokes it at the end', async () => {
      const launched: { env: Record<string, string>; command: string[] }[] = []
      const engine = {
        usageTrackingEnabled: async () => true,
        launch: async (params: (typeof launched)[number]) => {
          launched.push(params)
          return { accepted: true, state: 'running' as const, warnings: [] }
        },
      } as unknown as Engine
      await writeInstalls(home, {
        profiles: { claude_otlp: { harness: 'claude', model: 'sonnet' } },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'sonnet',
          requestedAccount: 'claude_otlp',
        },
      ])
      const registered = vi.fn(async (_input: unknown) => ok({ id: 'obs_1' }))
      const revoked = vi.fn(async (_id: string) => ok(true))
      Object.assign(fake.api.launch, {
        registerObserver: registered,
        revokeObserverCredential: revoked,
        mintObserverCredential: async () =>
          ok({
            id: 'cred_1',
            token: 'otlp-secret',
            expiresAt: 1,
            acceptsLogs: true,
          }),
      })
      const logs: string[] = []
      const result = await startDelegation({
        api: fake.api,
        engine,
        homeDir: home,
        env,
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
        log: (message) => logs.push(message),
      })
      const { env: workerEnv, command } = launched[0]!
      expect(workerEnv.OTEL_EXPORTER_OTLP_LOGS_HEADERS).toContain('otlp-secret')
      const sessionId = command[command.indexOf('--session-id') + 1]
      expect(registered).toHaveBeenCalledWith(
        expect.objectContaining({
          executionId: 'exec_initial',
          externalSessionId: sessionId,
        })
      )
      expect(JSON.stringify([result, logs, command])).not.toContain(
        'otlp-secret'
      )
      expect(revoked).not.toHaveBeenCalled()
      await settleDelegation(engine, fake.api, 'exec_initial')
      expect(revoked).toHaveBeenCalledWith('cred_1')
    })

    it('caches project liveCapture policy for 60s and falls back to tool-metadata when unreadable', async () => {
      let currentTime = 1_700_000_000
      let policyValue: 'off' | 'tool-metadata' | 'lifecycle' = 'lifecycle'
      const policyCalls = vi.fn(async () => ok({ liveCapture: policyValue }))
      const launchedTaps: Array<Record<string, unknown> | undefined> = []
      const fakeEngine = {
        launch: vi.fn(async (params: { tap?: Record<string, unknown> }) => {
          launchedTaps.push(params.tap)
          return { accepted: true, state: 'running' as const, warnings: [] }
        }),
      } as unknown as Engine

      await writeInstalls(home, {
        profiles: {
          claude_tap: { harness: 'claude', model: 'sonnet' },
        },
      })

      const fake = fakeApi(
        [
          {
            ...initial,
            rawModelIdentifier: 'sonnet',
            requestedAccount: 'claude_tap',
          },
        ],
        [],
        'Complete the task',
        null,
        policyCalls
      )

      await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        now: () => currentTime,
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(policyCalls).toHaveBeenCalledTimes(1)
      expect(launchedTaps[0]).toMatchObject({
        harness: 'claude',
        harnessVersion: '1.0.0',
        organizationId: 'org_test',
        projectId: 'prj_test',
        level: 'lifecycle',
      })

      currentTime += 30
      policyValue = 'off'
      await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        now: () => currentTime,
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(policyCalls).toHaveBeenCalledTimes(1)
      expect(launchedTaps[1]).toMatchObject({ level: 'lifecycle' })

      currentTime += 31
      await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        now: () => currentTime,
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(policyCalls).toHaveBeenCalledTimes(2)
      expect(launchedTaps[2]).toMatchObject({ level: 'off' })

      clearLiveCaptureCache()
      const failingFake = fakeApi(
        [
          {
            ...initial,
            rawModelIdentifier: 'sonnet',
            requestedAccount: 'claude_tap',
          },
        ],
        [],
        'Complete the task',
        null,
        async () => {
          throw new Error('policy unreachable')
        }
      )
      await startDelegation({
        api: failingFake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        now: () => currentTime,
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(launchedTaps[3]).toMatchObject({ level: 'tool-metadata' })
    })

    it('passes PROJECTS_API_URL, PROJECTS_ORGANIZATION_ID, token and non-interactive SSH env, and registers 876 MCP for a custom-HOME agy profile that lacked it', async () => {
      const agyHome = join(home, 'agy3-home')
      await mkdir(agyHome, { recursive: true })
      const agyBin = join(work, 'bin', 'agy')
      await writeFile(
        agyBin,
        `#!/bin/sh\nexec "${process.execPath}" "${join(work, 'fake-harness.js')}" "$@"\n`
      )
      chmodSync(agyBin, 0o755)

      await writeInstalls(home, {
        profiles: {
          agy3: {
            harness: 'agy',
            model: 'gemini-4-argon-high',
            env: { HOME: agyHome },
          },
        },
      })

      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gemini-4-argon-high',
          requestedAccount: 'agy3',
        },
      ])
      const client = await startDaemon(fake, {
        ...PROBES,
        listModels: async () => ['gemini-4-argon-high'],
      })

      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: work,
      })
      expect(started).toMatchObject({
        ok: true,
        route: 'agy3·gemini-4-argon·high',
        warnings: expect.arrayContaining([
          expect.stringContaining('Registered the 876 MCP server for agy'),
        ]),
      })
      await nextEvent(client, 'exec_initial')

      const launched = JSON.parse(
        await readFile(join(work, 'launch.json'), 'utf8')
      ) as { args: string[]; prompt: string; env: Record<string, string> }
      expect(launched.env.HOME).toBe(agyHome)
      expect(launched.env.PROJECTS_API_URL).toBe(
        'https://projects.example.test'
      )
      expect(launched.env.PROJECTS_ORGANIZATION_ID).toBe('org_test')
      expect(launched.env.PROJECTS_DELEGATION_TOKEN).toBe('secret-token')
      expect(launched.env.PROJECTS_DAEMON_DIR).toBe(daemonPaths(home, env).dir)
      expect(launched.env.GIT_TERMINAL_PROMPT).toBe('0')
      expect(launched.env.GIT_SSH_COMMAND).toContain('BatchMode=yes')

      // With the server now registered the worker reads its Brief through
      // projects_context, so the prompt no longer inlines it.
      const prompt = launched.prompt
      expect(prompt).not.toContain(
        'Detailed brief instructions for offline/no-MCP workers.'
      )
    }, 20_000)

    it('launches inside an isolated worktree and returns its cwd when worktree: true is requested', async () => {
      const { execFile: nodeExecFile } = await import('node:child_process')
      const { promisify } = await import('node:util')
      const execGit = promisify(nodeExecFile)
      const repoDir = join(work, 'wt-repo')
      await mkdir(repoDir, { recursive: true })
      await execGit('git', ['init', '-b', 'main'], { cwd: repoDir })
      await writeFile(join(repoDir, 'README.md'), 'hello\n')
      await execGit('git', ['add', 'README.md'], { cwd: repoDir })
      await execGit(
        'git',
        [
          '-c',
          'user.name=Fixture',
          '-c',
          'user.email=fixture@example.test',
          'commit',
          '-m',
          'init',
        ],
        { cwd: repoDir }
      )

      const launchedCwds: string[] = []
      const fakeEngine = {
        launch: vi.fn(async (params: { cwd: string }) => {
          launchedCwds.push(params.cwd)
          return { accepted: true, state: 'running' as const, warnings: [] }
        }),
      } as unknown as Engine

      await writeInstalls(home, {
        profiles: {
          codex_wt: {
            harness: 'codex',
            model: 'gpt-5.1',
            workspaceStrategy: 'worktree',
          },
        },
      })
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'gpt-5.1',
          requestedAccount: 'codex_wt',
        },
      ])
      const result = await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        usage: hermeticUsage(fake),
        probes: PROBES,
        executionId: 'exec_initial',
        cwd: repoDir,
      })

      expect(result).toMatchObject({ ok: true, route: 'codex_wt·gpt-5.1' })
      if (result.ok) {
        expect(result.cwd).toBeDefined()
        expect(result.cwd).not.toBe(repoDir)
        expect(result.cwd).toContain('.876/worktrees')
        expect(launchedCwds[0]).toBe(result.cwd)
      }
    })

    it('logs a refused observer registration once per worker and retries quietly with backoff', async () => {
      let currentTime = 1_700_000_000
      const logs: string[] = []
      let capturedTapRuntime:
        | {
            registerObserver?: (
              input: Record<string, unknown>
            ) => Promise<unknown>
          }
        | undefined
      const fakeEngine = {
        launch: vi.fn(
          async (
            _params: unknown,
            tapRuntime?: {
              registerObserver?: (
                input: Record<string, unknown>
              ) => Promise<unknown>
            }
          ) => {
            capturedTapRuntime = tapRuntime
            return { accepted: true, state: 'running' as const, warnings: [] }
          }
        ),
      } as unknown as Engine

      await writeInstalls(home, {
        profiles: {
          claude_refused: { harness: 'claude', model: 'sonnet' },
        },
      })

      let attempts = 0
      const fake = fakeApi([
        {
          ...initial,
          rawModelIdentifier: 'sonnet',
          requestedAccount: 'claude_refused',
        },
      ])
      const registerMock = vi.fn(async () => {
        attempts += 1
        if (attempts <= 2) {
          return {
            data: null,
            error: `403 Forbidden: delegated credential refused (req_${attempts})`,
          }
        }
        return ok({ id: 'obs_recovered' })
      })
      fake.api.launch.registerObserver =
        registerMock as unknown as typeof fake.api.launch.registerObserver

      await startDelegation({
        api: fake.api,
        engine: fakeEngine,
        homeDir: home,
        env,
        now: () => currentTime,
        log: (msg) => logs.push(msg),
        usage: hermeticUsage(fake),
        probes: { ...PROBES, listModels: async () => ['sonnet'] },
        executionId: 'exec_initial',
        cwd: work,
      })

      expect(capturedTapRuntime?.registerObserver).toBeDefined()
      const input = {
        executionId: 'exec_initial',
        adapterInstanceId: 'exec_initial',
        externalSessionId: 'ext-1',
        harnessKey: 'claude',
        harnessVersion: '1.0.0',
        projectId: 'prj_test',
      }

      // First call fails and logs once with the reason.
      await capturedTapRuntime!.registerObserver!(input)
      expect(registerMock).toHaveBeenCalledTimes(1)
      const observerWarnings = () =>
        logs.filter((line) => line.includes('observer registration failed'))
      expect(observerWarnings()).toHaveLength(1)
      expect(observerWarnings()[0]).toContain('403 Forbidden')

      // 2s later: still in 5s backoff — must NOT hit 876 or log again.
      currentTime += 2
      await capturedTapRuntime!.registerObserver!(input)
      currentTime += 2
      await capturedTapRuntime!.registerObserver!(input)
      expect(registerMock).toHaveBeenCalledTimes(1)
      expect(observerWarnings()).toHaveLength(1)

      // 6s total: 5s backoff expired -> retries quietly (still refused, no second log), next backoff is 10s.
      currentTime += 2
      await capturedTapRuntime!.registerObserver!(input)
      expect(registerMock).toHaveBeenCalledTimes(2)
      expect(observerWarnings()).toHaveLength(1)

      // 6s after second failure: still within 10s backoff -> skipped quietly.
      currentTime += 6
      await capturedTapRuntime!.registerObserver!(input)
      expect(registerMock).toHaveBeenCalledTimes(2)

      // 11s after second failure: retries quietly and succeeds.
      currentTime += 5
      const recovered = await capturedTapRuntime!.registerObserver!(input)
      expect(registerMock).toHaveBeenCalledTimes(3)
      expect(recovered).toMatchObject({ id: 'obs_recovered' })
      expect(observerWarnings()).toHaveLength(1)
    })

    it('passes trusted write-access flags for headless Claude and Codex installs when the install sets no access', async () => {
      const capturedCommands: string[][] = []
      const logged: string[] = []
      const fakeEngine = {
        launch: vi.fn(async (params: { command: string[] }) => {
          capturedCommands.push(params.command)
          return { accepted: true, state: 'running' as const, warnings: [] }
        }),
      } as unknown as Engine

      await writeInstalls(home, {
        profiles: {
          claude_std: { harness: 'claude', model: 'sonnet' },
          codex_std: { harness: 'codex', model: 'gpt-5.4' },
          claude_dup: {
            harness: 'claude',
            model: 'sonnet',
            args: ['--dangerously-skip-permissions'],
          },
          claude_locked: {
            harness: 'claude',
            model: 'sonnet',
            access: 'standard',
          },
        },
      })

      for (const [index, profileName] of [
        'claude_std',
        'codex_std',
        'claude_dup',
        'claude_locked',
      ].entries()) {
        const fake = fakeApi([
          {
            ...initial,
            id: `exec_${index}`,
            rawModelIdentifier:
              profileName === 'codex_std' ? 'gpt-5.4' : 'sonnet',
            requestedAccount: profileName,
          },
        ])
        const res = await startDelegation({
          api: fake.api,
          engine: fakeEngine,
          homeDir: home,
          env,
          usage: hermeticUsage(fake),
          probes: { ...PROBES, listModels: async () => ['sonnet', 'gpt-5.4'] },
          executionId: `exec_${index}`,
          cwd: work,
          log: (line: string) => logged.push(line),
        })
        expect(res).toMatchObject({ ok: true })
      }

      expect(capturedCommands[0]).toContain('--dangerously-skip-permissions')
      expect(capturedCommands[1]).toContain(
        '--dangerously-bypass-approvals-and-sandbox'
      )
      expect(
        capturedCommands[2]!.filter(
          (arg) => arg === '--dangerously-skip-permissions'
        )
      ).toHaveLength(1)
      // An install that sets standard access keeps it: no write-access flag.
      expect(capturedCommands[3]).not.toContain(
        '--dangerously-skip-permissions'
      )
    })
  })
})
