import { createInterface } from 'node:readline/promises'

import {
  fleetAccountReadiness,
  machinesSummary,
  machineWorkerCounts,
  quotaCheckIn,
  type CleanupReport,
  type ExecutionBoard,
  type ExecutionBoardOrchestrator,
  type FleetAccountReadiness,
  type FleetStatus,
  type AgentSession,
  type Machine,
} from '@876/projects'
import {
  createDaemonClient,
  daemonPaths,
  formatHeadroom,
  type DaemonClient,
} from '@876/projects/agent-daemon'

import { resolveDaemonApi, type DaemonApi } from './api.js'
import { resolveDelegationApi } from './delegations.js'
import { readFleetStatus } from './fleet-read.js'
import {
  explainLimitReached,
  type LimitUsageSession,
} from './limit-explanation.js'
import { machineConfig, machineId } from './machine.js'

const USAGE = [
  'Usage: eight76 fleet status [--local] [--json]',
  '       eight76 fleet board [--local] [--json]',
  '       eight76 fleet retire <machine>',
  '       eight76 fleet drain <machine> [--off]',
  '       eight76 fleet stop <machine> <pid>:<startTime> [--yes]',
  '       eight76 fleet cleanup [--run <runId>] [--on <machine> | --all]',
].join('\n')

export type FleetDependencies = {
  resolveApi?: (homeDir: string) => Promise<DaemonApi | null>
  client?: DaemonClient
  /** Asks the person to confirm; false when they decline or nobody can answer. */
  confirm?: (question: string) => Promise<boolean>
  /** This machine's id and label, to decide between the local daemon and the server. */
  local?: () => Promise<{ id: string; label: string }>
  /** Every machine and account the caller may see, from the server; null when unreachable. */
  readFleet?: (homeDir: string) => Promise<FleetStatus | null>
  /** Executions on one harness, newest first, to explain a reached limit. */
  listSessions?: (
    homeDir: string,
    harness: string
  ) => Promise<LimitUsageSession[]>
}

async function listHarnessSessions(
  homeDir: string,
  harness: string
): Promise<LimitUsageSession[]> {
  const api = await resolveDelegationApi(homeDir)
  if (!api) return []
  const result = await api.projects.agentSessions.list(api.organizationId, {
    state: 'all',
    harness,
    limit: 200,
  })
  if (result.error) return []
  const flat: LimitUsageSession[] = []
  const visit = (sessions: readonly AgentSession[]) => {
    for (const session of sessions) {
      flat.push(session)
      visit(session.children ?? [])
    }
  }
  visit(result.data.sessions)
  return flat
}

/** The explanation lines for every account whose readiness is limit reached. */
async function limitExplanations(
  homeDir: string,
  fleet: FleetStatus,
  listSessions: NonNullable<FleetDependencies['listSessions']>,
  now: number
): Promise<Map<string, string[]>> {
  const explanations = new Map<string, string[]>()
  const byHarness = new Map<string, Promise<LimitUsageSession[]>>()
  for (const account of fleet.accounts) {
    if (
      fleetAccountReadiness(account, fleet.suspendedRoutes, now).state !==
      'limit-reached'
    )
      continue
    const harness = account.windows[0]?.harnessKey
    if (!harness) continue
    if (!byHarness.has(harness))
      byHarness.set(
        harness,
        listSessions(homeDir, harness).catch(() => [])
      )
    explanations.set(
      account.accountRef,
      explainLimitReached(account, fleet, await byHarness.get(harness)!, now)
    )
  }
  return explanations
}

async function readServerFleet(homeDir: string): Promise<FleetStatus | null> {
  const api = await resolveDelegationApi(homeDir)
  if (!api) return null
  const result = await readFleetStatus(api)
  return result.ok ? result.fleet : null
}

/** One line of installed coding tools for a machine, or null when none are reported. */
export function formatMachineToolsLine(machine: Machine): string | null {
  const tools = machine.facts?.installedTools
  if (!tools || tools.length === 0) return null
  const formatted = tools
    .map((tool) =>
      tool.version ? `${tool.binary} ${tool.version}` : tool.binary
    )
    .join(', ')
  return `  ${machine.label} tools: ${formatted}`
}

const READY_ACCOUNT_LABELS: Record<FleetAccountReadiness['state'], string> = {
  ready: 'ready',
  paused: 'paused',
  'signed-out': 'sign-in required',
  'limit-reached': 'limit reached',
  'not-read': 'reading stale',
  'no-reading': 'no reading yet',
}

/** Provider keys some installs report under their harness name. */
const PROVIDER_OF_HARNESS: Record<string, string> = {
  claude: 'anthropic',
  'claude-code': 'anthropic',
  codex: 'openai',
  agy: 'google',
  gemini: 'google',
}

type FleetAccountEntry = FleetStatus['accounts'][number]

/** An account entry that is known to the provider: it has a plan, a reading or a reader. */
function linked(account: FleetAccountEntry, now: number): boolean {
  return Boolean(
    account.plan?.name ||
    account.planLabel?.trim() ||
    account.windows.length > 0 ||
    (account.collector && account.collector.expiresAt > now)
  )
}

/**
 * Fleet accounts grouped as one row per provider account: entries with the
 * same name under the same provider are one account seen from different
 * installs. The linked entry (with a plan, a reading or a reader) leads; the
 * other entries are installs not linked to it yet.
 */
export function groupFleetAccounts(
  accounts: readonly FleetAccountEntry[],
  now: number
): { account: FleetAccountEntry; unlinked: FleetAccountEntry[] }[] {
  const groups = new Map<string, FleetAccountEntry[]>()
  for (const account of accounts) {
    const provider =
      PROVIDER_OF_HARNESS[account.providerKey] ?? account.providerKey
    const name = (account.displayName?.trim() || account.label).toLowerCase()
    const key = `${provider}\0${name}`
    groups.set(key, [...(groups.get(key) ?? []), account])
  }
  return [...groups.values()].map((entries) => {
    const lead = entries.find((entry) => linked(entry, now)) ?? entries[0]!
    return {
      account: lead,
      unlinked: entries.filter((entry) => entry !== lead),
    }
  })
}

function fleetAccountLines(
  fleet: FleetStatus,
  now: number,
  explanations: ReadonlyMap<string, string[]> = new Map()
) {
  const machines = new Map(
    fleet.machines.map((machine) => [machine.id, machine])
  )
  const label = (id: string) => {
    const machine = machines.get(id)
    if (!machine) return 'unknown machine'
    return `${machine.label} (${!machine.online ? 'offline' : machine.draining ? 'draining' : 'online'})`
  }
  return groupFleetAccounts(fleet.accounts, now).flatMap(
    ({ account, unlinked }) => {
      const state = fleetAccountReadiness(account, fleet.suspendedRoutes, now)
      const plan =
        account.plan?.name || account.planLabel?.trim() || 'plan unknown'
      const placement = [...new Set(account.machines)].map(label)
      const lease =
        account.collector && account.collector.expiresAt > now
          ? `collector lease: ${label(account.collector.machineId)}`
          : 'no active collector lease'
      const opens =
        state.opensAt === null
          ? ''
          : ` · next known availability ${new Date(state.opensAt * 1000).toISOString()}`
      const linkedHere = new Set(account.machines)
      const notLinked = [
        ...new Set(
          unlinked.flatMap((entry) =>
            entry.machines.filter((id) => !linkedHere.has(id))
          )
        ),
      ].map(label)
      const unlinkedNote = unlinked.length
        ? ` · install not linked to this account: ${notLinked.join(', ') || 'no machine reported'}`
        : ''
      const provider =
        PROVIDER_OF_HARNESS[account.providerKey] ?? account.providerKey
      return [
        `  ${account.displayName?.trim() || account.label} (${provider}) · ${plan} · ${READY_ACCOUNT_LABELS[state.state]}${opens} · machines: ${placement.join(', ') || 'none'} · ${lease}${unlinkedNote}`,
        ...(state.state === 'limit-reached'
          ? (explanations.get(account.accountRef) ?? [])
          : []),
      ]
    }
  )
}

/** Machine capacity, account readiness and collector placement, then separate quota readings. */
export function formatServerFleet(
  fleet: FleetStatus,
  now = Math.floor(Date.now() / 1000),
  /** Per limit-reached account, the lines that explain the reading. */
  explanations: ReadonlyMap<string, string[]> = new Map()
): string {
  const toolLines = fleet.machines
    .map(formatMachineToolsLine)
    .filter((line): line is string => line !== null)
  const accounts = fleetAccountLines(fleet, now, explanations)
  return [
    machinesSummary(fleet),
    ...toolLines,
    ...(accounts.length
      ? ['Accounts:', ...accounts]
      : ['Accounts: none registered']),
    quotaCheckIn(fleet.accounts, now, fleet.suspendedRoutes).text,
  ].join('\n')
}

async function askTerminal(question: string) {
  if (!process.stdin.isTTY) return false
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return /^y(?:es)?$/i.test((await rl.question(`${question} [y/N] `)).trim())
  } finally {
    rl.close()
  }
}

/** Every action, proposal and kept item with its reason, then the disk line. */
export function formatCleanupReport(report: CleanupReport): string {
  const section = (title: string, items: CleanupReport['actions']) =>
    items.length
      ? [
          `${title} (${items.length}):`,
          ...items.map(
            (item) => `  ${item.kind} ${item.target}: ${item.reason}`
          ),
        ]
      : [`${title}: none`]
  return [
    `Cleanup (${report.trigger}${report.runId ? `, run ${report.runId}` : ''})`,
    ...section('Actions', report.actions),
    ...section('Proposals', report.proposals),
    ...section('Kept', report.kept),
    report.disk
      ? `Disk: ${report.disk.usedPercent}% used of ${report.disk.path}${report.disk.alert ? ' (ALERT)' : ''}`
      : 'Disk: unknown',
  ].join('\n')
}

function formatAge(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)}s`
  if (seconds < 5400) return `${Math.round(seconds / 60)}m`
  return `${Math.round(seconds / 3600)}h`
}

/** Every live orchestrator, open request, and observed external process by machine. */
export function formatExecutionBoard(board: ExecutionBoard): string {
  const lines: string[] = board.machines.length === 0 ? ['No machines.'] : []
  const orchestrators = board.machines.flatMap((machine) =>
    machine.private
      ? []
      : (machine.orchestrators ?? []).map((orchestrator) => ({
          orchestrator,
          machineLabel: machine.label,
          machineId: machine.machineId,
        }))
  )
  const orchestratorIds = new Set(
    orchestrators.map(({ orchestrator }) => orchestrator.executionId)
  )
  const nestedByParent = new Map<string, typeof orchestrators>()
  for (const row of orchestrators) {
    const parentId = row.orchestrator.parentExecutionId
    if (!parentId) continue
    const siblings = nestedByParent.get(parentId) ?? []
    siblings.push(row)
    nestedByParent.set(parentId, siblings)
  }
  const appendOrchestrator = (
    orch: ExecutionBoardOrchestrator,
    indent: string,
    rootMachineId: string,
    machineLabel?: string
  ) => {
    const workers = `${orch.runningWorkers} running worker${orch.runningWorkers === 1 ? '' : 's'}`
    const harness = orch.harness ? `  [${orch.harness}]` : ''
    const issueLabel = (orch.issueIdentifier ?? 'no Issue yet').padEnd(10)
    const mem = orch.memoryMb != null ? `  ${orch.memoryMb} MB` : ''
    const owner = orch.ownerName ? `  ${orch.ownerName}` : ''
    const machine = machineLabel ? `  on ${machineLabel}` : ''
    const parent = orch.parentExecutionId
      ? `  parent ${orch.parentExecutionId}`
      : orch.launchedByExecutionId
        ? `  Launched by ${orch.launchedByExecutionId}`
        : ''
    lines.push(
      `${indent}orchestrator ${issueLabel} ${orch.executionId} ${formatAge(orch.ageSeconds)}  ${workers}${harness}${mem}${owner}${machine}${parent}`
    )
    for (const child of nestedByParent.get(orch.executionId) ?? []) {
      appendOrchestrator(
        child.orchestrator,
        `${indent}  `,
        rootMachineId,
        child.machineId === rootMachineId ? undefined : child.machineLabel
      )
    }
  }

  for (const machine of board.machines) {
    if (machine.private) {
      lines.push(
        `${machine.label} ${machine.machineId} (${machine.online ? 'online' : 'offline'}): ${machine.runningCount ?? 0} running`
      )
      continue
    }
    const machineOrchestrators = machine.orchestrators ?? []
    const topLevelCount = machineOrchestrators.filter(
      (orchestrator) => !orchestrator.parentExecutionId
    ).length
    // A process tied to an Execution is a known session, not an outside one.
    const observed = (machine.observedProcesses ?? []).filter(
      (proc) => proc.executionId === null
    )
    const { running, waiting } = machineWorkerCounts(
      machine.requests,
      machine.workerHeadroom?.workers
    )
    const orchSummary =
      topLevelCount > 0
        ? `, ${topLevelCount} orchestrator${topLevelCount === 1 ? '' : 's'}`
        : ''
    const observedMemoryMb = observed.reduce(
      (sum, proc) => sum + (proc.memoryMb ?? 0),
      0
    )
    const observedSummary =
      observed.length > 0
        ? `, ${observed.length} observed${observedMemoryMb > 0 ? ` (${observedMemoryMb} MB)` : ''}`
        : ''
    const capacity = [
      machine.freeMemoryMb != null
        ? `${machine.freeMemoryMb} MB free (machine snapshot${machine.memorySampledAt == null ? ', time unknown' : ` at ${new Date(machine.memorySampledAt * 1000).toISOString()}`})`
        : null,
      machine.slotsFree != null
        ? `${machine.slotsFree} slot${machine.slotsFree === 1 ? '' : 's'} free`
        : null,
      machine.workerHeadroom
        ? `workers ${machine.workerHeadroom.workers}${machine.workerHeadroom.maxWorkers == null ? '' : ` of ${machine.workerHeadroom.maxWorkers}`}`
        : null,
      machine.acceptingWork === false ? 'not accepting work' : null,
    ]
      .filter(Boolean)
      .join(', ')
    lines.push(
      `${machine.label} (${machine.online ? 'online' : 'offline'}): ${capacity ? `${capacity}, ` : ''}${running} running, ${waiting} waiting${orchSummary}${observedSummary}`
    )
    for (const orch of machineOrchestrators) {
      const parentId = orch.parentExecutionId
      if (parentId && orchestratorIds.has(parentId)) continue
      appendOrchestrator(orch, parentId ? '    ' : '  ', machine.machineId)
    }
    for (const request of machine.requests) {
      const reason = request.reasonCode
        ? `  ${request.reasonCode}${request.reasonDetail ? `: ${request.reasonDetail}` : ''}`
        : ''
      const issueLabel = (request.issueIdentifier ?? 'no Issue yet').padEnd(10)
      const owner = request.ownerName ? `  ${request.ownerName}` : ''
      const route = [request.harness, request.model].filter(Boolean).join(' ')
      const runtime = route ? `  [${route}]` : ''
      const runtimeLabel = request.runtime ? `  ${request.runtime}` : ''
      const blockRef = request.blockRef ? `  ${request.blockRef}` : ''
      const memory =
        request.runtime === 'rex' && request.memoryMb != null
          ? `  ${request.memoryMb} MB`
          : ''
      lines.push(
        `  ${request.state.padEnd(10)} ${issueLabel} ${request.key} ${formatAge(request.ageSeconds)}${runtime}${runtimeLabel}${blockRef}${memory}  parent ${request.orchestratorId}${reason}${owner}`
      )
    }
    for (const proc of observed) {
      const mem = proc.memoryMb != null ? `  ${proc.memoryMb} MB` : ''
      const age =
        proc.ageSeconds != null ? `  ${formatAge(proc.ageSeconds)}` : ''
      const cwd = proc.cwd ? `  ${proc.cwd}` : ''
      lines.push(
        `  observed   ${proc.harness.padEnd(10)} pid ${proc.pid}${mem}${age}${cwd}`
      )
    }
  }
  for (const claim of board.claims ?? []) {
    const holder = claim.ownerName ?? claim.ownerUserId
    lines.push(
      `claim ${(claim.issueIdentifier ?? 'no Issue yet').padEnd(10)} ${claim.executionId}  ${claim.state} ${formatAge(claim.ageSeconds)}${holder ? `  ${holder}` : ''}${claim.launchedByExecutionId ? `  Launched by ${claim.launchedByExecutionId}` : ''}`
    )
  }
  const display = (value: string) =>
    value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
  for (const queue of board.releaseQueues ?? []) {
    const owner = !queue.owner
      ? 'unclaimed'
      : queue.owner.executionId
        ? display(queue.owner.executionId) +
          (queue.owner.machineId ? ` on ${display(queue.owner.machineId)}` : '')
        : 'private owner'
    const pending = queue.pendingNumbers.length
      ? queue.pendingNumbers.map((number) => `#${number}`).join(', ')
      : 'none'
    lines.push(
      `release ${display(queue.name)} (${display(queue.repositoryId)}): ${owner}; pending ${pending}${queue.morePending ? ', …' : ''}`
    )
  }
  if (board.moreReleaseQueues) lines.push('More release queues are not shown.')
  return lines.join('\n')
}

function option(flags: string[], name: string) {
  const index = flags.indexOf(name)
  return index >= 0 ? flags[index + 1] : undefined
}

export async function commandFleet(
  homeDir: string,
  out: { log(message: string): void; error?(message: string): void },
  args: string[],
  dependencies: FleetDependencies = {}
): Promise<number> {
  const resolveApi = dependencies.resolveApi ?? resolveDaemonApi
  const client = () =>
    dependencies.client ??
    createDaemonClient(daemonPaths(homeDir, process.env).socket)
  const local =
    dependencies.local ??
    (async () => ({
      id: await machineId(homeDir),
      label: (await machineConfig(homeDir)).label,
    }))
  const isLocal = async (machine: string) => {
    const self = await local()
    return machine === self.id || machine === self.label
  }
  const [action, ...rest] = args

  // Ask the local daemon to check its processes first, so a dead worker is not
  // shown as running. A daemon that is down or slow only costs a note (sent to
  // stderr in --json mode so stdout remains pure JSON).
  const refreshFromDaemon = async (json = false) => {
    try {
      await client().call('sweep', {}, 2000)
    } catch {
      const note = 'Local daemon not running; board may be stale.'
      if (json) out.error?.(note)
      else out.log(note)
    }
  }

  if (action === 'status') {
    if (rest.some((flag) => flag !== '--local' && flag !== '--json')) {
      out.log(USAGE)
      return 1
    }
    if (!rest.includes('--local')) {
      await refreshFromDaemon(rest.includes('--json'))
      const fleet = await (dependencies.readFleet ?? readServerFleet)(homeDir)
      if (fleet) {
        out.log(
          rest.includes('--json')
            ? JSON.stringify(
                {
                  fleet,
                  quota: quotaCheckIn(
                    fleet.accounts ?? [],
                    undefined,
                    fleet.suspendedRoutes ?? []
                  ),
                },
                null,
                2
              )
            : formatServerFleet(
                fleet,
                Math.floor(Date.now() / 1000),
                await limitExplanations(
                  homeDir,
                  fleet,
                  dependencies.listSessions ?? listHarnessSessions,
                  Math.floor(Date.now() / 1000)
                )
              )
        )
        return 0
      }
      out.log('The server is unreachable; showing this machine only.')
    }
    const self = await local()
    try {
      const { headroom } = await client().call('status', {})
      out.log(
        `${self.label}: ${headroom ? formatHeadroom(headroom) : 'headroom unknown (daemon predates it)'}`
      )
      return 0
    } catch {
      out.log(`${self.label}: daemon is not running`)
      return 1
    }
  }

  if (action === 'retire') {
    const [machine, ...flags] = rest
    if (!machine || machine.startsWith('-') || flags.length) {
      out.log(USAGE)
      return 1
    }
    const api = await resolveApi(homeDir)
    if (!api?.retireMachine) {
      out.log('No Projects credentials.')
      return 1
    }
    try {
      if (!(await api.retireMachine(machine))) {
        out.log(`${machine}: retirement failed.`)
        return 1
      }
      out.log(`${machine}: retired.`)
      return 0
    } catch (error) {
      out.log(
        error instanceof Error ? error.message : 'Machine retirement failed.'
      )
      return 1
    }
  }

  if (action === 'drain') {
    const [machine, ...flags] = rest
    if (
      !machine ||
      machine.startsWith('-') ||
      flags.some((flag) => flag !== '--off')
    ) {
      out.log(USAGE)
      return 1
    }
    const api = await resolveApi(homeDir)
    if (!api?.drainMachine) {
      out.log('No Projects credentials.')
      return 1
    }
    try {
      await api.drainMachine(machine, !flags.includes('--off'))
      out.log(
        `${machine}: ${flags.includes('--off') ? 'admission enabled' : 'draining; new managed launches will be refused'}.`
      )
      return 0
    } catch (error) {
      out.log(error instanceof Error ? error.message : 'Machine drain failed.')
      return 1
    }
  }

  if (action === 'stop') {
    const [machine, target, ...flags] = rest
    const match = /^(\d+):(\d+)$/.exec(target ?? '')
    if (
      !machine ||
      machine.startsWith('-') ||
      !match ||
      flags.some((flag) => flag !== '--yes')
    ) {
      out.log(USAGE)
      return 1
    }
    const pid = Number(match[1])
    const startTime = match[2]!
    const confirmed =
      flags.includes('--yes') ||
      (await (dependencies.confirm ?? askTerminal)(
        `Stop pid ${pid} (start ${startTime}) on ${machine}? The daemon rechecks the safe-to-stop rule first.`
      ))
    if (!confirmed) {
      out.log(
        'Not stopped: not confirmed (pass --yes when no terminal can answer).'
      )
      return 1
    }
    try {
      if (await isLocal(machine)) {
        const report = await client().call('fleet.stop', {
          pid,
          startTime,
          requestedBy:
            process.env.PROJECTS_EXECUTION_ID ?? 'eight76 fleet stop',
        })
        out.log(formatCleanupReport(report))
        return report.actions.length ? 0 : 1
      }
      const api = await resolveApi(homeDir)
      if (!api?.machineCommand) {
        out.log('No Projects credentials.')
        return 1
      }
      const command = await api.machineCommand(machine, {
        kind: 'stop',
        pid,
        startTime,
      })
      out.log(
        `Stop requested on ${machine} (command ${command.id}). Its daemon rechecks the rule at its next heartbeat and reports the result in eight76 fleet.`
      )
      return 0
    } catch (error) {
      out.log(error instanceof Error ? error.message : 'Stop failed.')
      return 1
    }
  }

  if (action === 'board') {
    await refreshFromDaemon(rest.includes('--json'))
    const api = await resolveApi(homeDir)
    const board = (await api?.executionBoard?.()) ?? null
    if (!board) {
      out.log(
        'The board is unavailable: no Projects credentials or the server is unreachable.'
      )
      return 1
    }
    const self = rest.includes('--local') ? await local() : null
    const shown: ExecutionBoard = self
      ? {
          ...board,
          machines: board.machines.filter(
            (machine) =>
              machine.machineId === self.id || machine.label === self.label
          ),
        }
      : board
    out.log(
      rest.includes('--json')
        ? JSON.stringify(shown)
        : formatExecutionBoard(shown)
    )
    return 0
  }

  if (action === 'cleanup') {
    const known = new Set(['--run', '--on', '--all'])
    for (let index = 0; index < rest.length; index++) {
      const flag = rest[index]!
      if (
        !known.has(flag) ||
        ((flag === '--run' || flag === '--on') && !rest[++index])
      ) {
        out.log(USAGE)
        return 1
      }
    }
    const runId = option(rest, '--run') ?? null
    const on = option(rest, '--on')
    const all = rest.includes('--all')
    if ((all && on) || (all && !runId)) {
      out.log('--all needs --run and cannot be combined with --on.')
      return 1
    }
    try {
      if (!all && (!on || (await isLocal(on)))) {
        out.log(
          formatCleanupReport(await client().call('fleet.cleanup', { runId }))
        )
        return 0
      }
      const api = await resolveApi(homeDir)
      if (all) {
        if (!api?.runCleanup) {
          out.log('No Projects credentials.')
          return 1
        }
        const commands = await api.runCleanup(runId!)
        out.log(
          commands.length
            ? `Cleanup for run ${runId} requested on ${commands.length} machine${commands.length === 1 ? '' : 's'}; each daemon reports at its next heartbeat.`
            : `Run ${runId} has no Executions bound to a machine.`
        )
        return 0
      }
      if (!api?.machineCommand) {
        out.log('No Projects credentials.')
        return 1
      }
      const command = await api.machineCommand(on!, { kind: 'cleanup', runId })
      out.log(
        `Cleanup requested on ${on} (command ${command.id}); its daemon reports at its next heartbeat.`
      )
      return 0
    } catch (error) {
      out.log(error instanceof Error ? error.message : 'Cleanup failed.')
      return 1
    }
  }

  out.log(USAGE)
  return 1
}
