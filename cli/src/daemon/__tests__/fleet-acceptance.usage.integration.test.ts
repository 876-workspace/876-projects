/**
 * Acceptance cases for usage preflight, quota exits and buckets
 * (README: cli/src/daemon/__tests__/acceptance/README.md, rows U1–U7).
 *
 * A real daemon runs real worker stand-ins (shell scripts the test writes to a
 * temporary bin directory) against a fake Projects API. No harness is started,
 * no model is called, and HOME points at a temporary directory.
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../../env.js'
import { classifyExit } from '../classify.js'
import type { DaemonApi } from '../api.js'
import type { DelegationApi } from '../delegations.js'
import { runDaemon, type RunningDaemon } from '../index.js'
import { formatEndNotice } from '../notices.js'
import type { Delivery, QueuedOp } from '../outbox.js'
import { writeProfilesConfig } from '../profiles.js'
import { runUsageStep, type UsageStepDeps } from '../usage-preflight.js'
import {
  bucketStatus,
  normalizeLedgerRow,
  UsageLedger,
  type LedgerRow,
} from '../usage-ledger.js'
import { ProbeBudget, localProbeLock } from '../usage-probe.js'
import type { LaunchProfileEntry } from '../profiles.js'

vi.setConfig({ testTimeout: 30_000 })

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
const node = process.execPath
const PROBES = {
  probeVersion: async () => '1.0.0',
  probeMcp: async () => null,
  listModels: async () => ['gpt-5.4', 'gpt-5.1'],
}

let home: string
let repo: string
let daemons: RunningDaemon[] = []
let delivered: QueuedOp[]
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-acceptance-usage-'))
  repo = await mkdtemp(join(tmpdir(), '876-acceptance-usage-repo-'))
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
  git('init', '-q')
  git('config', 'user.email', 't@example.com')
  git('config', 'user.name', 't')
  writeFileSync(join(repo, 'a.txt'), 'a\n')
  git('add', '.')
  git('commit', '-qm', 'init')
  delivered = []
  vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
  vi.stubEnv('HOME', home)
})
afterEach(async () => {
  for (const daemon of daemons) await daemon.stop()
  daemons = []
  vi.unstubAllEnvs()
  await new Promise((r) => setTimeout(r, 300))
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  await rm(repo, { recursive: true, force: true })
})

const env = () => ({ PROJECTS_DAEMON_DIR: join(home, 'daemon') })
const initial = {
  id: 'exec_initial',
  runId: 'run_test',
  briefId: 'brf_42',
  parentExecutionId: 'exec_parent',
  role: 'implementer',
}

function fakeDelegationApi(executions: Record<string, unknown>[]) {
  const store = new Map(executions.map((e) => [e.id as string, e]))
  const upserts: Record<string, unknown>[] = []
  const routeHealth: Record<string, unknown>[] = []
  const created: Record<string, unknown>[] = []
  const ok = <T>(data: T) => ({ data, error: null })
  const api = {
    organizationId: 'org_test',
    projects: {
      delivery: {
        executions: {
          retrieve: async (_o: string, id: string) =>
            store.has(id)
              ? ok({ rawModelIdentifier: null, rawReasoningEffort: null, harnessKey: null, ...store.get(id) })
              : { data: null, error: { message: 'not found' } },
          // No execution rule applies to these Briefs.
          policyEligibility: async (_o: string, id: string, body: { candidates: { key: string }[] }) =>
            ok({
              object: 'projects.execution-policy-eligibility',
              executionId: id,
              results: body.candidates.map((candidate) => ({ key: candidate.key, eligible: true, violations: [], reviewers: [] })),
            }),
        },
        briefs: {
          retrieve: async () =>
            ok({ id: 'brf_42', key: 'PRJ-42', title: 'Brief', objective: 'Do it', scopePaths: ['src/'], forbiddenPaths: [] }),
        },
        delegation: { runtimeUpdate: async () => ok({ updated: true }) },
        fleet: { retrieve: async () => ok({ suspendedRoutes: routeHealth, machines: [] }) },
        routeHealth: {
          list: async () => ok({ data: routeHealth }),
          upsert: async (_o: string, body: Record<string, unknown>) => {
            upserts.push(body)
            routeHealth.push(body)
            return ok(body)
          },
        },
        delegations: {
          list: async () => ok({ data: [] }),
          create: async (_o: string, body: Record<string, unknown>) => {
            created.push(body)
            return ok({ executionId: `exec_fallback_${created.length}` })
          },
        },
      },
      agentConfiguration: {
        routing: async () => ok({ policy: { profilesByRole: { implementer: ['fast', 'slow'] } } }),
      },
    },
    launch: {
      issueDelegationToken: async () => ok({ id: 'tok', token: 'secret', expiresAt: Math.floor(Date.now() / 1000) + 7200 }),
      refreshDelegationToken: async () => ok({ expiresAt: 0 }),
      revokeDelegationToken: async () => ok(true),
      revokeObserverCredential: async () => ok(true),
      registerObserver: async () => ok({ id: 'obs' }),
      mintObserverCredential: async () => ok({ id: 'cred', token: 'otlp', expiresAt: 0 }),
      runtimeOtlpEndpoint: () => 'http://localhost/otlp',
    },
  }
  return { api: api as unknown as DelegationApi, upserts, created }
}

/** A `codex` stand-in: answers the quota reader, then runs the scenario per model. */
function writeCodex(scenario: string) {
  const bin = join(home, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'codex'), `#!/bin/sh\ncase "$1" in app-server) exit 0;; esac\n${scenario}\n`)
  chmodSync(join(bin, 'codex'), 0o755)
  return bin
}

async function startDaemon(
  fake: ReturnType<typeof fakeDelegationApi>,
  bin: string,
  extra: { usage?: UsageStepDeps } = {}
): Promise<DaemonClient> {
  const daemonApi: DaemonApi = {
    async session() {
      return { children: [], currentTask: null, note: null, lastActivityAt: null, processStatus: 'connected', endedAt: null, state: 'active' } as never
    },
    async reports() {
      return []
    },
    async briefScope() {
      return { scopePaths: ['src'], forbiddenPaths: [] }
    },
    async deliver(op): Promise<Delivery> {
      delivered.push(op)
      return { ok: true }
    },
  }
  const daemon = await runDaemon({
    homeDir: home,
    env: { ...(process.env as Record<string, string>), ...env(), PATH: `${bin}:${process.env.PATH}` },
    version: 'test',
    timing: TIMING,
    api: () => daemonApi,
    delegationApi: fake.api,
    probes: PROBES,
    ...(extra.usage ? { usage: extra.usage } : {}),
  })
  if (!daemon) throw new Error('daemon did not start')
  daemons.push(daemon)
  return createDaemonClient(daemonPaths(home, env()).socket)
}
const updates = (status: string) =>
  delivered.filter(
    (op) =>
      op.kind === 'runtime-update' &&
      (op.body as { runtimeStatus?: string }).runtimeStatus === status
  )
async function until<T>(read: () => T | undefined | false, ms = 15_000) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

describe('fleet acceptance: quota, usage preflight and buckets', () => {
  it('U1. a worker that hits its quota limit gets a quota notice with the reset within a minute and its route is suspended', async () => {
    await writeProfilesConfig({ homeDir: home } as HostEnvironment, {
      profiles: { fast: { harness: 'codex', model: 'gpt-5.4', account: 'codex-a' } },
    })
    const bin = writeCodex(`echo "You've hit your usage limit. Resets in 4h" >&2\nexit 1`)
    const fake = fakeDelegationApi([initial])
    // One candidate only: nothing to retry on, so the quota end is the final one.
    const client = await startDaemon(fake, bin)
    const launchedAt = Date.now()
    expect(await client.call('delegation.start', { executionId: 'exec_initial', cwd: repo })).toMatchObject({ ok: true })
    await until(() => updates('exited').length === 1)
    expect(Date.now() - launchedAt).toBeLessThan(60_000)

    const exited = updates('exited')[0]!.body as Record<string, unknown>
    expect(exited).toMatchObject({ endClass: 'quota' })
    expect(String(exited.endNotice).split('\n')[0]).toMatch(
      /^876-ended: quota account=codex-a bucket=codex window=\S+ resets=\d{4}-\d{2}-\d{2}T\S+Z run=run_test machine=\S+$/
    )
    expect(String(exited.endNotice)).toContain('Resets in 4h')
    const fourHours = Math.floor(Date.now() / 1000) + 4 * 3600
    expect(Math.abs((exited.quotaResetAt as number) - fourHours)).toBeLessThan(120)
    // The route is suspended for that account, until the same reset.
    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0]).toMatchObject({
      harnessKey: 'codex',
      accountRef: 'codex-a',
      status: 'suspended',
      reason: 'quota',
    })
    expect(Math.abs((fake.upserts[0]!.resetAt as number) - fourHours)).toBeLessThan(120)
  })

  it('U2. a quota exit within 90 s with no explicit target retries on the next candidate in the same Execution', async () => {
    await writeProfilesConfig({ homeDir: home } as HostEnvironment, {
      profiles: {
        fast: { harness: 'codex', model: 'gpt-5.4', account: 'codex-a' },
        slow: { harness: 'codex', model: 'gpt-5.1', account: 'codex-b' },
      },
    })
    const bin = writeCodex(
      `case "$*" in *gpt-5.4*) echo "You've hit your usage limit. Resets in 20h48m" >&2; exit 1;; esac\necho finished`
    )
    const fake = fakeDelegationApi([initial])
    const client = await startDaemon(fake, bin)
    const launchedAt = Date.now()
    expect(await client.call('delegation.start', { executionId: 'exec_initial', cwd: repo })).toMatchObject({ ok: true, profile: 'fast' })
    await until(() => updates('exited').length === 1)
    expect(Date.now() - launchedAt).toBeLessThan(90_000)

    // Both attempts ran on one Execution: first candidate, then the next one.
    expect(updates('starting').map((op) => (op.body as { model: string }).model)).toEqual(['gpt-5.4', 'gpt-5.1'])
    expect(new Set(updates('starting').map((op) => op.executionId))).toEqual(new Set(['exec_initial']))
    expect(fake.created).toEqual([])
    // The first account's route is suspended once, and the parent hears of the
    // outcome once: no quota notice for the attempt that was retried.
    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0]).toMatchObject({ accountRef: 'codex-a', status: 'suspended', reason: 'quota' })
    expect(delivered.filter((op) => (op.body as { endClass?: string }).endClass === 'quota')).toEqual([])
    expect(updates('exited')).toHaveLength(1)
    expect(updates('exited')[0]!.body).toMatchObject({ endClass: 'ok' })
    expect((updates('exited')[0]!.body as { endNotice: string }).endNotice).toContain(
      'attempts: fast (codex-a) -> slow (codex-b)'
    )
  })

  describe('U3. Codex "try again at Nov 15th 2:08 AM"', () => {
    const tail =
      "ERROR: You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://chatgpt.com/explore/plus), or try again at Nov 15th 2:08 AM."

    it('is class quota with a reset read in the machine time zone, not null', () => {
      vi.stubEnv('TZ', 'America/Jamaica') // UTC-5, no daylight saving
      const now = Math.floor(Date.parse('2026-11-14T22:30:00-05:00') / 1000)
      const classification = classifyExit({
        exitCode: 1,
        signal: null,
        exitKnown: true,
        connected: true,
        managed: true,
        outputTail: tail,
        reportResult: null,
        maxRuntimeMs: null,
        cause: 'exit',
        detail: null,
        now,
        launch: { harness: 'codex', account: null, model: 'gpt-5.5' },
      })
      expect(classification.endClass).toBe('quota')
      expect(classification.quota?.resetAt).toBe(Math.floor(Date.parse('2026-11-15T02:08:00-05:00') / 1000))
      const notice = formatEndNotice({
        classification,
        account: 'codex-a',
        bucket: 'codex',
        run: 'run_1',
        machine: 'claudebox',
        cwd: '/work',
        changedFiles: 0,
        reportWritten: false,
        outputTail: tail,
      })
      expect(notice.split('\n')[0]).toContain('resets=2026-11-15T07:08Z')
      expect(notice).not.toContain('resets=unknown')
    })

    it('does the same when a real process prints it and the daemon ends it', async () => {
      vi.stubEnv('TZ', 'America/Jamaica')
      await writeProfilesConfig({ homeDir: home } as HostEnvironment, {
        profiles: { fast: { harness: 'codex', model: 'gpt-5.4', account: 'codex-a' } },
      })
      const bin = writeCodex(`printf '%s\\n' ${JSON.stringify(tail)} >&2\nexit 1`)
      const fake = fakeDelegationApi([initial])
      const client = await startDaemon(fake, bin)
      await client.call('delegation.start', { executionId: 'exec_initial', cwd: repo })
      await until(() => updates('exited').length === 1)
      const exited = updates('exited')[0]!.body as Record<string, unknown>
      expect(exited).toMatchObject({ endClass: 'quota' })
      // 2:08 AM Jamaica is 07:08 UTC, whichever November 15th comes next.
      expect(String(exited.endNotice).split('\n')[0]).toMatch(/resets=\d{4}-11-15T07:08Z/)
      expect(exited.quotaResetAt).toEqual(expect.any(Number))
    })
  })

  describe('usage ledger rows', () => {
    const NOW = 2000
    const reading = (overrides: Partial<LedgerRow> = {}): LedgerRow =>
      normalizeLedgerRow({
        harnessKey: 'agy',
        accountRef: 'agy2',
        bucket: 'claude',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scopeModel: null,
        state: 'exhausted',
        provenance: 'reported',
        usedPercent: 100,
        resetsAt: 10_000,
        observedAt: 1000,
        ...overrides,
      })
    const candidate = (account: string, model: string) => ({
      name: `${account}:${model}`,
      profile: { harness: 'agy', account, model } as LaunchProfileEntry,
    })
    function stepDeps(ledger = new UsageLedger({ homeDir: home })): UsageStepDeps {
      return {
        host: { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
        now: NOW,
        ledger,
        budget: new ProbeBudget(join(home, 'budget.json')),
        lock: localProbeLock(home),
        run: vi.fn(),
        reader: vi.fn(async () => null),
        probe: vi.fn(async () => ({ kind: 'budget-spent' as const })),
      }
    }

    it('U4. a fresh exhaustion refuses a launch before spawn with each candidate’s reset and the accounts free now (recorded quota alone never refuses)', async () => {
      const ledger = new UsageLedger({ homeDir: home })
      await ledger.record([
        reading({ accountRef: 'agy2', resetsAt: 10_000 }),
        reading({ accountRef: 'agy3', resetsAt: 20_000 }),
        reading({ harnessKey: 'claude', accountRef: 'claude2', state: 'available', usedPercent: 41, windowKind: 'five_hour', windowMinutes: 300, resetsAt: 9000, observedAt: 1900 }),
      ])
      const model = 'claude-sonnet-5-5-high'
      const profiles = {
        agy2: { harness: 'agy', account: 'agy2', model } as LaunchProfileEntry,
        agy3: { harness: 'agy', account: 'agy3', model } as LaunchProfileEntry,
        native: { harness: 'claude', account: 'claude2', model: 'claude-sonnet-5-5' } as LaunchProfileEntry,
      }
      // Recorded quota alone never refuses when no live check answers.
      const recordedOnly = await runUsageStep(
        { candidates: [candidate('agy2', model), candidate('agy3', model)], profiles },
        stepDeps(ledger)
      )
      expect(recordedOnly).toMatchObject({ ok: true, unverified: true })

      // A fresh live exhaustion reading refuses before spawn with each candidate's reset and the free accounts.
      const deps = stepDeps(ledger)
      vi.mocked(deps.reader!).mockImplementation(async (subject) => [
        reading({
          accountRef: subject.accountRef,
          resetsAt: subject.accountRef === 'agy2' ? 10_000 : 20_000,
          observedAt: NOW,
        }),
      ])
      const result = await runUsageStep(
        { candidates: [candidate('agy2', model), candidate('agy3', model)], profiles },
        deps
      )
      expect(result.ok).toBe(false)
      if (result.ok) throw new Error('expected a refusal')
      expect(result.reason).toBe('quota')
      const lines = result.message.split('\n')
      expect(lines[0]).toBe(`876-no-quota: ${model}`)
      // One line per candidate, each with its own reset.
      expect(result.message).toMatch(/agy2 \(claude, weekly\)\s+exhausted, resets \S+ \(in \S+\)/)
      expect(result.message).toMatch(/agy3 \(claude, weekly\)\s+exhausted, resets \S+ \(in \S+\)/)
      const resets = [...result.message.matchAll(/resets (\S+) \(in (\S+)\)/g)].map((m) => m[2])
      expect(new Set(resets).size).toBe(2)
      expect(result.message).toMatch(/available now: claude2/)
      // Nothing was started to find this out.
      expect(deps.run).not.toHaveBeenCalled()
      expect(deps.probe).not.toHaveBeenCalled()
    })

    it('U4b. the daemon refuses the same launch on a fresh exhaustion before it starts a process', async () => {
      await writeProfilesConfig({ homeDir: home } as HostEnvironment, {
        profiles: { fast: { harness: 'codex', model: 'gpt-5.4', account: 'codex-a' } },
      })
      const bin = writeCodex(`echo started >> '${join(home, 'started')}'`)
      const fake = fakeDelegationApi([initial])
      const ledger = new UsageLedger({ homeDir: home })
      const now = Math.floor(Date.now() / 1000)
      const freshRow = reading({ harnessKey: 'codex', accountRef: 'codex-a', bucket: 'codex', windowKind: 'five_hour', windowMinutes: 300, resetsAt: now + 3600, observedAt: now })
      const usage: UsageStepDeps = {
        ...stepDeps(ledger),
        now,
        host: { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
        reader: vi.fn(async () => [freshRow]),
      }
      const client = await startDaemon(fake, bin, { usage })
      const result = await client.call('delegation.start', { executionId: 'exec_initial', cwd: repo })
      expect(result).toMatchObject({ ok: false, code: 'no-quota' })
      expect(!result.ok && result.error).toContain('876-no-quota')
      expect((await client.call('status', {})).processes).toHaveLength(0)
      expect(existsSync(join(home, 'started'))).toBe(false)
    })

    it('U5. an agy account out of Claude quota keeps Argon as a separate bucket, and an Argon launch on it proceeds', async () => {
      const ledger = new UsageLedger({ homeDir: home })
      await ledger.record([reading()]) // agy2: claude weekly exhausted
      const rows = await ledger.read()
      expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, NOW)).toMatchObject({ state: 'exhausted' })
      expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'argon' }, NOW).state).not.toBe('exhausted')

      const claudeCandidate = candidate('agy2', 'claude-sonnet-5-5-high')
      const argon = candidate('agy2', 'gemini-4-argon-high')
      // Recorded Claude exhaustion deprioritizes Claude behind Argon on the same account.
      expect(
        await runUsageStep({ candidates: [claudeCandidate, argon] }, stepDeps(ledger))
      ).toMatchObject({ ok: true, chosen: expect.objectContaining({ name: argon.name }) })

      // A live reading that reports Claude exhausted refuses Claude while Argon on the same account still proceeds.
      const deps = stepDeps(ledger)
      vi.mocked(deps.reader!).mockResolvedValue([reading({ observedAt: NOW })])
      expect(await runUsageStep({ candidates: [claudeCandidate] }, deps)).toMatchObject({ ok: false, reason: 'quota' })
      expect(await runUsageStep({ candidates: [argon] }, deps)).toMatchObject({ ok: true, chosen: argon })
    })

    it('U6. the same account on two machines is one set of windows with two instances', async () => {
      // One shared store stands for the Projects API; each machine has its own cache.
      const store = new Map<string, LedgerRow>()
      const key = (row: LedgerRow) => [row.harnessKey, row.accountRef, row.bucket, row.windowKind, row.scopeModel ?? ''].join('|')
      const remote = (machine: string) => ({
        writeRemote: async (rows: LedgerRow[]) => {
          for (const row of rows) store.set(key(row), { ...row, observedOnMachineId: machine } as LedgerRow)
          return true
        },
        readRemote: async () => [...store.values()],
      })
      const claudebox = new UsageLedger({ homeDir: join(home, 'claudebox'), ...remote('claudebox') })
      const main = new UsageLedger({ homeDir: join(home, 'main'), ...remote('main') })
      const sameAccount = { harnessKey: 'claude', accountRef: 'acct-claude-2', bucket: 'claude' }
      await claudebox.record([reading({ ...sameAccount, windowKind: 'five_hour', windowMinutes: 300, state: 'available', usedPercent: 30, resetsAt: 9000 }), reading({ ...sameAccount, windowKind: 'weekly', state: 'available', usedPercent: 60, resetsAt: 90000 })])
      await main.record([reading({ ...sameAccount, windowKind: 'five_hour', windowMinutes: 300, state: 'available', usedPercent: 31, resetsAt: 9000, observedAt: 1500 })])

      // Both machines read one account with one row per window, not one per machine.
      for (const ledger of [claudebox, main]) {
        const rows = (await ledger.read()).filter((row) => row.accountRef === 'acct-claude-2')
        expect(rows.map((row) => row.windowKind).sort()).toEqual(['five_hour', 'weekly'])
      }
      expect(store.size).toBe(2)
      // The instance side (one account, two machine instances) is asserted where
      // the API groups them: delivery.accounts.test.ts and accounts.test.ts.
    })
  })
})
