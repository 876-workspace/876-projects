import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  buildWorkHandoffPrompt,
  EXTERNAL_WORKER_LABELS,
  externalWorkerHarnessSchema,
  externalWorkerModel,
  isLoopbackApiUrl,
  LOOPBACK_HANDOFF_MESSAGE,
  type Brief,
  type ExternalWorkerHarness,
  type IssuedWorkHandoff,
  type PlanPhase,
  type WorkHandoff,
} from '@876/projects'
import { normalizeRepository } from '@876/projects/repository-identity'
import type { CliOutput } from './cli.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import { readProjectManifest } from './project-manifest.js'

const AGENTS = externalWorkerHarnessSchema.options.join('|')

const USAGE = `Usage: eight76 handoff <create|list|show|key|revoke|close|identify>
  handoff create --plan <slug> [--briefs 1-6] --agent <${AGENTS}> [--model <name>] [--days 7] [--no-key] [--branch <name>] [--project <KEY>] [--json]
  handoff create --brief <id> [--brief <id> ...] --agent <${AGENTS}> [--model <name>] [--days 7] [--no-key] [--branch <name>] [--json]
  handoff list [--all] [--json]
  handoff show <id> [--json]
  handoff key <id> [--days 7] [--branch <name>] [--json]
  handoff revoke <id> [--json]
  handoff close <id> [--json]
  handoff identify <pull request URL> --agent <${AGENTS}> [--model <name>] [--issue <key>] [--json]`

type HandoffApi = Pick<
  NonNullable<Awaited<ReturnType<typeof resolveDelegationApi>>>,
  'baseUrl' | 'organizationId' | 'projects'
>

export type HandoffCommandDeps = {
  resolveApi?: (homeDir: string) => Promise<HandoffApi | null>
  cwd?: string
  /** `origin` of the checkout the command runs in, or null. */
  readRemote?: (cwd: string) => Promise<string | null>
  /** Unix seconds; tests pin it. */
  now?: () => number
  /** The session that hands the work out; a launcher sets it. */
  executionId?: string
}

/** A refusal the person can act on: exit code 2 for input, 1 for the rest. */
class HandoffError extends Error {
  constructor(
    message: string,
    readonly exitCode: 1 | 2 = 1
  ) {
    super(message)
  }
}

type Flags = {
  values: Map<string, string[]>
  switches: Set<string>
  positional: string[]
}

type FlagNames = { values?: string[]; switches?: string[]; id?: boolean }

function parseFlags(args: string[], allowed: FlagNames): Flags {
  const flags: Flags = {
    values: new Map(),
    switches: new Set(),
    positional: [],
  }
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!
    if (!arg.startsWith('-')) {
      flags.positional.push(arg)
    } else if (arg === '--json' || allowed.switches?.includes(arg)) {
      flags.switches.add(arg)
    } else if (allowed.values?.includes(arg)) {
      const value = args[++index]
      if (!value?.trim() || value.startsWith('--'))
        throw new HandoffError(`${arg} needs a value.`, 2)
      flags.values.set(arg, [...(flags.values.get(arg) ?? []), value.trim()])
    } else {
      throw new HandoffError(`Unknown option ${arg}.`, 2)
    }
  }
  if (flags.positional.length !== (allowed.id ? 1 : 0))
    throw new HandoffError(USAGE, 2)
  return flags
}

function single(flags: Flags, name: string): string | undefined {
  const values = flags.values.get(name)
  if (values && values.length > 1)
    throw new HandoffError(`Use ${name} once.`, 2)
  return values?.[0]
}

function parseDays(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const days = /^\d+$/.test(value) ? Number(value) : NaN
  if (!(days >= 1 && days <= 30))
    throw new HandoffError('--days takes a whole number from 1 to 30.', 2)
  return days
}

/** `1-6`, `1,3` and `2` as phase numbers, each once and in the order given. */
export function parsePhaseNumbers(value: string): number[] {
  const numbers = new Set<number>()
  for (const part of value.split(',')) {
    const match = /^\s*(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s*$/.exec(part)
    const from = Number(match?.[1])
    const to = Number(match?.[2] ?? match?.[1])
    if (!match || from < 1 || to < from)
      throw new HandoffError(
        `--briefs takes phase numbers such as 1-6, 1,3 or 2, not "${value}".`,
        2
      )
    for (let number = from; number <= to; number++) numbers.add(number)
  }
  return [...numbers]
}

type Api = HandoffApi & { now: number }

function unwrap<T>(
  result: { data: T; error: null | { message: string } },
  action: string
): NonNullable<T> {
  if (
    result.error !== null ||
    result.data === null ||
    result.data === undefined
  )
    throw new HandoffError(
      `Could not ${action}: ${result.error?.message ?? 'Projects sent no answer.'}`
    )
  return result.data
}

async function resolveProjectId(
  api: Api,
  cwd: string,
  flag: string | undefined
): Promise<string> {
  const manifest = flag ? null : readProjectManifest(cwd)
  const project =
    flag ?? (manifest?.status === 'ok' ? manifest.manifest.project : null)
  if (!project)
    throw new HandoffError(
      'No project found here. Run the command in a repository with .876/project.json, or pass --project <KEY>.',
      2
    )
  if (project.startsWith('prj_')) return project
  let startingAfter: string | undefined
  do {
    const page = unwrap(
      await api.projects.projects.list(api.organizationId, {
        limit: 100,
        ...(startingAfter ? { startingAfter } : {}),
      }),
      'list projects'
    )
    const found = page.data.find(
      (row) => row.key.toUpperCase() === project.toUpperCase()
    )
    if (found) return found.id
    startingAfter = page.has_more ? page.data.at(-1)?.id : undefined
  } while (startingAfter)
  throw new HandoffError(`Project ${project} was not found.`)
}

async function findPlanId(api: Api, projectId: string, slug: string) {
  const matches: string[] = []
  let cursor: string | undefined
  do {
    const page = unwrap(
      await api.projects.plans.list(api.organizationId, projectId, {
        limit: 100,
        ...(cursor ? { starting_after: cursor } : {}),
      }),
      'list plans'
    )
    for (const plan of page.data)
      if ([plan.id, plan.slug, plan.sourceFolder].includes(slug))
        matches.push(plan.id)
    cursor = page.has_more ? page.data.at(-1)?.id : undefined
  } while (cursor)
  if (matches.length === 1) return matches[0]!
  throw new HandoffError(
    matches.length
      ? `More than one plan is called ${slug}. Pass its ID to --plan.`
      : `Plan ${slug} was not found.`
  )
}

type PhaseBriefs = { phase: PlanPhase; briefs: Brief[] }

const isClosed = (brief: Brief) =>
  Boolean(brief.closedAt) || brief.status === 'completed'

const phaseLine = ({ phase, briefs }: PhaseBriefs) =>
  `Phase ${phase.number}: ${briefs.map((brief) => `${brief.title} (${brief.key})`).join(', ')}`

async function readPlanBriefs(
  api: Api,
  projectId: string,
  planId: string
): Promise<PhaseBriefs[]> {
  const phases = unwrap(
    await api.projects.plans.phases.list(api.organizationId, projectId, planId),
    'read the phases of the plan'
  )
  return Promise.all(
    [...phases.data]
      .sort((a, b) => a.position - b.position || a.number - b.number)
      .map(async (phase) => {
        const briefs = unwrap(
          await api.projects.delivery.phases.briefs(
            api.organizationId,
            phase.id
          ),
          `read the Briefs of phase ${phase.number}`
        )
        return {
          phase,
          briefs: [...briefs.data].sort((a, b) => a.position - b.position),
        }
      })
  )
}

/** Picks the Briefs to hand off, and says in a line each which stay behind. */
export function chooseBriefs(
  plan: PhaseBriefs[],
  phaseNumbers: number[] | null
): { briefs: Brief[]; leftOut: string[] } {
  if (phaseNumbers) {
    const briefs = phaseNumbers.flatMap((number) => {
      const found = plan.filter(
        (row) => row.phase.number === number && row.briefs.length > 0
      )
      if (found.length === 0) {
        const existing = plan.filter((row) => row.briefs.length > 0)
        throw new HandoffError(
          `Phase ${number} has no Brief. ${
            existing.length
              ? `The plan has:\n${existing.map(phaseLine).join('\n')}`
              : 'The plan has no Briefs yet.'
          }`
        )
      }
      return found.flatMap((row) => row.briefs)
    })
    const closed = briefs.find(isClosed)
    if (closed)
      throw new HandoffError(
        `Brief ${closed.key} (${closed.title}) is already closed. Leave its phase out of --briefs.`
      )
    return { briefs, leftOut: [] }
  }

  const briefs: Brief[] = []
  const leftOut: string[] = []
  for (const row of plan)
    for (const brief of row.briefs) {
      const reason = isClosed(brief)
        ? 'closed'
        : brief.kind === 'documentation'
          ? 'documentation'
          : null
      if (reason)
        leftOut.push(
          `Left out phase ${row.phase.number}: ${brief.title} (${brief.key}), ${reason}.`
        )
      else briefs.push(brief)
    }
  if (briefs.length === 0)
    throw new HandoffError(
      ['The plan has no open Brief to hand off.', ...leftOut].join('\n')
    )
  return { briefs, leftOut }
}

function parseAgent(value: string | undefined): ExternalWorkerHarness {
  const agent = externalWorkerHarnessSchema.safeParse(value)
  if (agent.success) return agent.data
  throw new HandoffError(
    `--agent takes ${externalWorkerHarnessSchema.options.join(' or ')}.`,
    2
  )
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function ago(at: number | null, now: number): string {
  if (at === null) return 'never'
  const minutes = Math.max(0, Math.floor((now - at) / 60))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${plural(hours, 'hour')} ago`
  return `${plural(Math.floor(hours / 24), 'day')} ago`
}

const day = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 10)

function keyState(handoff: WorkHandoff): string {
  if (!handoff.key) return 'none'
  const { state, lastFour, expiresAt } = handoff.key
  if (state === 'revoked') return `ends in ${lastFour}, revoked`
  return `ends in ${lastFour}, ${state === 'expired' ? 'expired' : 'works until'} ${day(expiresAt)}`
}

const finishedCount = (handoff: WorkHandoff) =>
  handoff.items.filter((item) => item.status === 'finished').length

function listLine(handoff: WorkHandoff, now: number): string {
  return [
    handoff.id,
    handoff.harnessName,
    handoff.title,
    `${finishedCount(handoff)} of ${handoff.items.length} finished`,
    `last update ${ago(handoff.lastContactAt, now)}`,
    ...(handoff.status === 'closed' ? ['closed'] : []),
  ].join('  ')
}

function showLines(handoff: WorkHandoff, now: number): string[] {
  return [
    `${handoff.title} (${handoff.id})`,
    `Agent: ${[handoff.harnessName, handoff.model].filter(Boolean).join(', ')}`,
    `State: ${handoff.status}${handoff.closeReason ? ` (${handoff.closeReason})` : ''}`,
    `Key: ${keyState(handoff)}`,
    `Last update: ${ago(handoff.lastContactAt, now)}`,
    ...handoff.items.flatMap((item) => [
      `${item.position}. ${item.title} (${item.briefKey}): ${item.status}`,
      ...(item.message
        ? [`   ${item.message} (${ago(item.messageAt, now)})`]
        : []),
      ...(item.pullRequestUrl ? [`   ${item.pullRequestUrl}`] : []),
    ]),
  ]
}

async function originRemote(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await promisify(execFile)(
      'git',
      ['remote', 'get-url', 'origin'],
      { cwd }
    )
    return stdout.trim() || null
  } catch {
    return null
  }
}

/** `owner/name` for GitHub, `host/owner/name` elsewhere; never user or token. */
function repositoryName(remote: string | null): string | null {
  const repository = remote ? normalizeRepository(remote) : ''
  return repository.replace(/^github\.com\//, '') || null
}

type Printer = { log: (line: string) => void; note: (line: string) => void }

async function printPrompt(
  api: Api,
  print: Printer,
  issued: IssuedWorkHandoff,
  options: {
    apiUrl: string
    branch: string | null
    remote: string | null
    json: boolean
  }
) {
  const { handoff, key } = issued
  let folder: string | null = null
  if (handoff.planId) {
    const plan = await api.projects.plans.retrieve(
      api.organizationId,
      handoff.projectId,
      handoff.planId
    )
    if (plan.error === null) folder = plan.data.sourceFolder ?? null
    else
      print.note(
        `Could not read the plan (${plan.error.message}); the prompt names no plan folder.`
      )
  }
  const prompt = buildWorkHandoffPrompt({
    handoff,
    key,
    apiUrl: options.apiUrl,
    repository: repositoryName(options.remote),
    integrationBranch: options.branch,
    planPath: folder ? `plans/${folder}` : null,
  })
  print.note(
    `Handoff ${handoff.id} for ${handoff.harnessName}: ${plural(handoff.items.length, 'Brief')}. Paste the prompt into the agent.`
  )
  if (!options.branch)
    print.note(
      'The prompt names no integration branch. Add --branch <name> to include one.'
    )
  if (key && handoff.key) {
    print.note(
      `Allow this host in the agent's network settings: ${new URL(options.apiUrl).host}`
    )
    print.note(
      `The key works until ${day(handoff.key.expiresAt)} and is shown only this once.`
    )
  }
  if (options.json) print.log(JSON.stringify({ handoff, prompt }, null, 2))
  else print.log(prompt.trimEnd())
}

function requireReachable(baseUrl: string | undefined): string {
  if (!baseUrl)
    throw new HandoffError('Projects credentials name no API address.')
  if (isLoopbackApiUrl(baseUrl))
    throw new HandoffError(LOOPBACK_HANDOFF_MESSAGE)
  return baseUrl
}

async function runCreate(
  api: Api,
  print: Printer,
  args: string[],
  deps: Required<Pick<HandoffCommandDeps, 'cwd' | 'readRemote'>> &
    HandoffCommandDeps
) {
  const flags = parseFlags(args, {
    values: [
      '--plan',
      '--briefs',
      '--brief',
      '--agent',
      '--model',
      '--days',
      '--branch',
      '--project',
    ],
    switches: ['--no-key'],
  })
  const plan = single(flags, '--plan')
  const named = flags.values.get('--brief') ?? []
  const range = single(flags, '--briefs')
  if (Boolean(plan) === named.length > 0)
    throw new HandoffError('Pass --plan <slug> or --brief <id>, not both.', 2)
  if (range && !plan) throw new HandoffError('--briefs goes with --plan.', 2)
  const harness = parseAgent(single(flags, '--agent'))
  const model = single(flags, '--model')
  if (externalWorkerModel(harness, model) === null)
    throw new HandoffError('--model needs a value.', 2)
  const expiresInDays = parseDays(single(flags, '--days'))
  const phaseNumbers = range ? parsePhaseNumbers(range) : null
  const withKey = !flags.switches.has('--no-key')
  const apiUrl = withKey ? requireReachable(api.baseUrl) : (api.baseUrl ?? '')

  let briefIds = named
  if (plan) {
    const projectId = await resolveProjectId(
      api,
      deps.cwd,
      single(flags, '--project')
    )
    const planId = await findPlanId(api, projectId, plan)
    const chosen = chooseBriefs(
      await readPlanBriefs(api, projectId, planId),
      phaseNumbers
    )
    chosen.leftOut.forEach(print.note)
    briefIds = chosen.briefs.map((brief) => brief.id)
  }
  const issued = unwrap(
    await api.projects.delivery.workHandoffs.create(api.organizationId, {
      briefIds,
      harness,
      ...(model ? { model } : {}),
      withKey,
      ...(expiresInDays ? { expiresInDays } : {}),
      ...(deps.executionId ? { createdByExecutionId: deps.executionId } : {}),
    }),
    `hand the work to ${EXTERNAL_WORKER_LABELS[harness]}`
  )
  await printPrompt(api, print, issued, {
    apiUrl,
    branch: single(flags, '--branch') ?? null,
    remote: await deps.readRemote(deps.cwd),
    json: flags.switches.has('--json'),
  })
}

async function runKey(
  api: Api,
  print: Printer,
  args: string[],
  deps: Required<Pick<HandoffCommandDeps, 'cwd' | 'readRemote'>>
) {
  const flags = parseFlags(args, { values: ['--days', '--branch'], id: true })
  const expiresInDays = parseDays(single(flags, '--days'))
  const apiUrl = requireReachable(api.baseUrl)
  const issued = unwrap(
    await api.projects.delivery.workHandoffs.replaceKey(
      api.organizationId,
      flags.positional[0]!,
      expiresInDays ? { expiresInDays } : {}
    ),
    'replace the key'
  )
  print.note('The key before this one no longer works.')
  await printPrompt(api, print, issued, {
    apiUrl,
    branch: single(flags, '--branch') ?? null,
    remote: await deps.readRemote(deps.cwd),
    json: flags.switches.has('--json'),
  })
}

async function runList(api: Api, print: Printer, args: string[]) {
  const flags = parseFlags(args, { switches: ['--all'] })
  const list = unwrap(
    await api.projects.delivery.workHandoffs.list(api.organizationId, {
      state: flags.switches.has('--all') ? 'all' : 'open',
    }),
    'list handoffs'
  )
  if (flags.switches.has('--json'))
    return print.log(JSON.stringify(list.data, null, 2))
  if (list.data.length === 0)
    return print.log(
      flags.switches.has('--all') ? 'No handoffs.' : 'No open handoffs.'
    )
  for (const handoff of list.data) print.log(listLine(handoff, api.now))
  if (list.has_more)
    print.note(`Showing the newest ${list.data.length} handoffs.`)
}

async function runOne(
  command: 'show' | 'revoke' | 'close',
  api: Api,
  print: Printer,
  args: string[]
) {
  const flags = parseFlags(args, { id: true })
  const id = flags.positional[0]!
  const handoffs = api.projects.delivery.workHandoffs
  const handoff =
    command === 'show'
      ? unwrap(
          await handoffs.retrieve(api.organizationId, id),
          `read handoff ${id}`
        )
      : command === 'revoke'
        ? unwrap(
            await handoffs.revokeKey(api.organizationId, id),
            'revoke the key'
          )
        : unwrap(
            await handoffs.close(api.organizationId, id),
            'close the handoff'
          )
  if (flags.switches.has('--json'))
    return print.log(JSON.stringify(handoff, null, 2))
  if (command === 'show') return showLines(handoff, api.now).forEach(print.log)
  if (command === 'revoke')
    return print.log(
      `The key of ${handoff.title} no longer works. The handoff stays ${handoff.status}.`
    )
  const released = handoff.items.filter((item) => item.status === 'released')
  print.log(
    `Closed ${handoff.title}.${released.length ? ` ${plural(released.length, 'Brief')} can go to another agent.` : ''}`
  )
}

/** Says by hand who opened a pull request 876 did not make. */
async function runIdentify(api: Api, print: Printer, args: string[]) {
  const flags = parseFlags(args, {
    values: ['--agent', '--model', '--issue'],
    id: true,
  })
  const harness = parseAgent(single(flags, '--agent'))
  const model = single(flags, '--model')
  const issue = single(flags, '--issue')
  const pullRequest = unwrap(
    await api.projects.delivery.workHandoffs.identifyOutside(
      api.organizationId,
      {
        pullRequestUrl: flags.positional[0]!,
        agent: harness,
        ...(model ? { model } : {}),
        ...(issue ? { issue } : {}),
      }
    ),
    'identify the pull request'
  )
  if (flags.switches.has('--json'))
    return print.log(JSON.stringify(pullRequest, null, 2))
  print.log(
    [
      `#${pullRequest.number} ${pullRequest.title}`,
      [pullRequest.agentName, pullRequest.model].filter(Boolean).join(', '),
      ...pullRequest.issueKeys,
    ].join('  ')
  )
}

/**
 * `eight76 handoff`: gives a plan's Briefs to a cloud agent and follows the
 * work. The prompt is the only thing `create` and `key` write to stdout, so it
 * can be piped to a file the person chooses; notes go to stderr.
 */
export async function commandHandoff(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: HandoffCommandDeps = {}
): Promise<number> {
  const print: Printer = {
    log: (line) => out.log(line),
    note: (line) => (out.error ?? console.error)(line),
  }
  const [command, ...rest] = args
  const known = ['create', 'list', 'show', 'key', 'revoke', 'close', 'identify']
  if (!command || !known.includes(command)) {
    print.note(USAGE)
    return 2
  }
  try {
    const resolved = await (deps.resolveApi ?? resolveDelegationApi)(
      env.homeDir
    )
    if (!resolved) {
      print.note('Projects credentials unavailable. Run eight76 login.')
      return 1
    }
    const api: Api = {
      baseUrl: resolved.baseUrl,
      organizationId: resolved.organizationId,
      projects: resolved.projects,
      now: deps.now?.() ?? Math.floor(Date.now() / 1000),
    }
    const place = {
      cwd: deps.cwd ?? process.cwd(),
      readRemote: deps.readRemote ?? originRemote,
      executionId:
        deps.executionId ?? process.env.PROJECTS_EXECUTION_ID?.trim(),
    }
    if (command === 'create') await runCreate(api, print, rest, place)
    else if (command === 'key') await runKey(api, print, rest, place)
    else if (command === 'list') await runList(api, print, rest)
    else if (command === 'identify') await runIdentify(api, print, rest)
    else await runOne(command as 'show' | 'revoke' | 'close', api, print, rest)
    return 0
  } catch (error) {
    if (!(error instanceof HandoffError)) throw error
    print.note(error.message)
    return error.exitCode
  }
}
