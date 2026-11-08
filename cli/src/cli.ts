import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import { inspectMcpBuildCurrency } from './api-version.js'
import { staleCliBuildWarning } from './build-currency.js'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import {
  buildDelegatedHarnessCommand,
  buildHarnessCommand,
} from './harnesses/command.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { HarnessDetection, HarnessId, HarnessMcpState } from './harness.js'
import { readCredentials } from './integration/credentials.js'
import { harnessIdentity, launchAgent, type LaunchRequest } from './launch.js'
import {
  createLaunchProjectsClient,
  resolveLaunchProjectsConfig,
} from './projects.js'
import {
  syncAllHarnesses,
  syncHarness,
  type HarnessSyncResult,
  type SyncAction,
} from './sync.js'
import {
  defaultIo,
  INTEGRATION_COMMANDS,
  runIntegrationCommand,
} from './integration/commands.js'
import { agentRuntimeProvenance } from './version.js'
import { randomUUID } from 'node:crypto'
import {
  buildDelegatedLaunchRequest,
  type DelegationSpec,
} from './delegation.js'
import { DEFAULT_STARTUP_TIMEOUT_MS, runLaunchPreflight } from './launch.js'
import {
  runSupervisor,
  startDetachedSupervisor,
  type SupervisorPayload,
} from './supervisor.js'
import {
  runDispatchSupervisor,
  startDispatchSupervisor,
  type DispatchSupervisorInput,
} from './dispatch-supervisor.js'
import { findBinary } from './harnesses/shared.js'
import { resolveAutoRoute } from './auto-routing.js'
import {
  commandCancel,
  commandChildren,
  commandDaemon,
  commandWait,
} from './daemon/commands.js'

async function resolveHostRoute(
  env: HostEnvironment,
  projects: ReturnType<typeof createLaunchProjectsClient>,
  harness: string,
  model: string | undefined,
  effort: string | undefined,
  access: 'standard' | 'trusted'
) {
  const routing = await projects.agentRouting!()
  if (routing.error || !routing.data)
    throw new Error(
      routing.error ?? 'Organization routing policy is unavailable.'
    )
  const installed = (
    await Promise.all(
      Object.entries(HARNESS_LAUNCH_PROFILES).map(async ([id, profile]) =>
        (await findBinary(env, profile.binaries)) ? id : null
      )
    )
  ).filter((id): id is string => id !== null)
  return resolveAutoRoute({
    harness,
    model,
    effort,
    access,
    installed,
    routing: routing.data,
  })
}

export interface CliOutput {
  log(message: string): void
}

function mcpLabel(state: HarnessMcpState): string {
  switch (state) {
    case 'registered':
      return 'registered'
    case 'broken':
      return 'broken launch (run eight76 mcp sync)'
    case 'missing':
      return 'missing'
    case 'unreadable':
      return 'unreadable config'
    case 'not-installed':
      return '—'
  }
}

function pad(value: string, width: number): string {
  return value.length >= width
    ? value
    : value + ' '.repeat(width - value.length)
}

function renderTable(detections: HarnessDetection[]): string[] {
  const rows = detections.map((detection) => [
    detection.displayName,
    detection.installed ? 'yes' : 'no',
    mcpLabel(detection.projectsMcp),
    detection.installed ? (detection.configPaths[0] ?? '') : '',
  ])
  const widths = [0, 0, 0, 0]
  const header = ['Harness', 'Installed', 'Projects MCP', 'Config']
  for (const row of [header, ...rows]) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length)
    })
  }
  const lines = [
    header.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  '),
    widths.map((width) => '-'.repeat(width)).join('  '),
    ...rows.map((row) =>
      row.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  ')
    ),
  ]
  return lines
}

async function commandDiscover(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  if (json) {
    out.log(JSON.stringify(detections, null, 2))
    return 0
  }
  for (const line of renderTable(detections)) out.log(line)
  return 0
}

async function commandStatus(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  const installed = detections.filter((detection) => detection.installed)
  const missing = installed.filter(
    (detection) => detection.projectsMcp === 'missing'
  )
  const unreadable = installed.filter(
    (detection) => detection.projectsMcp === 'unreadable'
  )
  const broken = installed.filter(
    (detection) => detection.projectsMcp === 'broken'
  )
  if (json) {
    out.log(
      JSON.stringify(
        {
          harnesses: detections.length,
          installed: installed.length,
          registered: installed.filter(
            (detection) => detection.projectsMcp === 'registered'
          ).length,
          missing: missing.map((detection) => detection.id),
          broken: broken.map((detection) => detection.id),
          unreadable: unreadable.map((detection) => detection.id),
        },
        null,
        2
      )
    )
    return 0
  }
  for (const detection of detections) {
    if (!detection.installed) continue
    out.log(`${detection.displayName}: ${mcpLabel(detection.projectsMcp)}`)
  }
  if (installed.length === 0) out.log('No supported harnesses installed.')
  return 0
}

async function commandDoctor(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  const installed = detections.filter((detection) => detection.installed)
  const problems = installed.filter(
    (detection) =>
      detection.projectsMcp === 'missing' ||
      detection.projectsMcp === 'broken' ||
      detection.projectsMcp === 'unreadable'
  )
  const provenance = agentRuntimeProvenance()
  const creds = await readCredentials(env.homeDir).catch(() => null)
  const apiBaseUrl =
    process.env.PROJECTS_API_URL?.trim() || creds?.projectsApiUrl || null
  const buildCurrency = await inspectMcpBuildCurrency({
    homeDir: env.homeDir,
    env: process.env,
    apiBaseUrl,
  })
  const hasProblems = problems.length > 0 || buildCurrency.stale
  if (json) {
    out.log(
      JSON.stringify(
        {
          runtime: provenance,
          canonical: CANONICAL_PROJECTS_MCP,
          mcpBuild: buildCurrency,
          detections,
          problems: [
            ...problems.map((detection) => detection.id),
            ...(buildCurrency.stale ? ['mcp-build-stale'] : []),
          ],
          warning: buildCurrency.warning,
          recommendation:
            problems.length > 0
              ? 'eight76 mcp sync'
              : buildCurrency.stale
                ? 'PROJECTS_MCP_REFRESH=1 876-projects-mcp --doctor'
                : null,
        },
        null,
        2
      )
    )
    return hasProblems ? 1 : 0
  }
  out.log('876 Projects MCP Doctor')
  out.log(
    `Procedures verified: ${provenance.name}@${provenance.version} (commit ${provenance.commit})`
  )
  if (buildCurrency.builtRevision || buildCurrency.stale) {
    out.log(
      `MCP build: revision ${buildCurrency.builtRevision ?? 'unknown'}${
        buildCurrency.originMain
          ? ` (origin/main ${buildCurrency.originMain})`
          : ''
      }${
        buildCurrency.minClientContract !== null
          ? ` (API min contract ${buildCurrency.minClientContract})`
          : ''
      } [${buildCurrency.stale ? 'STALE' : 'ok'}]`
    )
  }
  if (buildCurrency.warning) {
    out.log(`Warning: ${buildCurrency.warning}`)
  }
  out.log('')
  out.log(
    `Canonical server: ${CANONICAL_PROJECTS_MCP.name} (${CANONICAL_PROJECTS_MCP.transport}: ${CANONICAL_PROJECTS_MCP.command} ${CANONICAL_PROJECTS_MCP.args.join(' ')})`
  )
  out.log('')
  for (const detection of detections) {
    if (!detection.installed) {
      out.log(`${detection.displayName}: not installed`)
      continue
    }
    const mark = detection.projectsMcp === 'registered' ? 'ok' : 'ACTION'
    out.log(
      `${detection.displayName}: ${mcpLabel(detection.projectsMcp)} [${mark}]`
    )
  }
  out.log('')
  if (problems.length > 0) {
    out.log('Recommended action:')
    out.log('eight76 mcp sync')
    return 1
  }
  if (buildCurrency.stale) {
    out.log('Recommended action:')
    out.log('PROJECTS_MCP_REFRESH=1 876-projects-mcp --doctor')
    return 1
  }
  out.log('All installed harnesses have Projects MCP registered.')
  return 0
}

function syncLabel(action: SyncAction): string {
  switch (action) {
    case 'configured':
      return 'configured'
    case 'already-configured':
      return 'already configured'
    case 'skipped-not-installed':
      return 'skipped (not installed)'
    case 'misconfigured':
      return 'misconfigured (run `eight76 mcp sync --force`)'
    case 'failed':
      return 'failed'
    case 'dry-run':
      return 'would configure (dry-run)'
  }
}

async function commandSync(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const json = args.includes('--json')
  const options = {
    dryRun: args.includes('--dry-run'),
    force: args.includes('--force'),
  }
  const summary = await syncAllHarnesses(env, options)
  if (json) {
    out.log(JSON.stringify(summary, null, 2))
  } else {
    for (const result of summary.harnesses) {
      const detail = result.detail ? ` — ${result.detail}` : ''
      const label =
        options.force && result.action === 'dry-run'
          ? 'would configure or rewrite (dry-run)'
          : syncLabel(result.action)
      out.log(`${result.displayName}: ${label}${detail}`)
    }
  }
  const failed = summary.harnesses.some(
    (result: HarnessSyncResult) =>
      result.action === 'failed' || result.action === 'misconfigured'
  )
  return failed ? 1 : 0
}

async function commandEnsure(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const [target, ...flags] = args
  const valid = Object.keys(HARNESS_LAUNCH_PROFILES)
  if (!target || !valid.includes(target)) {
    out.log(
      `Usage: eight76 mcp ensure <${valid.join('|')}> [--dry-run] [--force] [--json]`
    )
    return 2
  }
  const json = flags.includes('--json')
  const result = await syncHarness(env, target as HarnessId, {
    dryRun: flags.includes('--dry-run'),
    force: flags.includes('--force'),
  })
  if (json) {
    out.log(JSON.stringify(result, null, 2))
  } else {
    const detail = result.detail ? ` — ${result.detail}` : ''
    out.log(`${result.displayName}: ${syncLabel(result.action)}${detail}`)
  }
  return result.action === 'failed' || result.action === 'misconfigured' ? 1 : 0
}

function usage(out: CliOutput): number {
  out.log(
    'Usage: eight76 <login|connect|setup|doctor|hook|mcp|agent|daemon|wait|children|cancel>'
  )
  out.log('       eight76 connect [--url <origin>] [--device]')
  out.log('       eight76 login --org <id> [--project <key>]')
  out.log('       eight76 mcp <discover|status|doctor|sync|ensure>')
  out.log('       eight76 agent run <harness> [options] -- <command>')
  out.log(
    '       eight76 agent delegate --run <id> --parent-execution <id> --issue <id> --task <id> --brief <id> --harness <id>'
  )
  out.log(
    '       eight76 agent dispatch --run <id> --parent-execution <id> [--profile alias=model]'
  )
  out.log('       eight76 daemon <run|start|stop|status|install|uninstall>')
  out.log('       eight76 wait <executionId> | --any [--timeout <ms>] [--json]')
  out.log('       eight76 children [--parent <id>] [--json]')
  out.log('       eight76 cancel <executionId> [--reason <text>]')
  return 2
}

export async function commandAgentDispatch(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  supervisorExecutable?: string
): Promise<number> {
  const runId = flagValue(args, '--run') ?? process.env.PROJECTS_RUN_ID
  const parentExecutionId =
    flagValue(args, '--parent-execution') ?? process.env.PROJECTS_EXECUTION_ID
  const pollMs = Number(flagValue(args, '--poll-ms') ?? 5000)
  const leaseSeconds = Number(flagValue(args, '--lease-seconds') ?? 120)
  const concurrencyRaw = flagValue(args, '--concurrency')
  const concurrency =
    concurrencyRaw === undefined ? undefined : Number(concurrencyRaw)
  if (
    !runId ||
    !parentExecutionId ||
    !Number.isInteger(pollMs) ||
    pollMs < 1000 ||
    !Number.isInteger(leaseSeconds) ||
    leaseSeconds < 30 ||
    leaseSeconds > 3600 ||
    (concurrency !== undefined &&
      (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32))
  ) {
    out.log(
      'agent dispatch requires a Run, parent execution and valid polling, lease and concurrency settings.'
    )
    return 2
  }
  const profiles: Record<string, string> = {}
  for (const entry of flagValues(args, '--profile')) {
    const separator = entry.indexOf('=')
    if (separator < 1 || separator === entry.length - 1) {
      out.log('Profiles must use alias=model syntax.')
      return 2
    }
    profiles[entry.slice(0, separator)] = entry.slice(separator + 1)
  }
  const resolved = resolveLaunchProjectsConfig(
    process.env,
    await readCredentials(env.homeDir)
  )
  if (!resolved.data) {
    out.log(resolved.error)
    return 1
  }
  const projects = createLaunchProjectsClient(resolved.data)
  if (concurrency !== undefined || Object.keys(profiles).length > 0) {
    const configured = await projects.dispatchConfigure!(runId, {
      parentExecutionId,
      ...(concurrency !== undefined ? { concurrency } : {}),
      ...(Object.keys(profiles).length > 0 ? { profiles } : {}),
    })
    if (configured.error !== null) {
      out.log(configured.error)
      return 1
    }
  }
  const result = await startDispatchSupervisor(
    { runId, parentExecutionId, profiles, pollMs, leaseSeconds },
    supervisorExecutable
  )
  out.log(
    args.includes('--json')
      ? JSON.stringify(result)
      : result.ok
        ? 'Dispatch supervisor is running.'
        : `Dispatch supervisor failed: ${result.error}`
  )
  return result.ok ? 0 : 1
}

export async function commandAgentDelegate(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  supervisorExecutable?: string,
  queue?: SupervisorPayload['queue']
): Promise<number> {
  const fail = (message: string, exitCode = 1, failureCode?: string) => {
    out.log(
      args.includes('--json')
        ? JSON.stringify({
            ok: false,
            error: message,
            ...(failureCode ? { code: failureCode } : {}),
          })
        : failureCode
          ? `${failureCode}: ${message}`
          : message
    )
    return exitCode
  }
  const runId = flagValue(args, '--run') ?? process.env.PROJECTS_RUN_ID
  const parentExecutionId =
    flagValue(args, '--parent-execution') ?? process.env.PROJECTS_EXECUTION_ID
  const issueId = flagValue(args, '--issue')
  const taskId = flagValue(args, '--task')
  const briefId = flagValue(args, '--brief')
  const sessionTitle = flagValue(args, '--title')?.trim() || undefined
  let harness = flagValue(args, '--harness')
  let model = flagValue(args, '--model')
  const requestedHarness = harness
  const requestedModel = model
  const access = flagValue(args, '--access') ?? 'standard'
  if (
    !runId ||
    !parentExecutionId ||
    !issueId ||
    !taskId ||
    !briefId ||
    !harness ||
    (harness !== 'auto' &&
      !Object.keys(HARNESS_LAUNCH_PROFILES).includes(harness)) ||
    !['standard', 'trusted'].includes(access)
  ) {
    return fail(
      'agent delegate requires a Run, parent execution, issue, task, brief, supported harness and access mode.',
      2
    )
  }
  const timeoutMs = flagValue(args, '--timeout')
    ? Number(flagValue(args, '--timeout'))
    : undefined
  const startupTimeoutMs = flagValue(args, '--startup-timeout')
    ? Number(flagValue(args, '--startup-timeout'))
    : DEFAULT_STARTUP_TIMEOUT_MS
  if (
    (timeoutMs !== undefined &&
      (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) ||
    !Number.isFinite(startupTimeoutMs) ||
    startupTimeoutMs <= 0
  ) {
    return fail('Timeouts must be positive milliseconds.', 2)
  }
  let projects: ReturnType<typeof createLaunchProjectsClient> | undefined
  if (harness === 'auto' || model === 'auto') {
    const resolved = resolveLaunchProjectsConfig(
      process.env,
      await readCredentials(env.homeDir)
    )
    if (!resolved.data) return fail(resolved.error)
    projects = createLaunchProjectsClient(resolved.data)
    try {
      const selected = await resolveHostRoute(
        env,
        projects,
        harness,
        model,
        flagValue(args, '--effort'),
        access as 'standard' | 'trusted'
      )
      harness = selected.harness
      model = selected.model
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : String(error),
        1,
        typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          typeof error.code === 'string'
          ? error.code
          : undefined
      )
    }
  }
  const spec: DelegationSpec = {
    taskId,
    briefId,
    harness: harness as HarnessId,
    model,
    effort: flagValue(args, '--effort'),
    role: flagValue(args, '--role') ?? 'implementer',
    access: access as 'standard' | 'trusted',
    cwd: flagValue(args, '--cwd'),
    timeoutMs,
    capabilities: flagValues(args, '--capability'),
  }
  if (!spec.capabilities?.length) delete spec.capabilities
  let request: LaunchRequest
  try {
    request = buildDelegatedLaunchRequest(spec, {
      runId,
      parentExecutionId,
      issueId,
    })
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : String(error),
      1,
      typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
        ? error.code
        : undefined
    )
  }
  const preflight = await runLaunchPreflight(env, spec.harness, {
    ensure: true,
  })
  if (!preflight.ok)
    return fail(
      preflight.steps.find((step) => !step.ok)?.detail ?? 'Preflight failed.',
      1,
      preflight.steps.some((step) => step.name === 'installed' && !step.ok)
        ? 'HARNESS_NOT_INSTALLED'
        : 'MCP_UNAVAILABLE'
    )
  if (!projects) {
    const resolved = resolveLaunchProjectsConfig(
      process.env,
      await readCredentials(env.homeDir)
    )
    if (!resolved.data) return fail(resolved.error)
    projects = createLaunchProjectsClient(resolved.data)
  }
  const prepared = await projects.prepareDelegation!(runId, {
    parentExecutionId,
    taskId,
    briefId,
    issueId,
    sourceRef: `delegate:${randomUUID()}`,
    ...(sessionTitle ? { sessionTitle } : {}),
    role: spec.role ?? 'implementer',
    harness,
    model: spec.model,
    requestedHarness,
    requestedModel,
    effort: spec.effort,
    access: spec.access,
    hostSupportsMcp: true,
    capabilities: spec.capabilities,
  })
  if (prepared.error || !prepared.data) {
    const error = prepared.error ?? 'Delegation preparation failed.'
    return fail(
      error,
      1,
      error.includes('projects/brief-not-found')
        ? 'BRIEF_RUN_MISMATCH'
        : error.includes('projects/task-already-delegated')
          ? 'TASK_ALREADY_DELEGATED'
          : undefined
    )
  }
  request.tracked!.prepared = {
    executionId: prepared.data.executionId,
    claim: prepared.data.claim,
  }
  const ready = await startDetachedSupervisor(
    { request, startupTimeoutMs, queue },
    supervisorExecutable
  )
  if (!ready.ok) {
    await projects.updateExecution(ready.executionId, { status: 'running' })
    await projects.updateExecution(ready.executionId, {
      status: 'failed',
      terminationReason: ready.error,
      finishedAt: Math.floor(Date.now() / 1000),
    })
  }
  const result = {
    ...ready,
    issue: issueId,
    harness,
    model: spec.model ?? null,
    effort: spec.effort ?? null,
    role: spec.role,
  }
  out.log(
    args.includes('--json')
      ? JSON.stringify(result)
      : ready.ok
        ? `Connected: ${ready.executionId} (${issueId})`
        : `Delegation failed: ${ready.error}`
  )
  return ready.ok ? 0 : 1
}

function agentUsage(out: CliOutput): number {
  out.log(
    'Usage: eight76 agent run <harness> --run <id> --parent-execution <id> --issue <id> [options] -- <command> [args...]'
  )
  out.log(`  <harness>: ${Object.keys(HARNESS_LAUNCH_PROFILES).join('|')}`)
  out.log('  --prompt <text> builds the catalog headless command')
  out.log(
    '  --issue <id> --brief <id> --task <id> --role <role> (default implementer)'
  )
  out.log(
    '  --title <text> session title (default: Brief, Task, then Issue title)'
  )
  out.log('  --capability <cap> (repeatable) --ttl <sec> (default 7200)')
  out.log('  --project <id> (project scope for the child)')
  out.log(
    '  --ensure (default for tracked) --no-ensure (diagnostics only) --degraded (launch untracked)'
  )
  out.log('  --dry-run (preflight only) --json --timeout <ms> --cwd <dir>')
  out.log('  --env K=V (repeatable; reserved PROJECTS_* keys rejected)')
  return 2
}

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function flagValues(args: string[], flag: string): string[] {
  const values: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1] !== undefined)
      values.push(args[i + 1] as string)
  }
  return values
}

async function commandAgentRun(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const separator = args.indexOf('--')
  const flags = separator >= 0 ? args.slice(0, separator) : args
  let command = separator >= 0 ? args.slice(separator + 1) : []
  let [harnessRaw] = flags
  const requestedHarness = harnessRaw
  const valid = Object.keys(HARNESS_LAUNCH_PROFILES)
  if (!harnessRaw || (harnessRaw !== 'auto' && !valid.includes(harnessRaw)))
    return agentUsage(out)
  const prompt = flagValue(flags, '--prompt')
  const json = flags.includes('--json')
  const degraded = flags.includes('--degraded')
  const dryRun = flags.includes('--dry-run')
  const runId = flagValue(flags, '--run')
  const parentExecutionId = flagValue(flags, '--parent-execution')
  const issueId = flagValue(flags, '--issue')
  if (!degraded && (!runId || !parentExecutionId || !issueId)) {
    out.log(
      'agent run requires --run, --parent-execution and --issue (or --degraded)'
    )
    return 2
  }
  let resolvedModel = flagValue(flags, '--model')
  const requestedModel = resolvedModel
  if (harnessRaw === 'auto' || resolvedModel === 'auto') {
    if (degraded || !prompt || command.length > 0) {
      const error =
        'Automatic routing requires a tracked launch with --prompt and no explicit command.'
      out.log(json ? JSON.stringify({ ok: false, error }) : error)
      return 2
    }
    const resolved = resolveLaunchProjectsConfig(
      process.env,
      await readCredentials(env.homeDir)
    )
    if (!resolved.data) {
      const error = `tracked launch unavailable: ${resolved.error}`
      out.log(json ? JSON.stringify({ ok: false, error }) : error)
      return 1
    }
    try {
      const selected = await resolveHostRoute(
        env,
        createLaunchProjectsClient(resolved.data),
        harnessRaw,
        resolvedModel,
        flagValue(flags, '--effort'),
        'standard'
      )
      harnessRaw = selected.harness
      resolvedModel = selected.model
      command = buildDelegatedHarnessCommand(
        {
          harness: selected.harness,
          taskId: 'task',
          briefId: 'brief',
          model: selected.model,
          effort: flagValue(flags, '--effort'),
          access: 'standard',
        },
        prompt
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const failureCode =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string'
          ? error.code
          : undefined
      out.log(
        json
          ? JSON.stringify({
              ok: false,
              error: message,
              ...(failureCode ? { code: failureCode } : {}),
            })
          : failureCode
            ? `${failureCode}: ${message}`
            : message
      )
      return 1
    }
  }
  if (command.length === 0 && prompt)
    command = buildHarnessCommand(harnessRaw as HarnessId, prompt)
  if (command.length === 0 && !dryRun) {
    out.log('agent run requires a command after --')
    return 2
  }
  const timeoutRaw = flagValue(flags, '--timeout')
  const timeoutMs = timeoutRaw ? Number(timeoutRaw) : undefined
  if (timeoutRaw && (!timeoutMs || timeoutMs <= 0)) {
    out.log('--timeout must be a positive number of milliseconds')
    return 2
  }
  const ttlRaw = flagValue(flags, '--ttl')
  const ttlSeconds = ttlRaw ? Number(ttlRaw) : undefined
  if (ttlRaw && (!ttlSeconds || ttlSeconds < 60 || ttlSeconds > 86400)) {
    out.log('--ttl must be between 60 and 86400 seconds')
    return 2
  }
  const extraEnv: Record<string, string> = {}
  for (const entry of flagValues(flags, '--env')) {
    const equals = entry.indexOf('=')
    if (equals <= 0) {
      out.log(`--env must look like KEY=value (got ${entry})`)
      return 2
    }
    extraEnv[entry.slice(0, equals)] = entry.slice(equals + 1)
  }

  let projects: ReturnType<typeof createLaunchProjectsClient> | undefined
  if (!degraded) {
    const resolved = resolveLaunchProjectsConfig(
      process.env,
      await readCredentials(env.homeDir)
    )
    if (resolved.data === null) {
      out.log(`tracked launch unavailable: ${resolved.error}`)
      return 1
    }
    projects = createLaunchProjectsClient(resolved.data)
  }

  const request: LaunchRequest = {
    harnessId: harnessRaw as HarnessId,
    command,
    cwd: flagValue(flags, '--cwd'),
    timeoutMs,
    extraEnv,
    ensure: flags.includes('--no-ensure')
      ? false
      : flags.includes('--ensure')
        ? true
        : undefined,
    dryRun,
    tracked:
      degraded || !runId || !parentExecutionId
        ? null
        : {
            runId,
            parentExecutionId,
            issueId,
            briefId: flagValue(flags, '--brief'),
            title: flagValue(flags, '--title')?.trim() || undefined,
            taskId: flagValue(flags, '--task'),
            role: flagValue(flags, '--role'),
            capabilities: flagValues(flags, '--capability'),
            ttlSeconds,
            projectId: flagValue(flags, '--project'),
          },
  }
  if (request.tracked && request.tracked.capabilities?.length === 0)
    delete request.tracked.capabilities

  if (request.tracked && issueId && !dryRun && projects) {
    const preflight = await runLaunchPreflight(env, request.harnessId, {
      ensure: request.ensure !== false,
    })
    if (!preflight.ok) {
      const error =
        preflight.steps.find((step) => !step.ok)?.detail ?? 'MCP_UNAVAILABLE'
      out.log(json ? JSON.stringify({ ok: false, error }) : error)
      return 1
    }
    const startupTimeoutMs = Number(
      flagValue(flags, '--startup-timeout') ?? DEFAULT_STARTUP_TIMEOUT_MS
    )
    if (!Number.isFinite(startupTimeoutMs) || startupTimeoutMs <= 0) {
      out.log('--startup-timeout must be a positive number of milliseconds')
      return 2
    }
    const role = request.tracked.role ?? 'implementer'
    const identity = harnessIdentity(request.command)
    const model = resolvedModel ?? identity.rawModelIdentifier ?? undefined
    const effort =
      flagValue(flags, '--effort') ?? identity.rawReasoningEffort ?? undefined
    if (request.tracked.taskId && request.tracked.briefId) {
      const prepared = await projects.prepareDelegation!(runId!, {
        parentExecutionId: parentExecutionId!,
        taskId: request.tracked.taskId,
        briefId: request.tracked.briefId,
        issueId,
        sourceRef: `delegate:${randomUUID()}`,
        ...(request.tracked.title
          ? { sessionTitle: request.tracked.title }
          : {}),
        role,
        harness: harnessRaw,
        model,
        requestedHarness,
        requestedModel,
        effort,
        access: 'standard',
        hostSupportsMcp: true,
        capabilities: request.tracked.capabilities,
      })
      if (prepared.error || !prepared.data) {
        const error = prepared.error ?? 'Delegation preparation failed.'
        out.log(json ? JSON.stringify({ ok: false, error }) : error)
        return 1
      }
      request.tracked.prepared = {
        executionId: prepared.data.executionId,
        claim: prepared.data.claim,
      }
    }
    const ready = await startDetachedSupervisor({ request, startupTimeoutMs })
    if (!ready.ok && ready.executionId) {
      await projects.updateExecution(ready.executionId, { status: 'running' })
      await projects.updateExecution(ready.executionId, {
        status: 'failed',
        terminationReason: ready.error,
        finishedAt: Math.floor(Date.now() / 1000),
      })
    }
    const result = {
      ...ready,
      issue: issueId,
      harness: harnessRaw,
      model: model ?? null,
      effort: effort ?? null,
      role,
    }
    out.log(
      json
        ? JSON.stringify(result)
        : ready.ok
          ? `Connected: ${ready.executionId} (${issueId})`
          : `Delegation failed: ${ready.error}`
    )
    return ready.ok ? 0 : 1
  }

  const outcome = await launchAgent(env, request, { projects })
  if (json) {
    out.log(
      JSON.stringify(
        {
          ok: outcome.ok,
          executionId: outcome.executionId,
          degraded: outcome.degraded,
          dryRun: outcome.dryRun,
          exitCode: outcome.exitCode,
          signal: outcome.signal,
          timedOut: outcome.timedOut,
          durationMs: outcome.durationMs,
          harnessVersion: outcome.preflight.harnessVersion,
          preflight: outcome.preflight.steps,
          warnings: outcome.warnings,
          error: outcome.error,
        },
        null,
        2
      )
    )
  } else {
    for (const step of outcome.preflight.steps)
      out.log(
        `${step.ok ? '✓' : '✕'} ${step.name}${step.detail ? ` — ${step.detail}` : ''}`
      )
    if (outcome.executionId) out.log(`execution: ${outcome.executionId}`)
    for (const warning of outcome.warnings) out.log(`warning: ${warning}`)
    if (outcome.error) out.log(`error: ${outcome.error}`)
    else if (!outcome.dryRun)
      out.log(`exit code: ${outcome.exitCode ?? 'unknown'}`)
  }
  if (outcome.dryRun) return outcome.ok ? 0 : 1
  if (outcome.timedOut) return 1
  if (outcome.exitCode !== null) return outcome.exitCode
  return outcome.ok ? 0 : 1
}

export async function runCli(
  argv: string[],
  env: HostEnvironment,
  out: CliOutput
): Promise<number> {
  const [group, command, ...rest] = argv
  if (group && INTEGRATION_COMMANDS.includes(group))
    return runIntegrationCommand(
      group,
      [command, ...rest].filter((a): a is string => a !== undefined),
      env,
      defaultIo((m) => out.log(m))
    )
  if (group === 'daemon')
    return commandDaemon(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  if (group === 'wait' || group === 'children' || group === 'cancel') {
    const args = [command, ...rest].filter((a): a is string => a !== undefined)
    return group === 'wait'
      ? commandWait(env, out, args)
      : group === 'children'
        ? commandChildren(env, out, args)
        : commandCancel(env, out, args)
  }
  if (group === 'agent' && command === 'run')
    return commandAgentRun(env, out, rest)
  if (group === 'agent' && command === 'delegate')
    return commandAgentDelegate(env, out, rest)
  if (group === 'agent' && command === 'dispatch')
    return commandAgentDispatch(env, out, rest)
  if (group === 'agent' && command === '__supervise') {
    if (!process.send) return 2
    const payload = await new Promise<SupervisorPayload>((resolve) =>
      process.once('message', (message) =>
        resolve(message as SupervisorPayload)
      )
    )
    await runSupervisor(payload, (result) => {
      if (process.connected) process.send?.(result)
    })
    return 0
  }
  if (group === 'agent' && command === '__dispatch') {
    if (!process.send) return 2
    const input = await new Promise<DispatchSupervisorInput>((resolve) =>
      process.once('message', (message) =>
        resolve(message as DispatchSupervisorInput)
      )
    )
    const resolved = resolveLaunchProjectsConfig(
      process.env,
      await readCredentials(env.homeDir)
    )
    if (!resolved.data) {
      process.send?.({ ok: false, error: resolved.error })
      return 1
    }
    await runDispatchSupervisor(
      input,
      env,
      createLaunchProjectsClient(resolved.data),
      commandAgentDelegate,
      (result) => {
        if (process.connected) process.send?.(result)
      }
    )
    return 0
  }
  if (group !== 'mcp') return usage(out)
  const json = rest.includes('--json')
  switch (command) {
    case 'discover':
      return commandDiscover(env, out, json)
    case 'status':
      return commandStatus(env, out, json)
    case 'doctor':
      return commandDoctor(env, out, json)
    case 'sync':
      return commandSync(env, out, rest)
    case 'ensure':
      return commandEnsure(env, out, rest)
    default:
      return usage(out)
  }
}

const isMain = process.argv[1]?.endsWith('/cli.js') ?? false
if (isMain) {
  // Hooks and the internal supervisors stay silent; every other command warns
  // once when this build predates the sources.
  const [first, second] = process.argv.slice(2)
  const internal =
    first === 'hook' || (first === 'agent' && second?.startsWith('__'))
  if (!internal) {
    const warning = staleCliBuildWarning()
    if (warning) console.error(warning)
  }
  const out: CliOutput = { log: (message: string) => console.log(message) }
  void runCli(process.argv.slice(2), hostEnvironmentFromProcess(), out).then(
    (code) => {
      process.exitCode = code
      // A harness may leave stdin open; hooks must never linger.
      if (process.argv[2] === 'hook') process.exit(0)
    },
    (error) => {
      console.error('eight76 failed:', error)
      process.exitCode = 1
    }
  )
}
