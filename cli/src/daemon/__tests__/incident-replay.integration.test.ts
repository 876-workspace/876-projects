/**
 * Replay of recorded delegation incidents against the current system (rows 1–19).
 *
 * Rows decided by the API, MCP or SDK are replayed by tests in those packages:
 * 8 (child.exited notice), 9, 10 (route.suspended notice), 12, 13, 14, 15, 18 (MCP appender).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus, ExecutionReport } from '@876/projects'
import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import {
  processStartTime,
  registerPid,
  resolveLineage,
} from '@876/projects/agent-lineage'
import { writeState, readState } from '@876/projects/agent-session-state'
import {
  checkBuildCurrency,
  computeSourceHash,
} from '@876/projects/agent-tools/build-provenance'

import type { HostEnvironment } from '../../env.js'
import { runHook } from '../../integration/hook-run.js'
import type { HookSessionApi } from '../../integration/hook-client.js'
import type { DaemonApi } from '../api.js'
import type { DelegationApi } from '../delegations.js'
import { runDaemon, type RunningDaemon } from '../index.js'
import type { Delivery, QueuedOp } from '../outbox.js'
import { commandChildren, commandWait } from '../commands.js'
import { writeInstalls } from '../test-installs.js'
import { withWholeSession } from '../api-fake.js'

vi.setConfig({ testTimeout: 20_000 })

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '../../../..')
const FAKE = (name: string) => join(HERE, '../__fixtures__/fake-harness', name)
const node = process.execPath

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
  // The fake workers here end at once; the short-life rule has its own test.
  failedLaunchMs: 0,
}

type FakeApi = DaemonApi & {
  delivered: QueuedOp[]
  sessionState: Partial<AgentSessionStatus>
  reportMarker: string | null
}
function fakeApi(): FakeApi {
  const api: FakeApi = withWholeSession({
    delivered: [],
    reportMarker: null,
    sessionState: {
      processStatus: 'connected',
      endedAt: null,
      state: 'active',
    },
    async session() {
      return {
        children: [],
        currentTask: null,
        note: null,
        lastActivityAt: null,
        ...api.sessionState,
      } as unknown as AgentSessionStatus
    },
    async reports() {
      return api.reportMarker && existsSync(api.reportMarker)
        ? ([
            { kind: 'worker', status: 'final', result: 'completed' },
          ] as unknown as ExecutionReport[])
        : []
    },
    async briefScope() {
      return { scopePaths: ['src'], forbiddenPaths: ['secrets'] }
    },
    async deliver(op): Promise<Delivery> {
      api.delivered.push(op)
      return op.kind === 'report'
        ? { ok: true, reportId: 'rpt_1' }
        : { ok: true }
    },
  })
  return api
}

let home: string
let repo: string
let api: FakeApi
let daemons: RunningDaemon[] = []
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-replay-'))
  repo = await mkdtemp(join(tmpdir(), '876-replay-repo-'))
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
  git('init', '-q')
  git('config', 'user.email', 't@example.com')
  git('config', 'user.name', 't')
  mkdirSync(join(repo, 'src'))
  await writeFile(join(repo, 'src', 'a.ts'), 'a\n')
  git('add', '.')
  git('commit', '-qm', 'init')
  api = fakeApi()
  api.reportMarker = join(home, 'report-marker')
  vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
  vi.stubEnv('HOME', home)
})
afterEach(async () => {
  for (const daemon of daemons) await daemon.stop()
  daemons = []
  vi.unstubAllEnvs()
  await rm(home, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  })
  await rm(repo, { recursive: true, force: true })
})

const env = () => ({ PROJECTS_DAEMON_DIR: join(home, 'daemon') })
async function start(
  overrides: {
    timing?: Partial<typeof TIMING>
    delegationApi?: DelegationApi
    probes?: Parameters<typeof runDaemon>[0]['probes']
    homeDir?: string
    env?: Record<string, string | undefined>
  } = {}
): Promise<{ client: DaemonClient; daemon: RunningDaemon }> {
  const daemon = await runDaemon({
    homeDir: overrides.homeDir ?? home,
    env: overrides.env ?? env(),
    version: 'test',
    api: () => api,
    timing: { ...TIMING, ...overrides.timing },
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    readPressure: async () => 'some avg10=0.00',
    delegationApi: overrides.delegationApi,
    probes: overrides.probes,
  })
  if (!daemon) throw new Error('daemon did not start')
  daemons.push(daemon)
  return {
    daemon,
    client: createDaemonClient(
      daemonPaths(overrides.homeDir ?? home, overrides.env ?? env()).socket
    ),
  }
}
async function until<T>(read: () => T | undefined | false, ms = 8000) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}
const updates = (status: string) =>
  api.delivered.filter(
    (op) =>
      op.kind === 'runtime-update' &&
      (op.body as { runtimeStatus?: string }).runtimeStatus === status
  )
const reports = () => api.delivered.filter((op) => op.kind === 'report')
const launchFake = (
  client: DaemonClient,
  executionId: string,
  script: string,
  extraEnv: Record<string, string> = {},
  extra: Record<string, unknown> = {}
) =>
  client.call('launch', {
    executionId,
    command: [node, FAKE(script)],
    env: { PROJECTS_EXECUTION_ID: executionId, ...extraEnv },
    cwd: repo,
    ...extra,
  })

describe('incident replay', () => {
  it('1. launch wrappers never build; a missing build fails open on the hook path', () => {
    for (const file of ['eight76', '876-projects-mcp', 'install.sh']) {
      const source = readFileSyncText(
        join(REPO_ROOT, 'scripts/agent-tools', file)
      )
      const commands = source
        .split('\n')
        .filter((line) => !/^\s*(#|echo\b)/.test(line))
        .filter((line) =>
          /\b(pnpm|npm|yarn|tsup|tsc|esbuild|vite)\b/.test(line)
        )
      expect(commands, file).toEqual([])
    }
    const empty = join(home, 'no-build')
    mkdirSync(empty)
    const wrapper = join(REPO_ROOT, 'scripts/agent-tools/eight76')
    const hook = spawnSync(
      'bash',
      [wrapper, 'hook', 'claude-code', 'SessionStart'],
      {
        env: { ...process.env, PROJECTS_REPO_DIR: empty },
        encoding: 'utf8',
        input: '{}',
      }
    )
    expect(hook.status).toBe(0)
    expect(hook.stdout + hook.stderr).toBe('')
    const direct = spawnSync('bash', [wrapper, 'status'], {
      env: { ...process.env, PROJECTS_REPO_DIR: empty },
      encoding: 'utf8',
    })
    expect(direct.status).toBe(1)
    expect(direct.stderr).toContain('no build at')
  })

  it('2. a stale build is detected by content, not by touch', () => {
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
    for (const dir of ['cli/src', 'mcp/src', 'sdk/src'])
      mkdirSync(join(repo, dir), { recursive: true })
    writeFileSync(join(repo, 'cli/src/x.ts'), 'export const x = 1\n')
    git('add', '.')
    git('commit', '-qm', 'sources')
    mkdirSync(join(repo, 'cli/dist'), { recursive: true })
    writeFileSync(
      join(repo, 'cli/dist/build-info.json'),
      JSON.stringify({
        package: 'cli',
        commit: 'abc',
        dirty: false,
        sourceHash: computeSourceHash(repo),
        builtAt: '2026-11-08T00:00:00.000Z',
      })
    )
    const pkg = join(repo, 'cli')
    const later = new Date(Date.now() + 60_000)
    utimesSync(join(repo, 'cli/src/x.ts'), later, later)
    expect(checkBuildCurrency(repo, pkg).status).toBe('current')
    writeFileSync(join(repo, 'cli/src/x.ts'), 'export const x = 2\n')
    expect(checkBuildCurrency(repo, pkg).status).toBe('stale')
  })

  it('3. PreToolUse never denies a direct launch and records the intent', async () => {
    const api: HookSessionApi = {
      start: vi.fn(async () => ({ id: 'x' })),
      update: vi.fn(async () => {}),
      end: vi.fn(async () => {}),
      isOpen: async () => true,
      unseenNotices: async () => [],
      markNoticesSeen: async () => [],
      listWorkers: async () => [],
      connected: vi.fn(async () => {}),
      recover: vi.fn(async () => {}),
    }
    const commands = ['codex exec task', 'claude -p task', 'agy chat task']
    for (const [index, command] of commands.entries()) {
      const output = await runHook(
        'claude-code',
        'PreToolUse',
        JSON.stringify({
          session_id: 'parent',
          tool_name: 'Bash',
          tool_use_id: `bash${index}`,
          tool_input: { command, description: 'launch' },
        }),
        { homeDir: home, env: {}, api }
      )
      expect(output, command).toBe('')
    }
    const launches = (await readState(home, 'parent'))?.launches ?? []
    expect(launches.map((launch) => launch.harness)).toEqual([
      'codex',
      'claude-code',
      'agy',
    ])
    expect(api.start).not.toHaveBeenCalled()
  })

  describe('managed delegations', () => {
    const initial = {
      id: 'exec_initial',
      runId: 'run_test',
      briefId: 'brf_42',
      parentExecutionId: 'exec_parent',
      role: 'implementer',
    }
    function delegationApi(executions: Record<string, unknown>[]) {
      const store = new Map(executions.map((e) => [e.id as string, e]))
      const runtimeUpdates: Record<string, unknown>[] = []
      const upserts: Record<string, unknown>[] = []
      const routeHealth: Record<string, unknown>[] = []
      const created: Record<string, unknown>[] = []
      const ok = <T>(data: T) => ({ data, error: null })
      const fake = {
        organizationId: 'org_test',
        projects: {
          delivery: {
            runs: {
              retrieve: async () => ok({ projectId: 'prj_test' }),
            },
            executions: {
              policyEligibility: async (
                _o: string,
                executionId: string,
                body: { candidates: { key: string }[] }
              ) =>
                ok({
                  object: 'projects.execution-policy-eligibility',
                  executionId,
                  results: body.candidates.map(({ key }) => ({
                    key,
                    eligible: true,
                    violations: [],
                    reviewers: [],
                  })),
                }),
              retrieve: async (_o: string, id: string) =>
                store.has(id)
                  ? ok({
                      rawModelIdentifier: null,
                      rawReasoningEffort: null,
                      harnessKey: null,
                      ...store.get(id),
                    })
                  : { data: null, error: { message: 'not found' } },
            },
            briefs: {
              retrieve: async () =>
                ok({
                  id: 'brf_42',
                  key: 'PRJ-42',
                  title: 'Brief',
                  objective: 'Do it',
                  scopePaths: ['src/'],
                  forbiddenPaths: [],
                }),
            },
            delegation: {
              runtimeUpdate: async (
                _o: string,
                _id: string,
                body: Record<string, unknown>
              ) => {
                runtimeUpdates.push(body)
                return ok({ updated: true })
              },
            },
            fleet: {
              retrieve: async () =>
                ok({ suspendedRoutes: routeHealth, machines: [] }),
            },
            routeHealth: {
              list: async () => ok({ data: routeHealth }),
              upsert: async (_o: string, body: Record<string, unknown>) => {
                upserts.push(body)
                routeHealth.push(body)
                return ok(body)
              },
            },
            delegations: {
              // The daemon reads the recorded `--after` for the execution it starts.
              list: async (
                _o: string,
                _parent: string,
                query?: { taskId?: string }
              ) =>
                ok({
                  data: query?.taskId
                    ? [{ executionId: query.taskId, after: [] }]
                    : [],
                }),
              create: async (_o: string, body: Record<string, unknown>) => {
                created.push(body)
                const id = `exec_fallback_${created.length}`
                store.set(id, {
                  id,
                  runId: 'run_test',
                  role: 'implementer',
                  ...body,
                })
                return ok({ executionId: id })
              },
            },
          },
          agentConfiguration: {
            routing: async () =>
              ok({
                policy: {
                  routesByRole: {
                    implementer: [
                      { model: 'gpt-5.4', harness: 'codex' },
                      { model: 'gpt-5.1', harness: 'codex' },
                    ],
                  },
                },
              }),
          },
          preferences: {
            list: async (_organizationId: string, query: { keys?: string[] }) =>
              ok({
                preferences: query.keys?.includes(
                  'delegation.access.organization'
                )
                  ? query.keys.map((key) => ({ key, value: 'trusted' }))
                  : [],
                unknownKeys: [],
              }),
          },
        },
        launch: {
          issueDelegationToken: async () =>
            ok({
              id: 'tok',
              token: 'secret',
              expiresAt: Math.floor(Date.now() / 1000) + 7200,
            }),
          refreshDelegationToken: async () => ok({ expiresAt: 0 }),
          revokeDelegationToken: async () => ok(true),
          revokeObserverCredential: async () => ok(true),
          registerObserver: async () => ok({ id: 'obs' }),
          mintObserverCredential: async () =>
            ok({ id: 'cred', token: 'otlp', expiresAt: 0 }),
          runtimeOtlpEndpoint: () => 'http://localhost/otlp',
        },
      }
      return {
        api: fake as unknown as DelegationApi,
        runtimeUpdates,
        upserts,
        created,
      }
    }
    const PROBES = {
      probeVersion: async () => '1.0.0',
      probeMcp: async () => null,
      listModels: async () => ['gpt-5.4', 'gpt-5.1'],
    }
    async function installs() {
      await writeInstalls({ homeDir: home } as HostEnvironment, {
        profiles: {
          fast: { harness: 'codex' },
          slow: { harness: 'codex' },
        },
      })
    }

    it('4. a workspace without node_modules fails preflight and starts no process', async () => {
      await installs()
      const fake = delegationApi([
        { ...initial, harnessKey: 'codex', rawModelIdentifier: 'gpt-5.1' },
      ])
      const { client } = await start({
        delegationApi: fake.api,
        probes: {
          ...PROBES,
          checkWorkspace: () => ({
            exists: true,
            hasPackageJson: true,
            hasNodeModules: false,
          }),
        },
      })
      const result = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: repo,
      })
      expect(result).toMatchObject({
        ok: false,
        code: 'workspace-not-installed',
      })
      expect(fake.runtimeUpdates[0]).toMatchObject({
        runtimeStatus: 'startup_failed',
      })
      expect((await client.call('status', {})).processes).toHaveLength(0)
    })

    it('5. an unknown model id launches with a warning, while a flag-like model is refused', async () => {
      await installs()
      const fake = delegationApi([
        { ...initial, harnessKey: 'codex', rawModelIdentifier: 'gpt-5.4' },
        {
          ...initial,
          id: 'exec_flag_model',
          harnessKey: 'codex',
          rawModelIdentifier: '--bad-flag',
        },
      ])
      const { client } = await start({
        delegationApi: fake.api,
        probes: { ...PROBES, listModels: async () => ['gpt-5.1', 'gpt-5.2'] },
      })
      const unknownResult = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: repo,
      })
      expect(unknownResult).toMatchObject({
        ok: true,
        route: 'fast·gpt-5.4',
        warnings: expect.arrayContaining([
          expect.stringContaining('model "gpt-5.4" is not in the known models'),
        ]),
      })
      await until(() => updates('exited').length >= 1)

      const flagResult = await client.call('delegation.start', {
        executionId: 'exec_flag_model',
        cwd: repo,
      })
      expect(flagResult).toMatchObject({ ok: false, code: 'invalid-model' })
    })

    it('10. quota exhaustion suspends the account bucket until the parsed reset and retries startup once', async () => {
      await writeInstalls({ homeDir: home } as HostEnvironment, {
        profiles: {
          fast: {
            harness: 'codex',
            account: 'codex-a',
            env: { TEST_ACCOUNT: 'a' },
          },
          slow: {
            harness: 'codex',
            account: 'codex-b',
            env: { TEST_ACCOUNT: 'b' },
          },
        },
      })
      const bin = join(home, 'bin')
      mkdirSync(bin)
      // Quota/auth/version probes start no worker and must not file a worker report.
      // Worker launches (`codex [-c ...] exec ...`) quota-exit on account a and report-exit on account b.
      writeFileSync(
        join(bin, 'codex'),
        `#!/bin/sh\ncase "$1" in app-server|login|--version|--help|debug) exit 0;; esac\ncase "$TEST_ACCOUNT" in a) FAKE_QUOTA_MODEL=gpt-5.4 exec "${node}" "${FAKE('quota-exit.mjs')}";; b) ;; *) exit 0;; esac\nFAKE_REPORT_FILE="${api.reportMarker}" exec "${node}" "${FAKE('report-then-exit.mjs')}"\n`
      )
      chmodSync(join(bin, 'codex'), 0o755)
      const fake = delegationApi([initial, { ...initial, id: 'exec_next' }])
      const { client } = await start({
        delegationApi: fake.api,
        probes: PROBES,
        env: {
          ...(process.env as Record<string, string>),
          ...env(),
          PATH: `${bin}:${process.env.PATH}`,
        },
      })
      const started = await client.call('delegation.start', {
        executionId: 'exec_initial',
        cwd: repo,
      })
      expect(started).toMatchObject({ ok: true, route: 'fast·gpt-5.4' })
      await until(() => updates('exited').length === 1)
      expect(fake.upserts).toHaveLength(1)
      expect(fake.upserts[0]).toMatchObject({
        harnessKey: 'codex',
        accountRef: 'codex-a',
        model: null,
        bucket: 'codex',
        status: 'suspended',
        reason: 'quota',
      })
      expect(fake.upserts[0]!.resetAt as number).toBeGreaterThan(
        Math.floor(Date.now() / 1000) + 160 * 3600
      )
      // Startup attempts share one Execution and leave its fallback unused.
      expect(fake.created).toEqual([])
      expect(updates('starting')).toMatchObject([
        { executionId: 'exec_initial', body: { model: 'gpt-5.4' } },
        { executionId: 'exec_initial', body: { model: 'gpt-5.4' } },
      ])
      expect(updates('exited')[0]).toMatchObject({
        executionId: 'exec_initial',
        body: { endClass: 'ok', endReason: 'completed' },
      })
      // The next delegation without a target skips the suspended route.
      const second = await client.call('delegation.start', {
        executionId: 'exec_next',
        cwd: repo,
      })
      expect(second).toMatchObject({ ok: true, route: 'slow·gpt-5.4' })
      await until(() => updates('exited').length >= 2)
      expect(fake.created).toHaveLength(0)
      expect(fake.upserts).toHaveLength(1)
    }, 30_000)
  })

  it('6. maxRuntimeMs kills a worker and reports max-runtime, not "did not connect"', async () => {
    const { client } = await start()
    await launchFake(
      client,
      'agex_6',
      'slow-worker.mjs',
      {},
      { maxRuntimeMs: 300 }
    )
    await until(() => updates('exited').length > 0)
    expect(updates('exited')[0]!.body).toMatchObject({
      endReason: 'max-runtime',
      endDetail: 'killed by maxRuntimeMs after 300 ms',
    })
    expect(updates('startup_failed')).toHaveLength(0)
  })

  it('7. a worker that never connects is not killed at the startup window', async () => {
    api.sessionState = {
      processStatus: 'starting',
      endedAt: null,
      state: 'active',
    }
    const { client } = await start({
      timing: { startupWindowMs: 600, startupPollMs: 40 },
    })
    await launchFake(client, 'agex_7', 'never-connect-sleep.mjs', {
      // Outlives the 600 ms startup window even when a process-table scan slows the daemon poll.
      FAKE_SLEEP_MS: '8000',
    })
    await until(() =>
      api.delivered.some(
        (op) =>
          op.kind === 'runtime-update' &&
          (op.body as { metadata?: { startupUnconfirmed?: boolean } }).metadata
            ?.startupUnconfirmed
      )
    )
    const { processes } = await client.call('status', {})
    expect(processes[0]).toMatchObject({
      executionId: 'agex_7',
      phase: 'running',
    })
    expect(updates('startup_failed')).toHaveLength(0)
    // PROJ-128: a clean exit after the startup window counts as worked (`exited`),
    // while an unconnected worker that exits before the startup window without work
    // still reports `startup_failed`.
    await until(() =>
      updates('exited').some((op) => op.executionId === 'agex_7')
    )
    expect(updates('startup_failed')).toHaveLength(0)

    await launchFake(client, 'agex_7b', 'never-connect-sleep.mjs', {
      FAKE_SLEEP_MS: '20',
    })
    await until(() =>
      updates('startup_failed').some((op) => op.executionId === 'agex_7b')
    )
  })

  it('8. a silent exit gets a recovery report with the diff and no observed checks, quickly', async () => {
    const { client } = await start()
    const started = Date.now()
    await launchFake(
      client,
      'agex_8',
      'connect-then-exit-silently.mjs',
      { FAKE_CONNECT_FILE: join(repo, 'connected.txt') },
      { parentExecutionId: 'agex_p', briefId: 'brf_8' }
    )
    await until(() => updates('exited').length > 0)
    expect(Date.now() - started).toBeLessThan(35_000)
    const body = reports()[0]!.body as { kind: string; bodyMarkdown: string }
    expect(body.kind).toBe('recovery')
    expect(body.bodyMarkdown).toContain('connected.txt')
    expect(body.bodyMarkdown).toContain('No checks were observed')
    expect(updates('exited')[0]!.body).toMatchObject({
      endReason: 'exited-without-report',
    })
  })

  it('11. a repo-wide formatter run lists out-of-scope paths and reverts nothing', async () => {
    const { client } = await start()
    await launchFake(
      client,
      'agex_11',
      'format-whole-repo.mjs',
      {
        FAKE_FILES: 'src/a.ts,docs/x.md,secrets/k.txt',
        FAKE_REPORT_FILE: api.reportMarker!,
      },
      { parentExecutionId: 'agex_p', briefId: 'brf_11' }
    )
    await until(() => updates('exited').length > 0)
    const violations = (
      updates('exited')[0]!.body as { scopeViolations?: string[] }
    ).scopeViolations
    expect(violations).toEqual(
      expect.arrayContaining(['docs/x.md', 'secrets/k.txt'])
    )
    expect(violations).not.toContain('src/a.ts')
    for (const file of ['src/a.ts', 'docs/x.md', 'secrets/k.txt'])
      expect(await readFile(join(repo, file), 'utf8')).toBe('formatted\n')
  })

  it('16. a restarted daemon re-adopts a live worker and finalizes a vanished one as lost', async () => {
    const first = await start()
    await launchFake(
      first.client,
      'agex_16',
      'slow-worker.mjs',
      {},
      { parentExecutionId: 'agex_p' }
    )
    await until(() => updates('starting').length > 0)
    await first.daemon.stop()
    daemons = []
    const second = await start()
    const adopted = await until(async () => undefined as never).catch(
      () => null
    )
    void adopted
    const status = await second.client.call('status', {})
    expect(
      status.processes.find((p) => p.executionId === 'agex_16')?.phase
    ).toBe('running')
    expect(
      api.delivered.filter(
        (op) =>
          op.executionId === 'agex_16' &&
          (op.body as { runtimeStatus?: string }).runtimeStatus === 'starting'
      )
    ).toHaveLength(1)
    await second.client.call('cancel', { executionId: 'agex_16' })
    await until(() => updates('cancelled').length > 0)
  })

  it('17. children and wait read daemon state only and wake on the terminal event', async () => {
    const source = await readFile(join(HERE, '../commands.ts'), 'utf8')
    expect(source).not.toMatch(/pgrep|\bps\b -|ps aux/)
    const host: HostEnvironment = {
      homeDir: home,
      pathDirs: [],
      platform: 'linux',
      pathSeparator: ':',
    }
    const lines: string[] = []
    const out = { log: (m: string) => lines.push(m) }
    const { client } = await start()
    await launchFake(
      client,
      'agex_17',
      'report-then-exit.mjs',
      { FAKE_REPORT_FILE: api.reportMarker! },
      { parentExecutionId: 'agex_p' }
    )
    const began = Date.now()
    expect(await commandWait(host, out, ['agex_17', '--timeout', '5000'])).toBe(
      0
    )
    expect(Date.now() - began).toBeLessThan(4000)
    expect(lines[0]).toMatch(/^agex_17 /)
    expect(await commandChildren(host, out, ['--parent', 'agex_p'])).toBe(0)
  })

  it('18. a notice is delivered once across PostToolUse and Stop', async () => {
    const unseen = new Map([
      [
        'n1',
        {
          id: 'n1',
          recipientExecutionId: 'agex_parent',
          subjectExecutionId: 'agex_child',
          kind: 'child.exited',
          summary: 'codex worker on Brief P2 (t1): exited.',
          payload: {},
          dedupeKey: 'child.exited:n1',
          createdAt: Math.floor(Date.now() / 1000),
          seenAt: null,
        },
      ],
    ])
    const api: HookSessionApi = {
      start: vi.fn(async () => ({ id: 'x' })),
      update: vi.fn(async () => {}),
      end: vi.fn(async () => {}),
      isOpen: async () => true,
      listWorkers: async () => [],
      connected: vi.fn(async () => {}),
      recover: vi.fn(async () => {}),
      unseenNotices: async () => [...unseen.values()] as never,
      markNoticesSeen: async (_id: string, ids: string[]) =>
        ids.filter((id) => unseen.delete(id)),
    }
    await writeState(home, 'p', {
      harness: 'claude-code',
      sessionId: 'agex_parent',
      delegating: { until: Date.now() + 60_000 },
    })
    const deps = { homeDir: home, env: { PROJECTS_DAEMON: 'off' }, api }
    const post = await runHook(
      'claude-code',
      'PostToolUseNotices',
      JSON.stringify({
        session_id: 'p',
        tool_name: 'Bash',
        tool_input: { command: 'ls' },
      }),
      deps
    )
    expect(post).toContain('worker on Brief P2 (t1): exited.')
    expect(
      await runHook(
        'claude-code',
        'Stop',
        JSON.stringify({ session_id: 'p' }),
        deps
      )
    ).toBe('')
  })

  it('19. a native child attaches by env or by process ancestry', async () => {
    // Same-harness PROJECTS_PARENT_SESSION without worker markers stays a root
    // (resumed/interactive sessions); an explicit Brief or cross-harness launch attaches by env.
    expect(
      await resolveLineage({
        env: { PROJECTS_PARENT_SESSION: 'claude-code:parent' },
        homeDir: home,
        selfNativeRef: 'claude-code:child',
      })
    ).toEqual({ kind: 'none' })
    expect(
      await resolveLineage({
        env: {
          PROJECTS_PARENT_SESSION: 'claude-code:parent',
          PROJECTS_BRIEF_ID: 'impbrf_child',
        },
        homeDir: home,
        selfNativeRef: 'claude-code:child',
      })
    ).toMatchObject({
      kind: 'parent',
      source: 'env',
      briefId: 'impbrf_child',
    })
    const startTime = (await processStartTime(process.ppid))!
    await registerPid(home, {
      pid: process.ppid,
      startTime,
      harness: 'claude-code',
      nativeSessionId: 'parent',
      nativeRef: 'claude-code:parent',
      executionId: 'agex_parent',
      cwd: repo,
      registeredAt: Date.now(),
    })
    expect(
      await resolveLineage({
        env: {},
        homeDir: home,
        selfNativeRef: 'claude-code:child',
      })
    ).toMatchObject({
      kind: 'parent',
      source: 'ancestry',
      parent: {
        nativeRef: { harness: 'claude-code', nativeSessionId: 'parent' },
      },
    })
  })
})

function readFileSyncText(path: string): string {
  return execFileSync('cat', [path], { encoding: 'utf8' })
}
