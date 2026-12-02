import {
  nativeSessionIdFromEnv,
  readState,
} from '@876/projects/agent-session-state'
import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import { withPhaseDeadline } from './daemon/phase-deadline.js'
import { inspectMcpBuildCurrency } from './api-version.js'
import { findStaleMcpServers, formatStaleMcpServers } from './mcp-processes.js'
import {
  agentToolsBuildCommand,
  staleCliBuildWarning,
} from './build-currency.js'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import { hostEnvironmentFromProcess, type HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import {
  probeMcpLoadingAccounts,
  type McpLoadAccount,
} from './integration/mcp-loading.js'
import type { HarnessDetection, HarnessId, HarnessMcpState } from './harness.js'
import { readCredentials } from './integration/credentials.js'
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
import {
  commandCancel,
  commandChildren,
  commandDaemon,
  commandWait,
  resolveCallingExecutionId,
} from './daemon/commands.js'
import {
  addProfile,
  checkMissingAccountWarning,
  launchProfileEntrySchema,
  listProfiles,
  withProfileIdentity,
  readProfilesConfig,
  removeProfile,
  type LaunchProfileEntry,
} from './daemon/profiles.js'
import {
  DELEGATION_START_TIMEOUT_MS,
  ensureDaemon,
  formatLaunchRoute,
} from '@876/projects/agent-daemon'
import {
  isProjectsApiUnavailable,
  quotaCheckIn,
  delegationRoleSchema,
} from '@876/projects'
import { commandRun } from './daemon/run-command.js'
import { describeApiError } from './api-error.js'
import { claimContext, claimRefusalLine } from './claim-context.js'
import { commandClaim, commandWaitIssue } from './claim-command.js'
import { commandWaitFleet } from './fleet-wait.js'
import { readHookStdin, runPathCheckHook } from './path-check-hook.js'
import { daemonHeadroom, formatHeadroomLine } from './integration/headroom.js'
import { commandRunFinalize } from './run-finalize.js'
import { commandReparent } from './daemon/reparent-command.js'
import { commandResume } from './daemon/resume-command.js'
import { connectT3 } from './daemon/runtimes/t3-connect.js'
import {
  resolveDelegationApi,
  resolveLaunchCapabilities,
} from './daemon/delegations.js'
import { launchOffline } from './daemon/offline-launch.js'
import {
  newOfflineExecutionId,
  probeDelegationOutage,
  projectsRequestDeadline,
  syncOfflineExecutions,
} from './daemon/offline-executions.js'
import { daemonEntryOf } from './daemon/hook.js'
import { buildNativeWorkerCommand } from './native-worker-command.js'
import {
  checkLocalProfileBeforeLaunch,
  PREFLIGHT_ERROR_CODES,
  runPreflight,
  validateHarnessModel,
  type PreflightCode,
  type PreflightResult,
} from './daemon/preflight.js'
import { commandGuidance } from './guidance-archive.js'
import { commandKnowledge } from './knowledge-sync.js'
import { commandSoftware } from './software-sync.js'
import { recordCommitCommand } from './commits.js'
import {
  plansExportCommand,
  plansImportCommand,
  plansReconcileCommand,
} from './plans.js'
import { commandFleet } from './daemon/fleet-command.js'
import { commandHeavy } from './heavy.js'
import { commandRelease } from './release.js'
import { commandDeploy } from './deploy.js'
import {
  commandOperator,
  guardDeployRollback,
  isOperatorGroup,
  OPERATOR_USAGE,
} from './operator/index.js'

export interface CliOutput {
  log(message: string): void
  error?(message: string): void
}

function emitCliError(out: CliOutput, message: string): void {
  const oneLine = message.replace(/\s+/g, ' ').trim()
  if (out.error) out.error(oneLine)
  else console.error(oneLine)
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
  // Registered is not loaded: ask each registered harness itself.
  const loading: { id: string; label: string; answer: McpLoadAccount }[] = []
  for (const detection of installed) {
    if (detection.projectsMcp !== 'registered') continue
    for (const answer of await probeMcpLoadingAccounts(env, detection.id))
      loading.push({
        id: detection.id,
        label:
          answer.account === detection.id
            ? detection.displayName
            : `${detection.displayName} (${answer.account})`,
        answer,
      })
  }
  const notLoaded = loading.filter(
    ({ answer }) => answer.state === 'not-loaded'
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
  const staleServers = findStaleMcpServers()
  const hasProblems =
    problems.length > 0 ||
    notLoaded.length > 0 ||
    buildCurrency.stale ||
    staleServers.length > 0
  const headroom = await daemonHeadroom(env, process.env)
  if (json) {
    out.log(
      JSON.stringify(
        {
          runtime: provenance,
          canonical: CANONICAL_PROJECTS_MCP,
          mcpBuild: buildCurrency,
          staleServers,
          headroom,
          detections,
          loading: loading.map(({ id, answer }) => ({ id, ...answer })),
          problems: [
            ...problems.map((detection) => detection.id),
            ...notLoaded.map(({ answer }) => `${answer.account}-not-loaded`),
            ...(buildCurrency.stale ? ['mcp-build-stale'] : []),
            ...(staleServers.length > 0 ? ['mcp-servers-stale'] : []),
          ],
          warning: buildCurrency.warning,
          recommendation:
            problems.length > 0
              ? 'eight76 mcp sync'
              : buildCurrency.stale
                ? agentToolsBuildCommand()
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
        buildCurrency.minClientVersion !== null
          ? ` (API min version ${buildCurrency.minClientVersion})`
          : ''
      } [${buildCurrency.stale ? 'STALE' : 'ok'}]`
    )
  }
  if (buildCurrency.warning) {
    out.log(`Warning: ${buildCurrency.warning}`)
  }
  for (const line of formatStaleMcpServers(staleServers)) out.log(line)
  out.log(formatHeadroomLine(headroom))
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
    if (detection.projectsMcp !== 'registered') {
      out.log(
        `${detection.displayName}: ${mcpLabel(detection.projectsMcp)} [ACTION]`
      )
      continue
    }
    for (const { id, label, answer } of loading) {
      if (id !== detection.id) continue
      out.log(
        answer.state === 'loaded'
          ? `${label}: registered, loaded [ok]`
          : answer.state === 'unverified'
            ? `${label}: registered, not verified (${answer.reason}) [ok]`
            : `${label}: registered, NOT loaded (${answer.reason}) [ACTION]`
      )
    }
  }
  out.log('')
  if (problems.length === 0 && notLoaded.length > 0) {
    out.log('Registered harnesses that do not load the server need attention:')
    out.log('open the harness, read its MCP list, then run eight76 mcp sync')
    return 1
  }
  if (problems.length > 0) {
    out.log('Recommended action:')
    out.log('eight76 mcp sync')
    return 1
  }
  if (buildCurrency.stale) {
    out.log('Recommended action:')
    out.log(agentToolsBuildCommand())
    return 1
  }
  if (staleServers.length > 0) {
    out.log('Recommended action:')
    out.log(`kill ${staleServers.map((server) => server.pid).join(' ')}`)
    return 1
  }
  out.log(
    'All installed harnesses have Projects MCP registered; those marked not verified have no listing command to confirm it loads.'
  )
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
    'Usage: eight76 <login|connect|setup|doctor|hook|mcp|daemon|fleet|heavy|claim|wait|children|reparent|cancel|profiles|accounts|delegate|run|usage|resume|t3|guidance|knowledge|software|commits|plans|release|deploy|routing|policy|repos|projects|labels|catalog>'
  )
  out.log('       eight76 connect [--url <origin>] [--device]')
  out.log('       eight76 login --org <id> [--project <key>] [--url <origin>]')
  out.log(
    '       eight76 offline sync [<localExecutionId> --parent <executionId>]'
  )
  out.log('       eight76 mcp <discover|status|doctor|sync|ensure>')
  out.log('       eight76 daemon <run|start|stop|status|install|uninstall>')
  out.log(
    '       eight76 heavy [--class check|test|build|deploy|migrate] [--key <key>] [--max-wait 20m] [--lock <scope>] [--on <machine>] [--commit <sha>] [--verify <name> [--kind <kind>] [--level <level>]] -- command…'
  )
  out.log('       eight76 heavy queue [--json]')
  out.log('       eight76 wait <executionId> | --any | --issue <key> | --fleet [--on claim|execution|account|machine] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]')
  out.log(
    '       eight76 claim --fingerprint-from <command|test id|error text> --title <text> [--scope <glob>…] [--evidence <text>] [--project <key>] [--join] [--json]'
  )
  out.log('       eight76 children [--parent <id>] [--json]')
  out.log('       eight76 reparent <executionId> [--parent <id>] [--json]')
  out.log('       eight76 cancel <executionId> [--reason <text>]')
  out.log('       eight76 profiles <list|add|remove|check>')
  out.log('       eight76 accounts <list|add|map|detect|set-window>')
  out.log(
    '       eight76 t3 connect --url <environment url> --pairing-code <code>'
  )
  out.log(
    '       eight76 delegate --task <text>|--brief <id> [--issue <key>] [--parent <id>] [--role <role>] [--grant <cap,cap>] [--profile|--harness --model --effort] [--cwd] [--scope <glob>…] [--forbid <glob>…] [--after <id>…] [--allow-open-decisions] [--join] [--max-runtime <ms>] [--max-wait <duration>] [--wait [--timeout <ms>]] [--install] [--json]'
  )
  out.log(
    '       eight76 run <profile>|--harness <h> --model <m> --name <name> [--title <text>] [--cwd <dir>] [--brief <id>] [--issue <key>] [--allow-open-decisions] [--join] [--report <path>] [--parent <id>] [--max-runtime <ms>] [--json] -- [prompt args]'
  )
  out.log(
    '       eight76 run finalize --run <id> [--pr <url>] [--plan <folder>] [--remove-plan-folder] [--dry-run]'
  )
  out.log(
    '       guidance sync [--channel canary]          Write the shared rules and skills that apply to this repository'
  )
  out.log(
    "       guidance check [--strict]                 Compare this repository's copies with 876 Projects"
  )
  out.log(
    '       guidance diff <slug>                      Show how a copy differs from the published revision'
  )
  out.log(
    '       guidance diff --all [--json]              Show every shared file that differs'
  )
  out.log(
    "       guidance diff <slug> --propose-upstream   Send this repository's edit to 876 as a draft revision"
  )
  out.log(
    "       guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876"
  )
  out.log(
    '       knowledge sync [--repo <path>] [--branch <ref>] [--project <id|key>] [--split-from <repo>]   Sync ADRs and glossaries from the default branch to 876'
  )
  out.log(
    '       software sync [--repo <path>] [--branch <ref>] [--project <id|key>] [--dry-run] [--json]   Discover and sync the software catalog from the default branch'
  )
  out.log(
    "       commits record [<sha>] --run <runId>   Record a commit's files for attribution"
  )
  out.log(
    '       plans import <folder> --project <id|key> [--issue <key>] [--dry-run]   Import a planning folder into 876'
  )
  out.log(
    '       plans export <planId> <folder> --project <id|key> [--force]   Write a Plan to a planning folder'
  )
  out.log(
    '       plans reconcile --project <id|key> [--plan <id|key>] [--goal <key|name>] [--apply]   Reconcile Plan, Run, Brief, Decision and Goal records'
  )
  out.log(
    '       release status [unit]                  Show unreleased changes, proposed versions and who is behind'
  )
  out.log(
    '       release status <unit> --compare <a> <b>  Compare two versions or environments'
  )
  out.log(
    '       release prepare <unit...>              Version the chosen units and create candidates in 876 Projects'
  )
  out.log(
    '               --version <0.x.y>              Use this version instead of the proposal (one unit only)'
  )
  out.log(
    '               --pre alpha                    Prepare a prerelease for staging'
  )
  out.log(
    '               --goal <goal>                  Group the releases under a Goal'
  )
  out.log(
    '               --commit                       Also make the release commit (for agents and the daemon)'
  )
  out.log(
    '               --at <sha>                     Cut from an earlier commit on main'
  )
  out.log(
    '       release publish <unit...>              Tag, pack and record the candidates. Never deploys'
  )
  out.log(
    '       release hotfix <unit> --from <tag>     Branch release/<unit>-<0.x> from a production tag and prepare a patch'
  )
  out.log(
    '       release impact <unit> [--create-goal]  Show direct and transitive consumers; optionally open a coordinated Goal'
  )
  out.log(
    "       release verify <unit> <version>        Print the command that checks an artifact's sha256"
  )
  out.log(
    "       deploy <unit> --env <env>              Deploy the unit's latest release (or --version) and record it"
  )
  out.log(
    '               --prod                         Required for --env production'
  )
  out.log(
    '               --version <0.x.y>              Deploy this release instead of the latest'
  )
  out.log(
    '       deploy record                          Record a deployment made another way (--release, --env, --provider, --url, --status)'
  )
  out.log(
    '       deploy rollback <unit> --env <env> [--to <version>] --reason <text> [--withdraw] --yes'
  )
  for (const line of OPERATOR_USAGE) out.log(line)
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

export async function commandProfiles(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const [subcommand, ...rest] = args
  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    out.log('Usage: eight76 profiles list [--json]')
    out.log(
      '       eight76 profiles add <name> --harness <harness> --model <model> [--effort <effort>] [--account <account>] [--env K=V...] [--access standard|trusted] [--auth-check <cmd>] [--root-sandbox|--no-root-sandbox]'
    )
    out.log('       eight76 profiles remove <name>')
    out.log('       eight76 profiles check [<name>] [--json]')
    return subcommand ? 0 : 2
  }

  if (subcommand === 'list') {
    const config = await readProfilesConfig(env)
    if (rest.includes('--json')) {
      out.log(JSON.stringify(config, null, 2))
      return 0
    }
    const names = Object.keys(config.profiles)
    if (names.length === 0) {
      out.log(
        'No launch profiles configured in ~/.876/profiles.json. Add one with eight76 profiles add.'
      )
      return 0
    }
    for (const name of names) {
      const p = config.profiles[name]!
      out.log(`Profile: ${name}`)
      out.log(`  Harness: ${p.harness}`)
      out.log(`  Model: ${p.model}`)
      if (p.account) out.log(`  Account: ${p.account}`)
      if (p.effort) out.log(`  Effort: ${p.effort}`)
      if (p.access) out.log(`  Access: ${p.access}`)
      if (p.minMemoryMb) out.log(`  Min Memory: ${p.minMemoryMb} MB`)
      if (p.maxRuntimeMs) out.log(`  Max Runtime: ${p.maxRuntimeMs} ms`)
      if (p.authCheck?.length) out.log(`  Auth Check: ${p.authCheck.join(' ')}`)
      if (p.args?.length) out.log(`  Args: ${p.args.join(' ')}`)
      if (p.env && Object.keys(p.env).length > 0) {
        out.log(
          `  Env: ${Object.entries(p.env)
            .map(([k, v]) => `${k}=${v}`)
            .join(' ')}`
        )
      }
    }
    return 0
  }

  if (subcommand === 'add') {
    const name = rest[0] && !rest[0].startsWith('--') ? rest[0] : undefined
    if (!name) {
      out.log(
        'Usage: eight76 profiles add <name> --harness <harness> --model <model> [--effort <effort>] [--account <account>] [--env K=V...] [--access standard|trusted] [--auth-check <cmd>] [--root-sandbox|--no-root-sandbox]'
      )
      return 1
    }

    const harness = flagValue(rest, '--harness')
    const model = flagValue(rest, '--model')
    const effort = flagValue(rest, '--effort')
    const account = flagValue(rest, '--account')
    const access = flagValue(rest, '--access')
    const minMemoryMbRaw = flagValue(rest, '--min-memory-mb')
    const maxRuntimeMsRaw = flagValue(rest, '--max-runtime-ms')

    const runtime = flagValue(rest, '--runtime')
    const environmentUrl = flagValue(rest, '--environment-url')
    const providerInstanceId = flagValue(rest, '--provider-instance')
    const workspaceStrategy = flagValue(rest, '--workspace-strategy')
    const isT3 = runtime === 't3'
    if (isT3 ? !environmentUrl : !harness || !model) {
      out.log(
        isT3
          ? 'Error: --environment-url is required for --runtime t3.'
          : 'Error: --harness and --model are required.'
      )
      return 1
    }

    const envFlags = flagValues(rest, '--env')
    const envEntries: Record<string, string> = {}
    for (const pair of envFlags) {
      const eqIdx = pair.indexOf('=')
      if (eqIdx > 0) {
        envEntries[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1)
      }
    }

    const authCheckRaw = flagValue(rest, '--auth-check')
    const authCheck = authCheckRaw
      ? authCheckRaw.trim().split(/\s+/).filter(Boolean)
      : undefined

    const argsRaw = flagValue(rest, '--args')
    const profileArgs = argsRaw ? argsRaw.split(' ').filter(Boolean) : undefined

    const entry: LaunchProfileEntry = {
      harness: (harness ?? 't3') as HarnessId,
      model: model ?? 'default',
      ...(isT3 ? { runtime: 't3' as const, environmentUrl } : {}),
      ...(providerInstanceId ? { providerInstanceId } : {}),
      ...(workspaceStrategy === 'worktree' ||
      workspaceStrategy === 'existing_worktree' ||
      workspaceStrategy === 'root'
        ? { workspaceStrategy }
        : {}),
      ...(effort ? { effort } : {}),
      ...(account ? { account } : {}),
      ...(access === 'standard' || access === 'trusted' ? { access } : {}),
      ...(Object.keys(envEntries).length > 0 ? { env: envEntries } : {}),
      ...(rest.includes('--root-sandbox')
        ? { rootSandbox: true }
        : rest.includes('--no-root-sandbox')
          ? { rootSandbox: false }
          : {}),
      ...(authCheck?.length ? { authCheck } : {}),
      ...(profileArgs ? { args: profileArgs } : {}),
      ...(minMemoryMbRaw ? { minMemoryMb: parseInt(minMemoryMbRaw, 10) } : {}),
      ...(maxRuntimeMsRaw
        ? { maxRuntimeMs: parseInt(maxRuntimeMsRaw, 10) }
        : {}),
    }

    try {
      const validated = launchProfileEntrySchema.parse(entry)
      let modelWarning: string | undefined
      if (!isT3) {
        const modelCheck = await validateHarnessModel({
          harness: validated.harness,
          model: validated.model,
          account: validated.account,
          host: env,
          profileEnv: validated.env ?? {},
        })
        if (!modelCheck.ok) {
          throw new Error(modelCheck.message)
        }
        modelWarning = modelCheck.warning
      }
      const warnings = await addProfile(env, name, validated)
      if (modelWarning) {
        out.log(modelWarning)
      }
      for (const w of warnings) {
        out.log(w)
      }
      out.log(`Profile "${name}" added.`)
      return 0
    } catch (error) {
      out.log(
        `Failed to add profile "${name}": ${error instanceof Error ? error.message : String(error)}`
      )
      return 1
    }
  }

  if (subcommand === 'remove') {
    const name = rest[0]
    if (!name || name.startsWith('--')) {
      out.log('Usage: eight76 profiles remove <name>')
      return 1
    }
    const removed = await removeProfile(env, name)
    if (!removed) {
      out.log(`No profile named "${name}" found.`)
      return 1
    }
    out.log(`Profile "${name}" removed.`)
    return 0
  }

  if (subcommand === 'check') {
    const isJson = rest.includes('--json')
    const checkCwd = flagValue(rest, '--cwd')
    const name = rest.find(
      (arg, index) => !arg.startsWith('--') && rest[index - 1] !== '--cwd'
    )
    const config = await readProfilesConfig(env)

    if (name) {
      const profile = config.profiles[name]
      if (!profile) {
        const available = Object.keys(config.profiles).join(', ') || 'none'
        out.log(
          `No launch profile named "${name}" on this machine. Available: ${available}. Add one with eight76 profiles add.`
        )
        return 1
      }
      const result = await runPreflight({
        profile,
        profileName: name,
        cwd: checkCwd,
        env,
        probeHeadlessLaunch: true,
      })
      if (isJson) {
        out.log(JSON.stringify(result, null, 2))
      } else {
        const accountWarning = checkMissingAccountWarning(profile, env.homeDir)
        if (accountWarning) out.log(accountWarning)
        if (result.ok) {
          out.log(`Profile "${name}": OK`)
          if (result.warning) out.log(`  ${result.warning}`)
        } else {
          out.log(
            `Profile "${name}": FAILED [${result.code}] - ${result.message}`
          )
        }
      }
      return result.ok ? 0 : 1
    }

    const names = Object.keys(config.profiles)
    if (names.length === 0) {
      if (isJson) {
        out.log(JSON.stringify({}, null, 2))
      } else {
        out.log('No launch profiles configured.')
      }
      return 0
    }

    let anyFailed = false
    const results: Record<string, PreflightResult> = {}
    for (const pName of names) {
      const pEntry = config.profiles[pName]!
      const res = await runPreflight({
        profile: pEntry,
        profileName: pName,
        cwd: checkCwd,
        env,
        probeHeadlessLaunch: true,
      })
      results[pName] = res
      if (!res.ok) anyFailed = true
      if (!isJson) {
        const accountWarning = checkMissingAccountWarning(pEntry, env.homeDir)
        if (accountWarning) out.log(`Profile "${pName}": ${accountWarning}`)
        if (res.ok) {
          out.log(`Profile "${pName}": OK`)
          if (res.warning) out.log(`  ${res.warning}`)
        } else {
          out.log(`Profile "${pName}": FAILED [${res.code}] - ${res.message}`)
        }
      }
    }
    if (isJson) {
      out.log(JSON.stringify(results, null, 2))
    }
    return anyFailed ? 1 : 0
  }

  out.log(`Unknown profiles command: ${subcommand}`)
  out.log('Usage: eight76 profiles <list|add|remove|check>')
  return 1
}

/**
 * PROJ-220: `eight76 delegate` never fails silently. Any thrown error, and any
 * non-zero exit that printed nothing, becomes an error line (stderr as well in
 * --json mode) with a non-zero exit.
 */
export async function commandDelegate(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const json = args.includes('--json')
  const logged: string[] = []
  let errored = false
  const tracked: CliOutput = {
    log: (message) => {
      logged.push(message)
      out.log(message)
    },
    error: (message) => {
      errored = true
      if (out.error) out.error(message)
      else console.error(message)
    },
  }
  let code: number
  try {
    code = await commandDelegateInner(env, tracked, args)
  } catch (error) {
    const message = `Error: eight76 delegate failed: ${error instanceof Error ? error.message : String(error)}`
    tracked.log(message)
    emitCliError(out, message)
    return 1
  }
  if (code !== 0 && !errored && !logged.length) {
    const message =
      'Error: eight76 delegate failed and reported no reason. Nothing was started; check eight76 daemon status and retry.'
    out.log(message)
    emitCliError(out, message)
  } else if (code !== 0 && json && !errored) {
    emitCliError(out, logged.at(-1) ?? 'Error: eight76 delegate failed.')
  } else if (code === 0 && !logged.length) {
    const message =
      'Error: eight76 delegate produced no result, so no worker was started.'
    out.log(message)
    emitCliError(out, message)
    return 1
  }
  return code
}

async function commandDelegateInner(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const task = flagValue(args, '--task')
  const brief = flagValue(args, '--brief')
  if (!task && !brief) {
    out.log(
      'Usage: eight76 delegate --task <text>|--brief <id> [--issue <key>] [--parent <id>] [--role <role>] [--grant <cap,cap>] [--profile|--harness --model --effort] [--cwd] [--worktree] [--scope <glob>…] [--forbid <glob>…] [--after <id>…] [--allow-open-decisions] [--join] [--max-runtime <ms>] [--max-wait <duration>] [--wait [--timeout <ms>]] [--install] [--json]'
    )
    return 2
  }
  const issue = flagValue(args, '--issue')?.trim()
  if (args.includes('--issue') && (!issue || issue.startsWith('--'))) {
    out.log('--issue needs an Issue key or ID.')
    return 2
  }

  const role = delegationRoleSchema
    .optional()
    .safeParse(flagValue(args, '--role'))
  if (!role.success || (args.includes('--role') && !role.data)) {
    out.log('Invalid --role.')
    return 2
  }
  const grants = flagValue(args, '--grant')
    ?.split(',')
    .map((capability) => capability.trim())
  if (
    args.includes('--grant') &&
    (!grants?.length ||
      grants.some((capability) => !capability || capability.startsWith('--')))
  ) {
    out.log('--grant needs a comma-separated list of capabilities.')
    return 2
  }
  const profile = flagValue(args, '--profile')
  const harness = flagValue(args, '--harness')
  const model = flagValue(args, '--model')
  const effort = flagValue(args, '--effort')
  const cwd = flagValue(args, '--cwd') ?? process.cwd()
  const worktree = args.includes('--worktree')
  const scopePaths = flagValues(args, '--scope')
  const forbiddenPaths = flagValues(args, '--forbid')
  const after = flagValues(args, '--after').map((id) => id.trim())
  if (
    after.length !== args.filter((arg) => arg === '--after').length ||
    after.some((id) => !id || id.startsWith('--'))
  ) {
    out.log('--after needs an Execution ID for each occurrence.')
    return 2
  }
  const allowOpenDecisions = args.includes('--allow-open-decisions')
  const join = args.includes('--join')
  const maxRuntimeRaw = flagValue(args, '--max-runtime')
  const maxRuntimeMs = maxRuntimeRaw ? parseInt(maxRuntimeRaw, 10) : undefined
  const wait = args.includes('--wait')
  const maxWaitRaw = flagValue(args, '--max-wait')
  const maxWaitMs = maxWaitRaw ? parseWaitDuration(maxWaitRaw) : undefined
  if (maxWaitRaw && maxWaitMs === null) {
    out.log('--max-wait needs a duration such as 90s, 20m or 2h (at most 24h).')
    return 2
  }
  const timeoutRaw = flagValue(args, '--timeout')
  const timeoutMs = timeoutRaw ? parseInt(timeoutRaw, 10) : 600000
  const install = args.includes('--install')
  const json = args.includes('--json')

  const api = await withPhaseDeadline('reading saved credentials', () =>
    resolveDelegationApi(env.homeDir)
  )
  if (!api) {
    const message = 'No credentials: run eight76 login or connect first.'
    out.log(message)
    if (json) emitCliError(out, message)
    return 1
  }

  let parentExecutionId = await withPhaseDeadline(
    'finding the calling execution',
    () => resolveCallingExecutionId(env.homeDir, flagValue(args, '--parent'))
  )
  const rawTarget =
    profile || harness || model || effort
      ? {
          ...(profile ? { profile } : {}),
          ...(harness ? { harness } : {}),
          ...(model ? { model } : {}),
          ...(effort ? { effort } : {}),
        }
      : undefined
  const target = withProfileIdentity(
    rawTarget,
    profile ? await listProfiles(env).catch(() => ({})) : {}
  )

  const request = {
    task,
    briefId: brief,
    ...(issue ? { issue } : {}),
    role: role.data,
    target,
    scopePaths: scopePaths.length ? scopePaths : undefined,
    forbiddenPaths: forbiddenPaths.length ? forbiddenPaths : undefined,
    after: after.length ? after : undefined,
    ...(allowOpenDecisions ? { allowOpenDecisions: true } : {}),
  }
  const id = newOfflineExecutionId()
  const offline = async (outage: string) => {
    if (
      grants ||
      role.data === 'orchestrator' ||
      process.env.PROJECTS_DELEGATION_TOKEN
    ) {
      out.log(
        `Cannot verify delegation grants while Projects is unavailable: ${outage}`
      )
      return 1
    }
    return launchOffline(env, out, {
      id,
      organizationId: api.organizationId,
      outage,
      parentExecutionId,
      cwd,
      request,
      json,
      install,
      worktree,
      maxRuntimeMs,
      ...(wait ? { waitMs: timeoutMs } : {}),
    })
  }
  if (!parentExecutionId) {
    const nativeId = nativeSessionIdFromEnv()
    const binding = nativeId ? await readState(env.homeDir, nativeId) : null
    if (
      binding?.sessionId &&
      (!binding.organizationId || binding.organizationId === api.organizationId)
    ) {
      const session = await api.projects.agentSessions.retrieve(
        api.organizationId,
        binding.sessionId,
        projectsRequestDeadline()
      )
      if (session.error && isProjectsApiUnavailable(session.error))
        return offline(session.error.message)
      if (session.error && session.error.code !== 'agent-sessions/not-found') {
        const message = describeApiError(session.error)
        out.log(message)
        if (json) emitCliError(out, message)
        return 1
      }
      if (session.data && session.data.state !== 'ended')
        parentExecutionId = session.data.id
    }
  }
  if (!parentExecutionId) {
    const outage = await withPhaseDeadline('checking the Projects API', () =>
      probeDelegationOutage(api)
    )
    if (outage) return offline(outage.message)
    const message =
      'No calling execution found. Call projects_session start and retry, or pass --parent <executionId>.'
    out.log(message)
    if (json) emitCliError(out, message)
    return 2
  }
  const authority = await withPhaseDeadline(
    'verifying the launcher credential',
    () =>
      resolveLaunchCapabilities(
        api,
        parentExecutionId,
        role.data === 'orchestrator',
        grants
      )
  )
  if (authority.error) {
    out.log(authority.error)
    if (json) emitCliError(out, authority.error)
    return 1
  }
  if (target?.profile || target?.harness) {
    const profileCheck = await withPhaseDeadline(
      'checking the launch profile',
      () =>
        checkLocalProfileBeforeLaunch({
          env,
          cwd,
          target,
          checkBinary: Boolean(target.profile),
          checkAuth: Boolean(target.profile),
        })
    )
    if (!profileCheck.ok) {
      const code =
        (profileCheck.code && PREFLIGHT_ERROR_CODES[profileCheck.code]) ??
        profileCheck.code ??
        'projects/startup-failed'
      const line = `Error [${code}]: ${profileCheck.message || 'Profile check failed.'}`
      if (json) {
        out.log(
          JSON.stringify(
            { ok: false, code, error: profileCheck.message },
            null,
            2
          )
        )
        emitCliError(out, line)
      } else {
        out.log(line)
      }
      return 1
    }
  }
  const connectDaemon = () =>
    withPhaseDeadline('connecting to the local daemon', () =>
      ensureDaemon({
        homeDir: env.homeDir,
        daemonEntry: daemonEntryOf(process.argv[1] ?? ''),
        env: process.env,
        startTimeoutMs: 3000,
      })
    )
  const dependencyClient = after.length ? await connectDaemon() : undefined
  if (dependencyClient === null) {
    const message =
      'A local 876 daemon is required to queue a delegation with --after.'
    out.log(message)
    if (json) emitCliError(out, message)
    return 1
  }
  const createdRes = await api.projects.delivery.delegations.create(
    api.organizationId,
    {
      ...request,
      parentExecutionId,
      clientRequestId: id,
      ...(join ? { join: true } : {}),
      ...(brief || issue ? await claimContext(env.homeDir, cwd) : {}),
    },
    projectsRequestDeadline()
  )

  if (createdRes.error) {
    if (isProjectsApiUnavailable(createdRes.error))
      return offline(createdRes.error.message)
    const message =
      claimRefusalLine(createdRes.error) ?? describeApiError(createdRes.error)
    out.log(message)
    if (json) emitCliError(out, message)
    return 1
  }
  const created = createdRes.data
  if (after.some((id) => !created.after?.includes(id))) {
    const message = `Projects did not record all --after dependencies for ${created.executionId}. The worker was not started.`
    out.log(message)
    if (json) emitCliError(out, message)
    return 1
  }
  const readQuota = async () => {
    try {
      const fleet = await api.projects.delivery.fleet.retrieve(
        api.organizationId,
        {
          signal: AbortSignal.timeout(3000),
        }
      )
      return quotaCheckIn(fleet.data?.accounts ?? [])
    } catch {
      return quotaCheckIn([])
    }
  }

  let briefKey = created.briefId ?? 'unknown'
  let briefRecord:
    | Awaited<ReturnType<typeof api.projects.delivery.briefs.retrieve>>['data']
    | null = null
  if (created.briefId) {
    const briefRes = await api.projects.delivery.briefs.retrieve(
      api.organizationId,
      created.briefId,
      projectsRequestDeadline()
    )
    briefRecord = briefRes.data ?? null
    if (briefRecord?.key) briefKey = briefRecord.key
  }

  const client = dependencyClient ?? (await connectDaemon())

  if (!client) {
    if (grants || role.data === 'orchestrator' || authority.capabilities) {
      out.log(
        'A local 876 daemon is required to launch with delegation grants.'
      )
      return 1
    }
    const command = await buildNativeWorkerCommand({
      env,
      brief: {
        id: created.briefId ?? '',
        key: briefKey,
        title: briefRecord?.title ?? briefKey,
        objective: briefRecord?.objective ?? null,
        scopePaths: briefRecord?.scopePaths ?? scopePaths,
        forbiddenPaths: briefRecord?.forbiddenPaths ?? forbiddenPaths,
      },
      cwd,
      parentExecutionId,
      taskId: created.taskId,
      target,
      routed: created,
    })
    if (!command) {
      const message =
        'No launch profile found on this machine to build a worker command from. Add one with eight76 profiles add.'
      out.log(message)
      if (json) emitCliError(out, message)
      return 1
    }
    const summary = [
      `876 could not reach its local agent daemon, so no worker was started. The Brief ${briefKey} and the child task ${created.taskId} are recorded. Start the worker yourself with:`,
      command,
      `It joins the Brief when it calls projects_context. Run eight76 daemon start to let 876 launch and watch workers.`,
    ].join('\n')

    const quota = await readQuota()
    if (json) {
      out.log(
        JSON.stringify(
          { ...created, status: 'queued', summary, quota },
          null,
          2
        )
      )
    } else {
      out.log(`${summary}\n${quota.text}`)
    }
    return 0
  }

  let startResult
  try {
    startResult = await client.call(
      'delegation.start',
      {
        executionId: created.executionId,
        cwd,
        install,
        ...(worktree ? { worktree: true } : {}),
        maxRuntimeMs,
        ...(grants ? { grants } : {}),
        ...(authority.capabilities
          ? { capabilities: authority.capabilities }
          : {}),
      },
      DELEGATION_START_TIMEOUT_MS
    )
  } catch (err) {
    const message = `Failed to start delegation on daemon: ${err instanceof Error ? err.message : String(err)}`
    out.log(message)
    if (json) emitCliError(out, message)
    return 1
  }

  if (!startResult.ok) {
    const quota = await readQuota()
    const code =
      (startResult.code &&
        PREFLIGHT_ERROR_CODES[startResult.code as PreflightCode]) ??
      startResult.code ??
      'projects/startup-failed'
    const line = `Error [${code}]: ${startResult.error || 'Preflight failed.'}`
    if (json) {
      out.log(
        JSON.stringify(
          { ok: false, code, error: startResult.error, quota },
          null,
          2
        )
      )
      emitCliError(out, line)
    } else {
      out.log(line)
      out.log(quota.text)
    }
    return 1
  }

  if (maxWaitMs && startResult.state !== 'running') {
    // The daemon holds the wait; this process only blocks on its answer.
    const admitted = await client
      .call(
        'admission.wait',
        { executionId: created.executionId, timeoutMs: maxWaitMs },
        maxWaitMs + 10_000
      )
      .catch(() => null)
    if (admitted?.state === 'queued') {
      await client
        .call('cancel', {
          executionId: created.executionId,
          reason: `not admitted within ${maxWaitRaw}`,
        })
        .catch(() => undefined)
      const line = `Not admitted within ${maxWaitRaw}: ${admitted.reason ?? startResult.queuedReason ?? 'waiting for the machine'}. The request was cancelled.`
      out.log(line)
      if (json) emitCliError(out, line)
      return 75
    }
    if (admitted?.state === 'ended') {
      const line = `The launch ended before it started: ${admitted.reason ?? 'no reason recorded'}.`
      out.log(line)
      if (json) emitCliError(out, line)
      return 1
    }
  }

  if (wait) {
    if (!json)
      for (const warning of startResult.warnings ?? []) out.log(warning)
    const inactivityRaw =
      flagValue(args, '--inactivity-timeout') ??
      flagValue(args, '--stall-timeout')
    return commandWait(
      env,
      out,
      [
        created.executionId,
        '--timeout',
        String(timeoutMs),
        ...(inactivityRaw !== undefined
          ? ['--inactivity-timeout', inactivityRaw]
          : []),
        ...(json ? ['--json'] : []),
      ],
      { readQuota, warnings: startResult.warnings ?? [] }
    )
  }

  const pName = startResult.profile
  if (startResult.chose && !json) out.log(startResult.chose)
  if (!json && startResult.warnings?.length) {
    for (const warning of startResult.warnings) out.log(warning)
  }
  const route = formatLaunchRoute({
    harness: startResult.harness ?? created.harness ?? target?.harness ?? pName,
    model: startResult.model ?? created.model ?? target?.model,
    effort: startResult.effort ?? target?.effort,
  })
  const summary =
    startResult.state === 'running'
      ? `Started ${pName} (${route}) on Brief ${briefKey} as task ${created.taskId}. You will get a notice when it finishes; check projects_read resource delegation before reporting its state.`
      : `Queued task ${created.taskId} on Brief ${briefKey}: ${startResult.queuedReason ?? 'waiting for admission'}. It starts automatically; you will get a notice.`

  const quota = await readQuota()
  if (json) {
    out.log(
      JSON.stringify(
        {
          ...created,
          status: startResult.state === 'running' ? 'starting' : 'queued',
          profile: pName,
          ...(startResult.warnings?.length
            ? { warnings: startResult.warnings }
            : {}),
          summary,
          quota,
        },
        null,
        2
      )
    )
  } else {
    out.log(summary)
    out.log(quota.text)
  }
  return 0
}

/** `90s`, `20m`, `2h` or `500ms`, up to 24 hours; null when it does not parse. */
export function parseWaitDuration(raw: string): number | null {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(raw.trim())
  if (!match) return null
  const unit = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[match[2] as 'ms']
  const ms = Math.round(Number(match[1]) * unit)
  return ms >= 1 && ms <= 86_400_000 ? ms : null
}

export async function runCli(
  argv: string[],
  env: HostEnvironment,
  out: CliOutput
): Promise<number> {
  const [group, command, ...rest] = argv
  const sync = (parentOverride?: { id: string; executionId: string }) =>
    syncOfflineExecutions(
      env.homeDir,
      (message) => emitCliError(out, message),
      { parentOverride }
    ).catch((error: unknown) => {
      emitCliError(
        out,
        `Could not sync offline executions: ${error instanceof Error ? error.message : String(error)}`
      )
      return false
    })
  if (group === 'offline') {
    const parent = flagValue(rest, '--parent')
    const id = rest[0]
    if (command === '--help' || command === '-h') {
      out.log(
        'Usage: eight76 offline sync [<localExecutionId> --parent <executionId>]'
      )
      return 0
    }
    if (
      command !== 'sync' ||
      (id &&
        (rest.length !== 3 ||
          !parent ||
          id.startsWith('--') ||
          parent.startsWith('--')))
    ) {
      out.log(
        'Usage: eight76 offline sync [<localExecutionId> --parent <executionId>]'
      )
      return 2
    }
    return (await sync(id && parent ? { id, executionId: parent } : undefined))
      ? 0
      : 1
  }
  if (group === 'hook' && command === 'path-check') {
    // The PreToolUse edit check: a local socket call that fails open.
    const result = await runPathCheckHook(env, await readHookStdin())
    if (result.stderr) out.error?.(result.stderr)
    return result.code
  }
  if (group === 'claim')
    return commandClaim(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  if (
    group !== 'hook' &&
    group !== 'login' &&
    group !== 'connect' &&
    group !== 'daemon' &&
    !argv.includes('--help') &&
    !argv.includes('-h')
  )
    await sync()
  if (group === 'fleet')
    return commandFleet(
      env.homeDir,
      out,
      [command, ...rest].filter((arg): arg is string => arg !== undefined)
    )
  if (group && INTEGRATION_COMMANDS.includes(group)) {
    const code = await runIntegrationCommand(
      group,
      [command, ...rest].filter((a): a is string => a !== undefined),
      env,
      defaultIo((m) => out.log(m))
    )
    if (
      code === 0 &&
      (group === 'login' || group === 'connect') &&
      !argv.includes('--help') &&
      !argv.includes('-h')
    )
      await sync()
    return code
  }
  if (group === 'daemon')
    return commandDaemon(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  if (group === 'wait' || group === 'children' || group === 'cancel') {
    const args = [command, ...rest].filter((a): a is string => a !== undefined)
    if (group === 'wait' && args.includes('--issue'))
      return commandWaitIssue(env, out, args)
    if (group === 'wait' && args.includes('--fleet'))
      return commandWaitFleet(env, out, args)
    return group === 'wait'
      ? commandWait(env, out, args)
      : group === 'children'
        ? commandChildren(env, out, args)
        : commandCancel(env, out, args)
  }
  if (group === 'profiles') {
    return commandProfiles(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'reparent')
    return commandReparent(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  if (group === 'resume')
    return commandResume(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  if (group === 't3') {
    if (command !== 'connect') {
      out.log(
        'Usage: eight76 t3 connect --url <environment url> --pairing-code <code>'
      )
      return 1
    }
    const args = rest.filter((a): a is string => a !== undefined)
    const url = flagValue(args, '--url')
    const pairingCode = flagValue(args, '--pairing-code')
    if (!url || !pairingCode) {
      out.log(
        'Usage: eight76 t3 connect --url <environment url> --pairing-code <code>'
      )
      return 1
    }
    try {
      const { expiresAt } = await connectT3({
        homeDir: env.homeDir,
        environmentUrl: url,
        pairingCode,
      })
      out.log(
        `Connected to T3 Code at ${url}. The token expires ${new Date(expiresAt * 1000).toISOString()}; T3 cannot refresh it, so pair again then.`
      )
      return 0
    } catch (error) {
      out.log(
        `Could not connect to T3 Code at ${url}: ${error instanceof Error ? error.message : String(error)}`
      )
      return 1
    }
  }
  if (group === 'run') {
    if (command === 'finalize') {
      return commandRunFinalize(
        env,
        out,
        rest.filter((a): a is string => a !== undefined)
      )
    }
    return commandRun(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'delegate') {
    return commandDelegate(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'guidance') {
    return commandGuidance(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'knowledge') {
    return commandKnowledge(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'software') {
    return commandSoftware(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'commits') {
    if (command !== 'record') return usage(out)
    return recordCommitCommand(
      rest.filter((a): a is string => a !== undefined),
      {
        cwd: process.cwd(),
        api: await resolveDelegationApi(env.homeDir),
        print: (line: string) => out.log(line),
      }
    )
  }
  if (group === 'plans') {
    if (command === 'import') {
      return plansImportCommand(
        rest.filter((a): a is string => a !== undefined),
        {
          cwd: process.cwd(),
          homeDir: env.homeDir,
          print: (line: string) => out.log(line),
        }
      )
    }
    if (command === 'export') {
      return plansExportCommand(
        rest.filter((a): a is string => a !== undefined),
        {
          cwd: process.cwd(),
          homeDir: env.homeDir,
          print: (line: string) => out.log(line),
        }
      )
    }
    if (command === 'reconcile') {
      return plansReconcileCommand(
        rest.filter((a): a is string => a !== undefined),
        {
          cwd: process.cwd(),
          homeDir: env.homeDir,
          print: (line: string) => out.log(line),
        }
      )
    }
    return usage(out)
  }
  if (group === 'accounts') {
    const { commandAccounts } = await import('./daemon/accounts-command.js')
    return commandAccounts(
      env,
      out,
      [command, ...rest].filter((v): v is string => typeof v === 'string')
    )
  }
  if (group === 'usage') {
    const { commandUsage } = await import('./daemon/usage-command.js')
    return commandUsage(
      env,
      out,
      [command, ...rest].filter((v): v is string => typeof v === 'string')
    )
  }
  if (group === 'heavy')
    return commandHeavy(
      env,
      out,
      [command, ...rest].filter((arg): arg is string => arg !== undefined)
    )
  if (group === 'release') {
    return commandRelease(
      env,
      out,
      [command, ...rest].filter((arg): arg is string => arg !== undefined)
    )
  }
  if (isOperatorGroup(group)) {
    return commandOperator(
      env,
      out,
      group as string,
      [command, ...rest].filter((arg): arg is string => arg !== undefined)
    )
  }
  if (group === 'deploy') {
    if (command === 'rollback') {
      const stopped = guardDeployRollback(
        [command, ...rest].filter((arg): arg is string => arg !== undefined),
        out
      )
      if (stopped !== null) return stopped
    }
    return commandDeploy(
      env,
      out,
      [command, ...rest].filter((arg): arg is string => arg !== undefined)
    )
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
  // Hooks stay silent; every other command warns once when this build predates
  // the sources.
  if (process.argv[2] !== 'hook') {
    const warning = staleCliBuildWarning()
    if (warning) console.error(warning)
  }
  const out: CliOutput = {
    log: (message: string) => console.log(message),
    error: (message: string) => console.error(message),
  }
  void runCli(process.argv.slice(2), hostEnvironmentFromProcess(), out).then(
    (code) => {
      process.exitCode = code
      // A harness may leave stdin open; hooks must never linger.
      // The edit check keeps its code: 2 blocks the edit.
      if (process.argv[2] === 'hook')
        process.exit(process.argv[3] === 'path-check' ? code : 0)
    },
    (error) => {
      console.error('eight76 failed:', error)
      process.exitCode = 1
    }
  )
}
