import { existsSync } from 'node:fs'
import { join } from 'node:path'

import type { Brief, FleetAccount, FleetStatus, Issue } from '@876/projects'
import type { LaunchAdmission } from '@876/projects/agent-daemon'
import type {
  AgentTypeDefinition,
  PackageInstallMode,
} from '@876/projects/agent-types'

import { packageStep } from './packages.js'

/** Every check a launch runs before anything is created (Brief 06). */
export const LAUNCH_CHECK_CODES = [
  'arguments',
  'name',
  'folder',
  'packages',
  'tool',
  'account',
  'model',
  'usage',
  'slots',
  'queue-limit',
  'issue',
  'brief',
  'parent',
  'api',
] as const
export type LaunchCheckCode = (typeof LAUNCH_CHECK_CODES)[number]

export type LaunchCheck = {
  code: LaunchCheckCode
  ok: boolean
  message: string
  /** The command or flag that fixes it; absent when nothing does. */
  fix?: string
  /** `--fix` can repair it. */
  canFix: boolean
  /** The value a fix chose, such as the name of the launch. */
  value?: string
  /** An ok check worth telling: a full machine, an old usage reading, a fix that was made. */
  notice?: boolean
}

/** What the launch would start; the folder and Brief are on this machine or another. */
export type LaunchCheckInput = {
  /** `eight76 run` needs a name; the other launches take none. */
  name?: { value?: string; required: boolean }
  prompt?: string
  cwd: string
  /** The machine the launch goes to: this one, or one from the fleet. */
  machine: { local: boolean; id?: string | null; label: string }
  type: AgentTypeDefinition
  packages: { setting: PackageInstallMode; flag?: boolean }
  /** The tool and account the launch names; without them the daemon picks a route. */
  harness?: string
  account?: string
  model?: string
  brief?: string
  issue?: string
  join?: boolean
  again?: boolean
  ignoreUsage?: boolean
  /** The orchestrator the launch would wait under, for its queue limit. */
  queue?: { parentExecutionId: string; limit: number }
  fix: boolean
  /** Problems found while reading the arguments. */
  argumentProblems?: { message: string; fix?: string }[]
}

export type CheckedRoute =
  | { ok: true; harness: string; routeName: string }
  | {
      ok: false
      code: 'tool' | 'model' | 'account'
      message: string
      fix?: string
    }

/** The reads a check makes. Each may throw or time out; the check retries reads. */
export type LaunchCheckDeps = {
  readBrief?: (id: string) => Promise<{
    brief: Pick<Brief, 'id' | 'title' | 'kind'>
    attempts: { executionId: string; status: string }[]
  } | null>
  readIssue?: (
    key: string
  ) => Promise<
    | (Pick<Issue, 'identifier' | 'title' | 'completedAt' | 'canceledAt'> & {
        claims?: Issue['claims']
      })
    | null
  >
  /** The route this machine would launch with, its tool, sign-in and model checked. */
  checkRoute?: () => Promise<CheckedRoute | null>
  readFleet?: () => Promise<FleetStatus | null>
  /** Whether the target machine has a slot now. */
  admission?: () => Promise<LaunchAdmission | null>
  queuedLaunches?: (parentExecutionId: string) => Promise<number>
  /** The parent the launch would run under, or why there is none. */
  placement?: () => Promise<
    | { ok: true; message?: string }
    | { ok: false; message: string; candidates: string[] }
  >
  install?: (cwd: string) => Promise<{ ok: boolean; error?: string }>
  /** The command that signs an account in, on the machine that reads it. */
  signInCommand?: (account: FleetAccount) => string | null
  now?: () => number
  /** Waits between tries; replaced in tests. */
  sleep?: (ms: number) => Promise<void>
}

const API_TRIES = 3
const API_BUDGET_MS = 20_000
const FRESH_READING_SECONDS = 10 * 60
const LIVE_STATUSES = new Set(['queued', 'starting', 'running', 'waiting'])

/** One read of the API: three tries within 20 seconds in total. */
async function withRetries<T>(
  read: () => Promise<T>,
  deps: LaunchCheckDeps
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)))
  const started = Date.now()
  let last = 'no answer'
  for (let attempt = 1; attempt <= API_TRIES; attempt++) {
    const left = API_BUDGET_MS - (Date.now() - started)
    if (left <= 0) break
    try {
      const value = await Promise.race([
        read(),
        new Promise<never>((_, fail) =>
          setTimeout(
            () => fail(new Error('no answer in time')),
            Math.min(left, API_BUDGET_MS / API_TRIES)
          ).unref?.()
        ),
      ])
      return { ok: true, value }
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
      if (attempt < API_TRIES) await sleep(Math.min(1000 * attempt, left))
    }
  }
  return { ok: false, error: last }
}

const ok = (
  code: LaunchCheckCode,
  message: string,
  notice = false
): LaunchCheck => ({
  code,
  ok: true,
  message,
  canFix: false,
  ...(notice ? { notice: true } : {}),
})

const problem = (
  code: LaunchCheckCode,
  message: string,
  fix?: string,
  canFix = false
): LaunchCheck => ({
  code,
  ok: false,
  message,
  ...(fix ? { fix } : {}),
  canFix,
})

export const firstWords = (text: string) =>
  text.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ').slice(0, 60)

const formatTime = (seconds: number) =>
  new Date(seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')

/** The used-up window of an account, and an account of the same tool with room. */
function usageCheck(
  input: LaunchCheckInput,
  fleet: FleetStatus | null,
  route: CheckedRoute | null,
  nowSeconds: number
): LaunchCheck | null {
  if (!fleet) return null
  const account = fleet.accounts.find(
    (entry) =>
      entry.label === input.account ||
      entry.accountRef === input.account ||
      (!input.account &&
        route?.ok &&
        entry.installs?.some((install) => install.harnessKey === route.harness))
  )
  if (!account) return null
  const window = account.tightestWindow
  if (!window || window.usedPercent === null || window.usedPercent < 100)
    return null
  const resetsAt = window.resetsAt ?? null
  if (resetsAt !== null && resetsAt <= nowSeconds) return null
  const fresh =
    window.observedAt !== undefined &&
    window.observedAt !== null &&
    nowSeconds - window.observedAt < FRESH_READING_SECONDS
  const roomy = fleet.accounts.find(
    (other: FleetAccount) =>
      other.accountRef !== account.accountRef &&
      other.providerKey === account.providerKey &&
      (other.tightestWindow?.usedPercent ?? 0) < 100
  )
  const reset = resetsAt ? ` until ${formatTime(resetsAt)}` : ''
  const message = `${account.label} is used up${reset}.`
  const fix = roomy ? `--account ${roomy.label}` : undefined
  if (!fresh)
    return ok(
      'usage',
      `${message} The reading is more than 10 minutes old, so the launch goes on.`,
      true
    )
  if (input.ignoreUsage)
    return ok('usage', `${message} Started anyway with --ignore-usage.`, true)
  return problem('usage', message, fix ?? '--ignore-usage')
}

/**
 * Runs every check side by side and returns them all. It starts nothing and
 * writes nothing, except the packages `--fix` installs.
 */
export async function runLaunchCheck(
  input: LaunchCheckInput,
  deps: LaunchCheckDeps
): Promise<LaunchCheck[]> {
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000)
  const results: LaunchCheck[] = []
  const apiFailures: string[] = []
  const read = async <T>(value: (() => Promise<T>) | undefined) => {
    if (!value) return undefined
    const answer = await withRetries(value, deps)
    if (!answer.ok) {
      apiFailures.push(answer.error)
      return undefined
    }
    return answer.value
  }

  for (const argument of input.argumentProblems ?? [])
    results.push(problem('arguments', argument.message, argument.fix))

  const [brief, issue, route, fleet, admission, queued, placement] =
    await Promise.all([
      input.brief ? read(() => deps.readBrief!(input.brief!)) : undefined,
      input.issue ? read(() => deps.readIssue!(input.issue!)) : undefined,
      input.machine.local ? deps.checkRoute?.() : undefined,
      read(deps.readFleet),
      read(deps.admission),
      // The API counts the queue again when it creates the launch, so an
      // unreadable count here stops nothing.
      input.queue && deps.queuedLaunches
        ? deps
            .queuedLaunches(input.queue.parentExecutionId)
            .catch(() => undefined)
        : undefined,
      read(deps.placement),
    ])

  // Name: only `eight76 run` needs one.
  if (input.name?.required && !input.name.value?.trim()) {
    const derived =
      brief?.brief.title ??
      issue?.title ??
      (input.prompt ? firstWords(input.prompt) : '')
    if (input.fix && derived)
      results.push({
        ...ok('name', `Named the launch "${derived}".`, true),
        value: derived,
      })
    else
      results.push(
        problem(
          'name',
          'The launch has no name.',
          '--name <text>',
          Boolean(derived)
        )
      )
  }

  // Folder and packages, on this machine.
  if (input.machine.local) {
    if (!existsSync(input.cwd))
      results.push(problem('folder', `${input.cwd} does not exist.`, input.cwd))
    else if (
      existsSync(join(input.cwd, 'package.json')) &&
      !existsSync(join(input.cwd, 'node_modules'))
    ) {
      const step = packageStep({
        needsPackages: input.type.needsPackages,
        setting: input.packages.setting,
        ...(input.packages.flag !== undefined
          ? { flag: input.packages.flag }
          : {}),
      })
      if (step === 'install' && input.fix && deps.install) {
        const installed = await deps.install(input.cwd)
        results.push(
          installed.ok
            ? ok('packages', `Installed the packages in ${input.cwd}.`, true)
            : problem(
                'packages',
                `Packages could not be installed in ${input.cwd}. ${installed.error ?? ''}`.trim(),
                '--install',
                true
              )
        )
      } else if (step === 'install')
        results.push(
          ok(
            'packages',
            `Packages are installed in ${input.cwd} before the start.`,
            true
          )
        )
      else if (step === 'ask')
        results.push(
          problem(
            'packages',
            `The ${input.type.name} needs packages and ${input.cwd} has none.`,
            '--install',
            true
          )
        )
      else if (step === 'skip')
        results.push(
          ok(
            'packages',
            `Starts without packages: ${input.cwd} has none installed.`,
            true
          )
        )
    }
  }

  // Tool, account and model of the route on this machine.
  if (route && !route.ok)
    results.push(problem(route.code, route.message, route.fix))

  // Account signed in on another machine, from the fleet.
  if (!input.machine.local && input.account && fleet) {
    const account = fleet.accounts.find(
      (entry) =>
        entry.label === input.account || entry.accountRef === input.account
    )
    const onMachine =
      !input.machine.id || account?.machines.includes(input.machine.id)
    if (account?.readiness?.state === 'signed-out' && onMachine)
      results.push(
        problem(
          'account',
          `${account.label} is signed out on ${input.machine.label}${account.readiness.detail ? `: ${account.readiness.detail}` : ''}.`,
          deps.signInCommand?.(account) ??
            `Sign in to ${account.label} on ${input.machine.label}.`
        )
      )
  }

  const usage = usageCheck(input, fleet ?? null, route ?? null, nowSeconds)
  if (usage) results.push(usage)

  // A full machine is a notice: the launch waits its turn.
  if (admission && admission.decision !== 'admitted')
    results.push(
      ok(
        'slots',
        `${admission.machineLabel ?? input.machine.label} is full; the launch waits${admission.queuePosition ? `, place ${admission.queuePosition} in the queue` : ''}.`,
        true
      )
    )

  if (input.queue && queued !== undefined) {
    const { limit } = input.queue
    if (queued > 0 && queued >= limit)
      results.push(
        problem(
          'queue-limit',
          `${queued} launches already wait for this orchestrator; the limit is ${limit}.`,
          'eight76 batch run, for many inputs'
        )
      )
  }

  if (input.issue) {
    if (issue === null)
      results.push(problem('issue', `Issue ${input.issue} was not found.`))
    else if (issue) {
      if (issue.completedAt || issue.canceledAt)
        results.push(problem('issue', `Issue ${issue.identifier} is closed.`))
      const holder = (issue.claims ?? []).find((claim) => !claim.joined)
      if (holder && !input.join)
        results.push(
          problem(
            'issue',
            `Issue ${issue.identifier} is claimed by ${holder.sessionId}${holder.machineId ? ` on ${holder.machineId}` : ''}.`,
            '--join'
          )
        )
    }
  }

  if (input.brief) {
    if (brief === null)
      results.push(problem('brief', `Brief ${input.brief} was not found.`))
    else if (brief) {
      const live = brief.attempts.find((attempt) =>
        LIVE_STATUSES.has(attempt.status)
      )
      if (live && !input.again)
        results.push(
          problem(
            'brief',
            `Brief ${input.brief} already has a live worker, ${live.executionId}.`,
            '--again'
          )
        )
    }
  }

  if (placement && !placement.ok)
    results.push(
      problem(
        'parent',
        placement.message,
        placement.candidates.length
          ? `--parent ${placement.candidates.join(' | --parent ')}`
          : '--parent <id>'
      )
    )

  if (apiFailures.length)
    results.push(
      problem(
        'api',
        `876 Projects did not answer after ${API_TRIES} tries (${apiFailures[0]}).`
      )
    )
  return results
}

export const launchProblems = (checks: readonly LaunchCheck[]) =>
  checks.filter((check) => !check.ok)

/** One line per problem, then its fix; notices after the problems. */
export function formatLaunchChecks(checks: readonly LaunchCheck[]): string[] {
  const problems = launchProblems(checks)
  const notices = checks.filter((check) => check.ok && check.notice)
  return [
    ...problems.flatMap((check) => [
      `${check.message}`,
      ...(check.fix
        ? [`  Fix: ${check.fix}${check.canFix ? ' (or --fix)' : ''}`]
        : []),
    ]),
    ...notices.map((check) => `Note: ${check.message}`),
  ]
}

/** The `--json` answer of every launch: one document. */
export type LaunchAnswer = {
  ok: boolean
  state: 'started' | 'queued' | 'refused'
  executionId: string | null
  reason: string | null
  checks: LaunchCheck[]
}

export function refusedAnswer(
  checks: LaunchCheck[],
  executionId: string | null = null
): LaunchAnswer {
  const [first] = launchProblems(checks)
  return {
    ok: false,
    state: 'refused',
    executionId,
    reason: first?.message ?? null,
    checks,
  }
}
