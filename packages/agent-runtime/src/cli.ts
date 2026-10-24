import {
  buildSupportMatrix,
  capabilityFromCertify,
  guardHarnessList,
  inspectGitHooks,
  L1_ONLY_HARNESSES,
  inspectGuardInstall,
  installGitHooks,
  installGuardHooks,
  loadCapabilityRecords,
  registryDataDir,
  renderMatrixJson,
  renderMatrixMarkdown,
  renderMatrixText,
  runCertifySuite,
  saveCapabilityRecord,
  type GuardHarness,
  type GuardInstallScope,
} from '@876/live-runtime'
import {
  checkRangeProvenance,
  ProvenanceInfraError,
  readProvenanceConfig,
} from './provenance.js'
import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import {
  initProjectsContract,
  inspectProjectsContract,
  projectsRepositoryRoot,
} from './projects-contract.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { HarnessDetection, HarnessId, HarnessMcpState } from './harness.js'
import { launchAgent, type LaunchRequest } from './launch.js'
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

export interface CliOutput {
  log(message: string): void
}

function mcpLabel(state: HarnessMcpState): string {
  switch (state) {
    case 'registered':
      return 'registered'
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
      detection.projectsMcp === 'unreadable'
  )
  const provenance = agentRuntimeProvenance()
  if (json) {
    out.log(
      JSON.stringify(
        {
          runtime: provenance,
          canonical: CANONICAL_PROJECTS_MCP,
          detections,
          problems: problems.map((detection) => detection.id),
          recommendation: problems.length > 0 ? '876 mcp sync' : null,
        },
        null,
        2
      )
    )
    return problems.length > 0 ? 1 : 0
  }
  out.log('876 Projects MCP Doctor')
  out.log(
    `Procedures verified: ${provenance.name}@${provenance.version} (commit ${provenance.commit})`
  )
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
    out.log('876 mcp sync')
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
      return 'misconfigured (rerun with --force)'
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
      out.log(`${result.displayName}: ${syncLabel(result.action)}${detail}`)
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
  const valid = ['claude', 'codex', 'opencode', 'cline', 'gemini', 'agy']
  if (!target || !valid.includes(target)) {
    out.log(
      `Usage: 876 mcp ensure <${valid.join('|')}> [--dry-run] [--force] [--json]`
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
    'Usage: eight76 mcp <discover|status|doctor|sync|ensure> [--json] [--dry-run] [--force]'
  )
  out.log(
    '       eight76 projects <init|doctor> [--repo <path>] [--harness <key>|--all-installed] [--guard-harness <key>...] [--guard-scope <user|project|managed>] [--managed-path <path>] [--dry-run] [--check]'
  )
  out.log(
    '       eight76 agent run <harness> --run <id> --parent-execution <id> [--issue <id>] [--brief <id>] [--role <role>] [--capability <cap>...] [--ttl <sec>] [--project <id>] [--ensure|--no-ensure] [--degraded] [--dry-run] [--json] [--timeout <ms>] [--cwd <dir>] [--env K=V...] -- <command> [args...]'
  )
  out.log(
    '       eight76 certify <harness|--all> [--harness-version <v>] [--repo <path>] [--save] [--check]'
  )
  out.log(
    '       eight76 provenance check [--repo <path>] [--base <sha>] [--head <sha>]'
  )
  out.log('       eight76 login [--key <876_sk_...>|--key -] [--org <id>] [--api-url <url>]')
  out.log('       eight76 setup [--harness <name>...] [--yes] [--local] [--repo <path>]')
  out.log('       eight76 doctor')
  out.log('       eight76 hook <harness> <event>   (reads the harness payload on stdin)')
  out.log('       eight76 registry [list]')
  out.log('       eight76 matrix [--json|--markdown]')
  return 2
}

function agentUsage(out: CliOutput): number {
  out.log(
    'Usage: 876 agent run <harness> --run <id> --parent-execution <id> [options] -- <command> [args...]'
  )
  out.log('  <harness>: claude|codex|opencode|cline|gemini|agy')
  out.log('  --issue <id> --brief <id> --role <role> (default implementer)')
  out.log('  --capability <cap> (repeatable) --ttl <sec> (default 7200)')
  out.log('  --project <id> (project scope for the child observer)')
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

const GUARD_HARNESS_ALIASES: Record<string, GuardHarness> = {
  'claude-code': 'claude-code',
  claude: 'claude-code',
  codex: 'codex',
  'muse-code': 'muse-code',
  muse: 'muse-code',
  'gemini-cli': 'gemini-cli',
  gemini: 'gemini-cli',
  cursor: 'cursor',
  'copilot-cli': 'copilot-cli',
  copilot: 'copilot-cli',
}

/**
 * Harnesses without a certified guard adapter (Phase 3 long tail plus
 * hookless harnesses). They stay catalog-only L0 with an explicit reason instead of
 * failing as "unknown harness". Single source: live-runtime longtail.
 */
const UNGUARDED_HARNESSES: Record<string, string> = Object.fromEntries(
  Object.entries(L1_ONLY_HARNESSES).map(([name, entry]) => [
    name,
    `${name}: ${entry.reason}; catalog-only L0 until proven`,
  ])
)

function guardScopeFlag(rest: string[]): GuardInstallScope | null {
  const scope = flagValue(rest, '--guard-scope')
  if (scope === undefined) return 'user'
  if (scope === 'user' || scope === 'project' || scope === 'managed')
    return scope
  return null
}

async function selectGuardHarnesses(
  env: HostEnvironment,
  rest: string[]
): Promise<{ harnesses: GuardHarness[] } | { error: string }> {
  const explicit = flagValues(rest, '--guard-harness')
  if (explicit.length > 0) {
    const harnesses: GuardHarness[] = []
    for (const name of explicit) {
      const mapped = GUARD_HARNESS_ALIASES[name]
      if (!mapped) {
        const unguarded = UNGUARDED_HARNESSES[name]
        if (unguarded) return { error: unguarded }
        return {
          error: `unknown guard harness "${name}" (expected claude-code, codex, muse-code, gemini-cli, cursor, or copilot-cli)`,
        }
      }
      if (!harnesses.includes(mapped)) harnesses.push(mapped)
    }
    return { harnesses }
  }
  const single = flagValue(rest, '--harness')
  if (single) {
    // MCP-only harnesses (opencode/cline/gemini) have no guard: selecting
    // one skips guard install instead of failing the whole init.
    const mapped = GUARD_HARNESS_ALIASES[single]
    return { harnesses: mapped ? [mapped] : [] }
  }
  const detections = await discoverHarnesses(env)
  const harnesses: GuardHarness[] = []
  for (const detection of detections) {
    if (!detection.installed) continue
    const mapped = GUARD_HARNESS_ALIASES[detection.id]
    if (mapped && !harnesses.includes(mapped)) harnesses.push(mapped)
  }
  return { harnesses }
}

async function commandGuardInstall(
  env: HostEnvironment,
  out: CliOutput,
  rest: string[],
  root: string
): Promise<number> {
  const scope = guardScopeFlag(rest)
  if (!scope) {
    out.log(
      JSON.stringify({
        ok: false,
        error: 'unknown --guard-scope (expected user, project, or managed)',
      })
    )
    return 2
  }
  const selected = await selectGuardHarnesses(env, rest)
  if ('error' in selected) {
    out.log(JSON.stringify({ ok: false, error: selected.error }))
    return 2
  }
  const managedPath = flagValue(rest, '--managed-path')
  const installs = []
  for (const harness of selected.harnesses) {
    if (rest.includes('--dry-run')) {
      const inspected = await inspectGuardInstall(
        harness,
        scope,
        {
          homeDir: env.homeDir,
          platform: env.platform,
        },
        { projectRoot: root, managedPath }
      )
      installs.push({ harness, scope, dryRun: true, ...inspected })
      continue
    }
    const installed = await installGuardHooks(
      harness,
      scope,
      { homeDir: env.homeDir, platform: env.platform },
      { projectRoot: root, managedPath }
    )
    installs.push({ harness, scope, ...installed })
  }
  const failed = installs.filter((install) => 'ok' in install && !install.ok)
  out.log(JSON.stringify({ ok: failed.length === 0, installs }, null, 2))
  return failed.length === 0 ? 0 : 1
}

async function guardDoctor(
  env: HostEnvironment,
  root: string
): Promise<Record<string, Record<string, unknown>>> {
  const report: Record<string, Record<string, unknown>> = {}
  for (const harness of [
    'claude-code',
    'codex',
    'muse-code',
    'gemini-cli',
    'cursor',
    'copilot-cli',
  ] as const) {
    const guardEnv = {
      homeDir: env.homeDir,
      platform: env.platform,
    }
    report[harness] = {
      user: await inspectGuardInstall(harness, 'user', guardEnv),
      project: await inspectGuardInstall(harness, 'project', guardEnv, {
        projectRoot: root,
      }),
    }
  }
  return report
}

async function commandAgentRun(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const separator = args.indexOf('--')
  const flags = separator >= 0 ? args.slice(0, separator) : args
  const command = separator >= 0 ? args.slice(separator + 1) : []
  const [harnessRaw] = flags
  const valid = ['claude', 'codex', 'opencode', 'cline', 'gemini', 'agy']
  if (!harnessRaw || !valid.includes(harnessRaw)) return agentUsage(out)
  const json = flags.includes('--json')
  const degraded = flags.includes('--degraded')
  const dryRun = flags.includes('--dry-run')
  const runId = flagValue(flags, '--run')
  const parentExecutionId = flagValue(flags, '--parent-execution')
  if (!degraded && (!runId || !parentExecutionId)) {
    out.log('agent run requires --run and --parent-execution (or --degraded)')
    return 2
  }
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
    const resolved = resolveLaunchProjectsConfig()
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
            issueId: flagValue(flags, '--issue'),
            briefId: flagValue(flags, '--brief'),
            role: flagValue(flags, '--role'),
            capabilities: flagValues(flags, '--capability'),
            ttlSeconds,
            projectId: flagValue(flags, '--project'),
          },
  }
  if (request.tracked && request.tracked.capabilities?.length === 0)
    delete request.tracked.capabilities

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
  if (group === 'projects') {
    if (command !== 'init' && command !== 'doctor') return usage(out)
    const root = await projectsRepositoryRoot(
      flagValue(rest, '--repo') ?? process.cwd()
    )
    if (command === 'init') {
      const result = await initProjectsContract(
        root,
        rest.includes('--dry-run')
      )
      out.log(JSON.stringify(result, null, 2))
      const selected = flagValue(rest, '--harness')
      const syncFlags = rest.includes('--dry-run')
        ? ['--dry-run', '--json']
        : ['--json']
      const registrationCode = selected
        ? await commandEnsure(env, out, [selected, ...syncFlags])
        : await commandSync(env, out, syncFlags)
      if (registrationCode !== 0) return registrationCode
      const guardCode = await commandGuardInstall(env, out, rest, root)
      if (guardCode !== 0) return guardCode
      // Git hooks are warn-only locally (the CI check gates); a foreign
      // hook refuses with guidance but never fails init.
      if (!rest.includes('--dry-run')) {
        const gitHooks = await installGitHooks(root)
        out.log(JSON.stringify({ gitHooks }, null, 2))
      }
    }
    const health = await inspectProjectsContract(root)
    out.log(
      JSON.stringify(
        {
          ...health,
          harnesses: await discoverHarnesses(env),
          guard: await guardDoctor(env, root),
          gitHooks: await inspectGitHooks(root),
          activation: 'unverified',
          note: 'Registration is not activation or observed Live. Verify the actual native session after setup.',
        },
        null,
        2
      )
    )
    return rest.includes('--check') && health.state !== 'current' ? 1 : 0
  }
  if (group === 'provenance' && command === 'check') {
    const root = await projectsRepositoryRoot(
      flagValue(rest, '--repo') ?? process.cwd()
    )
    const enrollment = await readProvenanceConfig(root)
    if (!enrollment || !enrollment.enabled) {
      out.log(
        `876 provenance check ${root}:\n  disabled: no enabled .876/provenance.json`
      )
      out.log(
        JSON.stringify({ enabled: false, projectId: null, pass: true }, null, 2)
      )
      return 0
    }
    const config = resolveLaunchProjectsConfig(process.env)
    if (config.error || !config.data) {
      out.log(JSON.stringify({ ok: false, error: config.error }))
      return 2
    }
    const { organizationId, baseUrl, secretKey } = config.data
    try {
      const result = await checkRangeProvenance({
        repoRoot: root,
        base: flagValue(rest, '--base') ?? 'HEAD~1',
        head: flagValue(rest, '--head') ?? 'HEAD',
        organizationId,
        apiUrl: baseUrl,
        secretKey,
      })
      const failed = result.verdicts.filter((verdict) => !verdict.pass)
      out.log(
        [
          `876 provenance check ${root}:`,
          result.enabled
            ? `  commits: ${result.commits} stamped: ${result.stamped} failures: ${failed.length}`
            : '  disabled: no enabled .876/provenance.json',
          ...failed.map(
            (verdict) =>
              `  FAIL ${verdict.sha.slice(0, 12)} ${verdict.executionId ?? '(unstamped)'}: ${verdict.reason} — ${verdict.subject}`
          ),
        ].join('\n')
      )
      out.log(JSON.stringify(result, null, 2))
      return result.pass ? 0 : 1
    } catch (error) {
      if (error instanceof ProvenanceInfraError) {
        out.log(JSON.stringify({ ok: false, error: error.message }))
        return 1
      }
      throw error
    }
  }
  if (group === 'certify') {
    const name = command
    if (name === '--all') {
      const root = await projectsRepositoryRoot(
        flagValue(rest, '--repo') ?? process.cwd()
      )
      const lines = ['876 certify --all (fake-harness):']
      let failedSuites = 0
      for (const harness of guardHarnessList()) {
        const suite = await runCertifySuite(harness, {
          harnessVersion: flagValue(rest, '--harness-version') ?? null,
          homeDir: env.homeDir,
          platform: env.platform,
          projectRoot: root,
        })
        const failed = suite.results.filter((result) => !result.pass)
        if (rest.includes('--save') && failed.length === 0)
          await saveCapabilityRecord(
            registryDataDir(env.homeDir),
            capabilityFromCertify(suite)
          )
        if (failed.length > 0) failedSuites += 1
        lines.push(
          `  ${harness}: ${suite.level} ${suite.results.length - failed.length}/${suite.results.length} passed`
        )
      }
      out.log(lines.join('\n'))
      return rest.includes('--check') && failedSuites > 0 ? 1 : 0
    }
    const mapped = name ? GUARD_HARNESS_ALIASES[name] : undefined
    if (!mapped) {
      const unguarded = name ? UNGUARDED_HARNESSES[name] : undefined
      out.log(
        unguarded ??
          'Usage: 876 certify <claude-code|codex|muse-code|gemini-cli|cursor|copilot-cli> [--harness-version <v>] [--repo <path>] [--check]'
      )
      return 2
    }
    const root = await projectsRepositoryRoot(
      flagValue(rest, '--repo') ?? process.cwd()
    )
    const report = await runCertifySuite(mapped, {
      harnessVersion: flagValue(rest, '--harness-version') ?? null,
      homeDir: env.homeDir,
      platform: env.platform,
      projectRoot: root,
    })
    const failed = report.results.filter((result) => !result.pass)
    if (rest.includes('--save') && failed.length === 0) {
      const signed = await saveCapabilityRecord(
        registryDataDir(env.homeDir),
        capabilityFromCertify(report)
      )
      out.log(
        `saved ${signed.record.harness} simulator-passed record (level ${signed.record.level}, suite ${signed.record.suiteVersion})`
      )
    }
    out.log(
      [
        `876 certify ${report.harness} (suite ${report.suiteVersion}, fake-harness):`,
        `  simulator runtime: ${report.runtimeLevel}  admission ceiling: ${report.level}`,
        `  cases: ${report.results.length - failed.length}/${report.results.length} passed`,
        ...failed.map((result) => `  FAIL ${result.id}: ${result.detail}`),
        `  install: user=${report.integration.userInstall.state} project=${report.integration.projectInstall.state}`,
        `  ${report.levelReason}`,
      ].join('\n')
    )
    out.log(JSON.stringify(report, null, 2))
    return rest.includes('--check') && failed.length > 0 ? 1 : 0
  }
  if (group === 'registry') {
    const records = await loadCapabilityRecords(registryDataDir(env.homeDir))
    if (command && command !== 'list') return usage(out)
    out.log(
      [
        '876 capability registry:',
        ...records.map((entry) =>
          entry.status === 'simulator-passed' ||
          entry.status === 'vendor-certified'
            ? `  ${entry.harness}: ${entry.status} ${entry.record.level} (suite ${entry.record.suiteVersion}, ${entry.record.versionRange})`
            : `  ${entry.harness}: ${entry.status}`
        ),
        ...(records.length === 0
          ? ['  (empty: run 876 certify <harness> --save)']
          : []),
      ].join('\n')
    )
    out.log(JSON.stringify(records, null, 2))
    return 0
  }
  if (group === 'matrix') {
    const flags = command?.startsWith('--') ? [command, ...rest] : rest
    if (command && command !== 'list' && !command.startsWith('--'))
      return usage(out)
    const rows = buildSupportMatrix(
      await loadCapabilityRecords(registryDataDir(env.homeDir))
    )
    out.log(
      flags.includes('--json')
        ? renderMatrixJson(rows)
        : flags.includes('--markdown')
          ? renderMatrixMarkdown(rows)
          : renderMatrixText(rows)
    )
    return 0
  }
  if (group === 'agent' && command === 'run')
    return commandAgentRun(env, out, rest)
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
