import { commandNotAcceptedDetail } from './daemon/command-delivery.js'
import { existsSync, realpathSync } from 'node:fs'
import { hostname } from 'node:os'
import {
  nativeSessionIdFromEnv,
  readState,
} from '@876/projects/agent-session-state'
import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import { withPhaseDeadline } from './daemon/phase-deadline.js'
import type { PreparedLaunchRecipe } from './daemon/launch-recipe.js'
import type { LaunchRexRecipeResult } from './daemon/rex-recipe-launcher.js'
import {
  checkLaunch,
  CONFIRM_TIMEOUT_USAGE,
  confirmLaunch,
  DEFAULT_CONFIRM_TIMEOUT_MS,
  markLaunchFailed,
  parseConfirmTimeout,
  unconfirmedWarning,
  type LaunchConfirmation,
} from './daemon/launch-confirmation.js'
import { commandUsage, helpRequested } from './help.js'
import { busyAccountWarning } from './daemon/account-launch-feedback.js'
import { inspectMcpBuildCurrency } from './api-version.js'
import { findStaleMcpServers, formatStaleMcpServers } from './mcp-processes.js'
import { agentToolsBuildCommand } from './build-currency.js'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { HostEnvironment } from './env.js'
import { discardWorkerPrompt } from './harnesses/worker-prompt-input.js'
import { discoverHarnesses } from './harnesses/index.js'
import {
  probeMcpLoadingAccounts,
  type McpLoadAccount,
} from './integration/mcp-loading.js'
import type { HarnessDetection, HarnessId, HarnessMcpState } from './harness.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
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
  commandWatch,
  resolveCallingExecutionId,
} from './daemon/commands.js'
import { readAccountsConfig } from './daemon/accounts.js'
import {
  findProfileSecrets,
  listLaunchProfileModels,
  readLegacyLaunchProfile,
} from './daemon/import-profiles.js'
import {
  createDaemonClient,
  daemonPaths,
  DELEGATION_START_TIMEOUT_MS,
  ensureDaemon,
  formatLaunchRoute,
  type DelegationStartResult,
  type LaunchAdmission,
} from '@876/projects/agent-daemon'
import { agentTypeForBriefKind } from '@876/projects/agent-types'
import {
  builtInAgentType,
  requestedAgentType,
  launchCheckSettings,
} from './daemon/launch/agent-type.js'
import {
  formatLaunchChecks,
  launchProblems,
  refusedAnswer,
  runLaunchCheck,
  type LaunchCheck,
} from './daemon/launch/check.js'
import { launchCheckDeps } from './daemon/launch/check-deps.js'
import {
  isProjectsApiUnavailable,
  isTerminalDaemonCommandStatus,
  quotaCheckIn,
  agentTypeNameSchema,
  DelegationRejectedError,
  type DelegationRejectReason,
  type ExecutionBoard,
  type FleetStatus,
  type Machine,
} from '@876/projects'
import {
  boardQueueAdmission,
  detectRemoteDaemonHolds,
  evaluateMachineAdmission,
  formatAdmissionHold,
  formatDryRunPreview,
  formatSuggestedMachines,
  normalizeQueuedAdmission,
  resolveDelegateTargetMachine,
  suggestMachinesWithRoom,
} from './daemon/delegate-admission.js'
import { readFleetStatus } from './daemon/fleet-read.js'
import { machineConfig, readMachineId } from './daemon/machine.js'
import {
  DEFAULT_MIN_MEMORY_MB,
  heavyConcurrencyLimit,
  readCapacity,
} from './daemon/queue.js'
import {
  commandRun,
  type DelegateParentSource,
  startCallingSession,
} from './daemon/run-command.js'
import { describeApiError } from './api-error.js'
import { claimContext, claimRefusalLine } from './claim-context.js'
import { commandClaim, commandWaitIssue } from './claim-command.js'
import { commandWaitFleet } from './fleet-wait.js'
import { readHookStdin, runPathCheckHook } from './path-check-hook.js'
import { daemonHeadroom, formatHeadroomLine } from './integration/headroom.js'
import { commandRunFinalize } from './run-finalize.js'
import { readSessionState } from './session-state.js'
import { commandReparent } from './daemon/reparent-command.js'
import { commandResume } from './daemon/resume-command.js'
import { commandRestart } from './daemon/restart-command.js'
import { connectT3 } from './daemon/runtimes/t3-connect.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import { resolveLaunchCapabilities } from './daemon/launch/access.js'
import { findIssueOrchestrators, placeLaunch } from './daemon/independent.js'
import { launchOffline } from './daemon/offline-launch.js'
import { resolveLaunchModel } from './model-catalog.js'
import {
  newOfflineExecutionId,
  probeDelegationOutage,
  projectsRequestDeadline,
  syncOfflineExecutions,
} from './daemon/offline-executions.js'
import { daemonEntryOf } from './daemon/hook.js'
import {
  buildNativeWorkerCommand,
  NativeWorkerAccessError,
} from './native-worker-command.js'
import {
  checkLocalInstallBeforeLaunch,
  PREFLIGHT_ERROR_CODES,
  type PreflightCode,
} from './daemon/preflight.js'
import { commandGuidance } from './guidance-archive.js'
import { commandKnowledge } from './knowledge-sync.js'
import { commandSoftware } from './software-sync.js'
import { commandDocs } from './docs-commands.js'
import { recordCommitCommand } from './commits.js'
import {
  plansCollectionCommand,
  plansExportCommand,
  plansImportCommand,
  plansReconcileCommand,
} from './plans.js'
import { commandFleet } from './daemon/fleet-command.js'
import { commandHeavy, HEAVY_USAGE } from './heavy.js'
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

/** Launch profiles whose model the AI catalog no longer lists for their harness. */
async function findProfileModelProblems(
  env: HostEnvironment
): Promise<{ name: string; error: string }[]> {
  const profiles = await listLaunchProfileModels(env)
  if (!profiles.length) return []
  const api = await resolveDelegationApi(env.homeDir).catch(() => null)
  if (!api) return []
  const problems: { name: string; error: string }[] = []
  for (const profile of profiles) {
    const result = await resolveLaunchModel(env.homeDir, api, profile)
    if (!result.ok) problems.push({ name: profile.name, error: result.error })
  }
  return problems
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
  const profileModelProblems = [
    ...(await findProfileSecrets(env)),
    ...(await findProfileModelProblems(env)),
  ]
  const hasProblems =
    problems.length > 0 ||
    profileModelProblems.length > 0 ||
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
          profileModelProblems,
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
  for (const problem of profileModelProblems)
    out.log(
      `Launch profile ${problem.name}: ${problem.error} [ACTION] (edit ~/.876/profiles.json or use a family alias)`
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
    'Usage: eight76 <login|connect|setup|doctor|hook|mcp|daemon|fleet|heavy|claim|wait|children|reparent|cancel|accounts|models|recipe|delegate|handoff|run|usage|resume|restart|t3|guidance|knowledge|software|docs|commits|plans|release|deploy|check|routing|policy|repos|projects|labels|catalog|executions>'
  )
  out.log('       eight76 connect [--url <origin>] [--device]')
  out.log('       eight76 login --org <id> [--project <key>] [--url <origin>]')
  out.log(
    '       eight76 offline sync [<localExecutionId> --parent <executionId>]'
  )
  out.log('       eight76 mcp <discover|status|doctor|sync|ensure>')
  out.log(
    '       eight76 docs <list|search|reference|errors|coverage|check> [--project <key>] [--json]'
  )
  out.log(
    '       eight76 daemon <run|start|stop|restart|status|install|uninstall>'
  )
  for (const line of HEAVY_USAGE) out.log(line)
  out.log(
    '       eight76 wait <executionId> | --any | --issue <key> | --fleet [--on claim|execution|account|machine] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]'
  )
  out.log(
    '       eight76 wait --any --parent <id> --since now [--timeout <ms>] [--json]'
  )
  out.log(
    '       eight76 watch [--parent <id>] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]'
  )
  out.log(
    '       eight76 claim --fingerprint-from <command|test id|error text> --title <text> --finding <owned-defect|operational|unverified> [--scope <glob>…] [--evidence <text>] [--project <key>] [--join] [--json]'
  )
  out.log('       eight76 children [--parent <id>] [--json]')
  out.log(
    '       eight76 reparent <executionId> (--parent <id> | --root) [--json]'
  )
  out.log('       eight76 cancel <executionId> [--reason <text>]')
  out.log('       eight76 restart --execution <id> [--reason <text>] [--json]')
  out.log('       eight76 accounts <list|add|map|detect|set-window>')
  out.log(
    '       eight76 accounts keepalive <account> [--enable|--disable] [--policy after-reset|schedule|before-work] [--model <m>] [--effort <e>] [--at HH:MM ...] [--json]'
  )
  out.log('       eight76 keepalive status [--json]')
  out.log(
    '       eight76 t3 connect --url <environment url> --pairing-code <code>'
  )
  out.log(`       ${DELEGATE_USAGE}`)
  for (const line of MORE_USAGE) out.log(line)
  out.log(
    '       eight76 run --name <name> [--model <m>] [--effort <e>] [--harness <h>] [--account <a>] [--title <text>] [--cwd <dir>] [--worktree] [--brief <id>] [--issue <key>] [--type <type>] [--grant <cap,cap>] [--allow-open-decisions] [--join] [--report <path>] [--parent <id>] [--max-runtime <ms>] [--attach] [--json] -- [prompt args]'
  )
  out.log(
    '       eight76 run finalize [--run <id>] [--pr <url>] [--plan <folder>] [--remove-plan-folder] [--dry-run]'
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
    '       plans list --project <id|key>   List Plan IDs, slugs, titles and status'
  )
  out.log(
    '       plans pull --project <id|key> [--status open|all] [--into plans/] [--force]'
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

const DELEGATE_USAGE =
  'eight76 delegate [<harness>] --task <text>|--brief <id> [--issue <key>] [--parent <id>] [--machine <label|id> | --on <label|id>] [--runtime rex|t3] [--dry-run] [--type <type>] [--grant <cap,cap>] [--harness <harness>] [--model <model>] [--effort <effort>] [--access standard|trusted] [--account <name>] [--profile <name>] [--cwd <dir>] [--worktree [<branch>] [--base <ref>] [--plan-folder plans/<name>]] [--scope <glob>…] [--forbid <glob>…] [--after <id>…] [--allow-open-decisions] [--join] [--max-runtime <ms>] [--max-wait <duration>] [--confirm-timeout <duration>] [--no-confirm] [--wait [--timeout <ms>]] [--install | --no-install] [--fix] [--again] [--ignore-usage] [--usage] [--json]'

/** Commands `usage` describes nowhere else. */
const MORE_USAGE = [
  '       eight76 setup [--dry-run] [--yes|-y | --harness <id> ...] [--local [--repo <path>]]',
  '       eight76 doctor [--json]',
  '       eight76 hook <event> [--harness <id>]',
  '       eight76 recipe --brief <id> [--harness <name>] [--model <model>] [--account <name>] [--cwd <dir>] [--after <id>] [--runtime rex|t3]',
  '       eight76 handoff <create|list|show|key|revoke|close>',
  '       eight76 executions show <executionId> [--json]',
  '       eight76 models [--harness <h>] [--refresh] [--json]',
  '       eight76 usage [snapshot [--local|--refresh] [--json]] | check|classify|show --harness <h> --account <a> --model <m>',
  '       eight76 resume <executionId> [--print]',
  '       eight76 fleet status [--local] [--json]',
]

const REMOTE_DISPATCH_WAIT_MS = 15_000
const REMOTE_POLL_DELAYS_MS = [25, 100, 250] as const

type ParsedDelegateArgs = {
  help?: boolean
  task?: string
  brief?: string
  issue?: string
  parent?: string
  machine?: string
  /** The agent type name; the API resolves it. */
  type?: string
  grants?: string[]
  profile?: string
  harness?: string
  account?: string
  model?: string
  effort?: string
  access?: 'standard' | 'trusted'
  cwd: string
  worktree: boolean
  worktreeSetup?: { branch?: string; base?: string; planFolder?: string }
  scopePaths: string[]
  forbiddenPaths: string[]
  after: string[]
  allowOpenDecisions: boolean
  join: boolean
  maxRuntimeMs?: number
  wait: boolean
  maxWaitRaw?: string
  maxWaitMs?: number
  timeoutMs: number
  inactivityRaw?: string
  confirmTimeoutMs: number
  /** Install packages first (`--install`) or never (`--no-install`); else the setting decides. */
  install?: boolean
  /** Include the fleet usage detail in the result; otherwise only a short warning. */
  usage: boolean
  json: boolean
  dryRun: boolean
  /** Repair what the launch check can repair, then launch. */
  fix: boolean
  /** Start another attempt on a Brief that already has a live worker. */
  again: boolean
  /** Launch although the account's usage window is nearly used. */
  ignoreUsage: boolean
}

function parseDelegateArgs(
  args: string[]
):
  | { ok: true; value: ParsedDelegateArgs }
  | { ok: false; error: string; code: number; json: boolean } {
  const json = args.includes('--json')
  if (args.includes('--help') || args.includes('-h')) {
    return {
      ok: true,
      value: {
        help: true,
        cwd: process.cwd(),
        worktree: false,
        scopePaths: [],
        forbiddenPaths: [],
        after: [],
        allowOpenDecisions: false,
        join: false,
        wait: false,
        timeoutMs: 600000,
        confirmTimeoutMs: DEFAULT_CONFIRM_TIMEOUT_MS,
        usage: false,
        json,
        dryRun: false,
        fix: false,
        again: false,
        ignoreUsage: false,
      },
    }
  }

  let task: string | undefined
  let brief: string | undefined
  let issue: string | undefined
  let parent: string | undefined
  let machine: string | undefined
  let type: string | undefined
  let grants: string[] | undefined
  let profile: string | undefined
  let harness: string | undefined
  let account: string | undefined
  let model: string | undefined
  let effort: string | undefined
  let access: ParsedDelegateArgs['access']
  let cwd = process.cwd()
  let worktree = false
  const worktreeSetup: NonNullable<ParsedDelegateArgs['worktreeSetup']> = {}
  const scopePaths: string[] = []
  const forbiddenPaths: string[] = []
  const after: string[] = []
  let allowOpenDecisions = false
  let join = false
  let maxRuntimeMs: number | undefined
  let wait = false
  let maxWaitRaw: string | undefined
  let maxWaitMs: number | undefined
  let timeoutMs = 600000
  let inactivityRaw: string | undefined
  let confirmTimeoutMs = DEFAULT_CONFIRM_TIMEOUT_MS
  let noConfirm = false
  let install: boolean | undefined
  let withUsage = false
  let dryRun = false
  let fix = false
  let again = false
  let ignoreUsage = false

  const fail = (error: string, code = 2) =>
    ({ ok: false, error, code, json }) as const

  const takeValue = (index: number): string | null => {
    const next = args[index + 1]
    if (next === undefined || next.startsWith('--')) return null
    return next
  }

  const positionalHarness = launchHarnessId(args[0] ?? '')
  harness = positionalHarness
  for (let i = positionalHarness ? 1 : 0; i < args.length; i++) {
    const arg = args[i]!
    switch (arg) {
      case '--task': {
        const value = takeValue(i)
        if (!value) return fail('--task needs a value.')
        task = value
        i++
        break
      }
      case '--brief': {
        const value = takeValue(i)
        if (!value) return fail('--brief needs a value.')
        brief = value
        i++
        break
      }
      case '--issue': {
        const value = takeValue(i)?.trim()
        if (!value) return fail('--issue needs an Issue key or ID.')
        issue = value
        i++
        break
      }
      case '--parent': {
        const value = takeValue(i)?.trim()
        if (!value) return fail('--parent needs an Execution ID.')
        parent = value
        i++
        break
      }
      case '--machine':
      case '--on': {
        const value = takeValue(i)?.trim()
        if (!value) return fail(`${arg} needs a machine label or ID.`)
        if (machine && machine !== value)
          return fail('Choose only one target machine.')
        machine = value
        i++
        break
      }
      case '--type': {
        const value = takeValue(i)
        const parsedType = agentTypeNameSchema.safeParse(value)
        if (!value || !parsedType.success) return fail('Invalid --type.')
        type = parsedType.data
        i++
        break
      }
      case '--grant': {
        const value = takeValue(i)
        const parsedGrants = value
          ?.split(',')
          .map((capability) => capability.trim())
        if (
          !parsedGrants?.length ||
          parsedGrants.some(
            (capability) => !capability || capability.startsWith('--')
          )
        ) {
          return fail('--grant needs a comma-separated list of capabilities.')
        }
        grants = parsedGrants
        i++
        break
      }
      case '--profile': {
        const value = takeValue(i)?.trim()
        if (!value) return fail('--profile needs a name.')
        profile = value
        i++
        break
      }
      case '--harness': {
        const value = takeValue(i)
        if (!value) return fail('--harness needs a value.')
        harness = launchHarnessId(value) ?? value
        if (positionalHarness && harness !== positionalHarness)
          return fail(`Unknown option for delegate: --harness ${value}.`)
        i++
        break
      }
      case '--account': {
        const value = takeValue(i)?.trim()
        if (!value) return fail('--account needs a value.')
        account = value
        i++
        break
      }
      case '--model': {
        const value = takeValue(i)
        if (!value) return fail('--model needs a value.')
        model = value
        i++
        break
      }
      case '--effort': {
        const value = takeValue(i)
        if (!value) return fail('--effort needs a value.')
        effort = value
        i++
        break
      }
      case '--access': {
        const value = takeValue(i)
        if (value !== 'standard' && value !== 'trusted')
          return fail('--access takes standard or trusted.')
        access = value
        i++
        break
      }
      case '--cwd': {
        const value = takeValue(i)
        if (!value) return fail('--cwd needs a directory path.')
        cwd = value
        i++
        break
      }
      case '--scope': {
        const value = takeValue(i)
        if (!value) return fail('--scope needs a path glob.')
        scopePaths.push(value)
        i++
        break
      }
      case '--forbid': {
        const value = takeValue(i)
        if (!value) return fail('--forbid needs a path glob.')
        forbiddenPaths.push(value)
        i++
        break
      }
      case '--after': {
        const value = takeValue(i)?.trim()
        if (!value)
          return fail('--after needs an Execution ID for each occurrence.')
        after.push(value)
        i++
        break
      }
      case '--max-runtime': {
        const value = takeValue(i)
        const parsed = value ? Number(value) : NaN
        if (!value || !Number.isInteger(parsed) || parsed <= 0)
          return fail('--max-runtime needs a positive number of milliseconds.')
        maxRuntimeMs = parsed
        i++
        break
      }
      case '--max-wait': {
        const value = takeValue(i)
        const parsed = value ? parseWaitDuration(value) : null
        if (!value || parsed === null) {
          return fail(
            '--max-wait needs a duration such as 90s, 20m or 2h (at most 24h).'
          )
        }
        maxWaitRaw = value
        maxWaitMs = parsed
        i++
        break
      }
      case '--timeout': {
        const value = takeValue(i)
        const parsed = value ? Number(value) : NaN
        if (!value || !Number.isInteger(parsed) || parsed <= 0)
          return fail('--timeout needs a positive number of milliseconds.')
        timeoutMs = parsed
        i++
        break
      }
      case '--inactivity-timeout':
      case '--stall-timeout': {
        const value = takeValue(i)
        if (!value) return fail(`${arg} needs a value.`)
        inactivityRaw = value
        i++
        break
      }
      case '--confirm-timeout': {
        const parsed = parseConfirmTimeout(takeValue(i))
        if (parsed === null) return fail(CONFIRM_TIMEOUT_USAGE)
        confirmTimeoutMs = parsed
        i++
        break
      }
      case '--worktree': {
        worktree = true
        const branch = takeValue(i)
        if (branch) {
          if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,179}$/.test(branch))
            return fail('--worktree needs a Git branch name.')
          worktreeSetup.branch = branch
          i++
        }
        break
      }
      case '--base':
      case '--plan-folder': {
        const value = takeValue(i)
        if (arg === '--base') {
          if (!value || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,179}$/.test(value))
            return fail('--base needs a local Git ref or commit.')
          worktreeSetup.base = value
        } else {
          if (!value || !/^plans\/[A-Za-z0-9][A-Za-z0-9_-]{0,173}$/.test(value))
            return fail('--plan-folder needs a path like plans/my-plan.')
          worktreeSetup.planFolder = value
        }
        i++
        break
      }
      case '--no-confirm':
        noConfirm = true
        break
      case '--allow-open-decisions':
        allowOpenDecisions = true
        break
      case '--join':
        join = true
        break
      case '--wait':
        wait = true
        break
      case '--install':
        install = true
        break
      case '--no-install':
        install = false
        break
      case '--json':
        break
      case '--usage':
        withUsage = true
        break
      case '--dry-run':
        dryRun = true
        break
      case '--fix':
        fix = true
        break
      case '--again':
        again = true
        break
      case '--ignore-usage':
        ignoreUsage = true
        break
      default:
        return fail(`Unknown option for delegate: ${arg}.`)
    }
  }

  if (!worktree && (worktreeSetup.base || worktreeSetup.planFolder))
    return fail('--base and --plan-folder require --worktree.')

  if (!task && !brief) {
    return fail(`Usage: ${DELEGATE_USAGE}`)
  }

  return {
    ok: true,
    value: {
      task,
      brief,
      issue,
      parent,
      machine,
      type,
      grants,
      profile,
      harness,
      account,
      model,
      effort,
      ...(access ? { access } : {}),
      cwd,
      worktree,
      ...(Object.keys(worktreeSetup).length ? { worktreeSetup } : {}),
      scopePaths,
      forbiddenPaths,
      after,
      allowOpenDecisions,
      join,
      maxRuntimeMs,
      wait,
      maxWaitRaw,
      maxWaitMs,
      timeoutMs,
      inactivityRaw,
      confirmTimeoutMs: noConfirm ? 0 : confirmTimeoutMs,
      ...(install !== undefined ? { install } : {}),
      usage: withUsage,
      json,
      dryRun,
      fix,
      again,
      ignoreUsage,
    },
  }
}

function failDelegate(
  out: CliOutput,
  json: boolean,
  message: string,
  code: number,
  extra: {
    errorCode?: string
    quota?: ReturnType<typeof quotaCheckIn>
    /** Print the whole quota reading, not only the low-quota warning. */
    usage?: boolean
    admission?: LaunchAdmission
  } = {}
): number {
  const quotaWarning = extra.quota ? lowQuotaWarning(extra.quota) : null
  const formatted = extra.errorCode
    ? `Error [${extra.errorCode}]: ${message}`
    : message
  if (json) {
    out.log(
      JSON.stringify(
        {
          ok: false,
          state: 'refused',
          executionId: null,
          reason: message,
          checks: [],
          ...(extra.errorCode ? { code: extra.errorCode } : {}),
          error: message,
          ...(extra.admission ? { admission: extra.admission } : {}),
          ...(extra.quota && extra.usage ? { quota: extra.quota } : {}),
          ...(quotaWarning ? { warnings: [quotaWarning] } : {}),
        },
        null,
        2
      )
    )
    emitCliError(out, formatted)
  } else {
    out.log(formatted)
    if (extra.quota) out.log(extra.quota.text)
  }
  return code
}

/**
 * A launch the check refused: every problem at once, each with its fix.
 * Nothing was created, so nothing is left behind.
 */
function refuseLaunch(
  out: CliOutput,
  json: boolean,
  checks: LaunchCheck[]
): number {
  const answer = refusedAnswer(checks)
  const problems = launchProblems(checks)
  const lines = [
    `Refused: ${problems.length === 1 ? 'one problem stops' : `${problems.length} problems stop`} this launch. Nothing was started.`,
    ...formatLaunchChecks(checks),
  ]
  if (json) {
    out.log(JSON.stringify({ ...answer, error: answer.reason }, null, 2))
    emitCliError(out, lines.join('\n'))
  } else for (const line of lines) out.log(line)
  return 1
}

/** One line naming the accounts under ten percent, or null. */
function lowQuotaWarning(
  quota: ReturnType<typeof quotaCheckIn>
): string | null {
  const labels = quota.accounts
    .filter((account) => quota.underTenPercent.includes(account.accountRef))
    .map((account) => account.label)
  return labels.length
    ? `Low quota on ${labels.join(', ')}; launching anyway.`
    : null
}

function realpathSafe(path: string): string {
  if (!path) return path
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/**
 * PROJ-220: `eight76 delegate` never fails silently. Any thrown error, and any
 * non-zero exit that printed nothing, becomes an error line (stderr as well in
 * --json mode) with a non-zero exit.
 */
export function commandDelegate(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  return args.includes('--json')
    ? withOneJsonDocument(out, (single) =>
        delegateNeverSilent(env, single, args)
      )
    : delegateNeverSilent(env, out, args)
}

async function delegateNeverSilent(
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
    if (json) {
      tracked.log(JSON.stringify({ ok: false, error: message }, null, 2))
    } else {
      tracked.log(message)
    }
    emitCliError(out, message)
    return 1
  }
  if (code !== 0 && !errored && !logged.length) {
    const message =
      'Error: eight76 delegate failed and reported no reason. Nothing was started; check eight76 daemon status and retry.'
    if (json) {
      out.log(JSON.stringify({ ok: false, error: message }, null, 2))
    } else {
      out.log(message)
    }
    emitCliError(out, message)
  } else if (code !== 0 && json && !errored) {
    emitCliError(out, logged.at(-1) ?? 'Error: eight76 delegate failed.')
  } else if (code === 0 && !logged.length) {
    const message =
      'Error: eight76 delegate produced no result, so no worker was started.'
    if (json) {
      out.log(JSON.stringify({ ok: false, error: message }, null, 2))
    } else {
      out.log(message)
    }
    emitCliError(out, message)
    return 1
  }
  return code
}

/**
 * The launch result `eight76 delegate` prints: what a caller acts on. The
 * fleet usage readings and checks behind the recipe come only with --usage; a
 * failed quota check is a one-line warning.
 */
export function delegateLaunchResult(
  recipe: PreparedLaunchRecipe,
  started: Pick<
    LaunchRexRecipeResult,
    'blockRef' | 'pid' | 'machineId' | 'bindingRecorded'
  >,
  usage: boolean,
  checks: LaunchCheck[] = []
) {
  const quota = recipe.checks.find(
    (check) => check.name === 'quota' && !check.ok
  )?.message
  return {
    ok: true,
    state: 'started' as const,
    executionId: recipe.executionId,
    reason: null,
    checks,
    label: recipe.label,
    machine: recipe.machine,
    machineId: started.machineId,
    route: recipe.route,
    cwd: recipe.cwd,
    ...(recipe.after.length ? { after: recipe.after } : {}),
    blockRef: started.blockRef,
    pid: started.pid,
    bindingPending: !started.bindingRecorded,
    warnings: [
      ...recipe.warnings,
      ...(quota && !recipe.warnings.includes(quota) ? [quota] : []),
    ],
    ...(usage
      ? { usage: { checks: recipe.checks, advice: recipe.advice } }
      : {}),
  }
}

/**
 * Runs a command whose stdout must be one JSON document: only the last JSON
 * document it logs is printed, and any other line goes to stderr.
 */
export async function withOneJsonDocument(
  out: CliOutput,
  run: (out: CliOutput) => Promise<number>
): Promise<number> {
  const lines: string[] = []
  const toStderr = (message: string) =>
    out.error ? out.error(message) : console.error(message)
  const code = await run({
    log: (message) => lines.push(message),
    error: toStderr,
  })
  const isDocument = (line: string) => {
    try {
      JSON.parse(line)
      return true
    } catch {
      return false
    }
  }
  const last = lines.map(isDocument).lastIndexOf(true)
  if (last < 0) {
    for (const line of lines) out.log(line)
    return code
  }
  lines.forEach((line, index) => {
    if (index === last) out.log(line)
    else if (!isDocument(line)) toStderr(line)
  })
  return code
}

function commandRecipe(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  launch = false
): Promise<number> {
  return withOneJsonDocument(out, (single) =>
    commandRecipeInner(env, single, args, launch)
  )
}

async function commandRecipeInner(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  launch = false
): Promise<number> {
  const runtimeIndex = args.indexOf('--runtime')
  const runtime = runtimeIndex < 0 ? 'rex' : args[runtimeIndex + 1]
  if (runtime !== 'rex' && runtime !== 't3')
    return failDelegate(
      out,
      true,
      runtime === undefined
        ? '--runtime needs a value.'
        : `Unknown option for delegate: --runtime ${runtime}.`,
      2
    )
  const parsed = parseDelegateArgs(
    args.filter(
      (_arg, index) =>
        runtimeIndex < 0 ||
        (index !== runtimeIndex && index !== runtimeIndex + 1)
    )
  )
  if (!parsed.ok) return failDelegate(out, true, parsed.error, parsed.code)
  const options = parsed.value
  if (options.help) {
    out.log(
      'Usage: eight76 recipe --brief <id> [--harness <name>] [--model <model>] [--account <name>] [--cwd <dir>] [--after <id>] [--runtime rex|t3]'
    )
    return 0
  }
  // Ends the execution once one exists, whatever refuses the launch after it.
  let endRefused: ((detail: string) => Promise<void>) | null = null
  try {
    if (options.access === 'standard')
      throw new DelegationRejectedError(
        'invalid-config',
        'Launch recipes require full worker access.'
      )
    if (options.dryRun)
      throw new DelegationRejectedError(
        'invalid-config',
        'Use eight76 delegate --dry-run for the admission preview.'
      )
    if (options.machine) {
      const { machineConfig, machineId } = await import('./daemon/machine.js')
      const [machine, id] = await Promise.all([
        machineConfig(env.homeDir),
        machineId(env.homeDir),
      ])
      if (options.machine !== machine.label && options.machine !== id)
        throw new DelegationRejectedError(
          'invalid-config',
          'Request the recipe on the target machine.'
        )
    }
    const selectedProfile = options.profile
      ? await readLegacyLaunchProfile(env, options.profile)
      : undefined
    if (selectedProfile && !selectedProfile.ok)
      throw new DelegationRejectedError('invalid-config', selectedProfile.error)
    const preset = selectedProfile?.profile
    const harness =
      options.harness ??
      (preset && (launchHarnessId(preset.harness) ?? preset.harness))
    const requestedModel = options.model ?? preset?.model
    const api = await resolveDelegationApi(env.homeDir)
    if (!api)
      throw new DelegationRejectedError(
        'invalid-credentials',
        'Projects credentials unavailable. Run eight76 login.'
      )
    const { buildLaunchRecipe, resolveRecipeModel } =
      await import('./daemon/launch-recipe.js')
    const resolved =
      requestedModel || harness
        ? await resolveRecipeModel(api, env.homeDir, harness, requestedModel)
        : undefined
    const resolvedHarness = harness ?? resolved?.harness
    const model = resolved?.omitModelFlag
      ? undefined
      : (resolved?.id ?? requestedModel)
    // The calling session; a conversation that names itself but has no
    // record yet gets its own.
    const recipeCaller = async (): Promise<string | null> => {
      const known = await resolveCallingExecutionId(env.homeDir)
      if (known) return known
      const opened = await startCallingSession(api, {
        brief: options.brief,
        issue: options.issue,
        cwd: options.cwd,
        title: options.task ?? 'Orchestrator',
      })
      if ('outage' in opened)
        throw new DelegationRejectedError('invalid-config', opened.outage)
      return opened.executionId
    }
    const recipeType = await requestedAgentType(
      api.projects,
      api.organizationId,
      options.type
    )
    if (!recipeType.ok)
      throw new DelegationRejectedError('invalid-config', recipeType.error)
    const placement = await placeLaunch({
      type: recipeType.type,
      parent: options.parent,
      callerId: options.parent ? null : await recipeCaller(),
      brief: options.brief,
      issue: options.issue,
      issueOrchestrators: () =>
        findIssueOrchestrators(api, options, projectsRequestDeadline()),
    })
    if (placement.kind === 'outage')
      throw new DelegationRejectedError('invalid-config', placement.message)
    const recipeTarget = {
      ...(resolvedHarness ? { harness: resolvedHarness } : {}),
      ...((options.account ?? preset?.account)
        ? { account: options.account ?? preset?.account }
        : {}),
      ...(model ? { model } : {}),
    }
    const recipeSettings = await launchCheckSettings(
      api.projects,
      api.organizationId
    )
    const recipeChecks = await runLaunchCheck(
      {
        cwd: options.cwd,
        machine: { local: true, label: 'this machine' },
        type: recipeType.type,
        packages: {
          setting: recipeSettings.packageInstall,
          ...(options.install !== undefined ? { flag: options.install } : {}),
        },
        ...recipeTarget,
        ...(options.brief ? { brief: options.brief } : {}),
        ...(options.issue ? { issue: options.issue } : {}),
        join: options.join,
        again: options.again,
        ignoreUsage: options.ignoreUsage,
        ...(placement.kind === 'parent' && placement.parentExecutionId
          ? {
              queue: {
                parentExecutionId: placement.parentExecutionId,
                limit: recipeSettings.maxQueuedLaunches,
              },
            }
          : {}),
        fix: options.fix,
      },
      {
        ...launchCheckDeps({
          api,
          env,
          cwd: options.cwd,
          target: recipeTarget,
        }),
        ...(placement.kind === 'refused'
          ? {
              placement: async () => ({
                ok: false as const,
                message: placement.message,
                candidates: placement.candidates ?? [],
              }),
            }
          : {}),
      }
    )
    if (launchProblems(recipeChecks).length) {
      const answer = refusedAnswer(recipeChecks)
      out.log(
        JSON.stringify(
          { ...answer, kind: 'launch-refused', error: answer.reason },
          null,
          2
        )
      )
      emitCliError(
        out,
        ['Nothing was started.', ...formatLaunchChecks(recipeChecks)].join('\n')
      )
      return 1
    }
    if (placement.kind === 'refused')
      throw new DelegationRejectedError('invalid-config', placement.message)
    const independent = placement.kind === 'independent'
    // For an orchestrator this is only who launched it, and there may be nobody.
    const callerId =
      placement.kind === 'independent'
        ? placement.launchedBy
        : placement.parentExecutionId
    // An independent launch takes none of the caller's ceiling; the API
    // refuses it to a delegated worker token.
    const authority =
      callerId && !independent
        ? await resolveLaunchCapabilities(
            api,
            callerId,
            recipeType.type.authority === 'orchestrator',
            options.grants
          )
        : {}
    if (authority.error)
      throw new DelegationRejectedError('unauthorized', authority.error)
    const created = await api.projects.delivery.delegations.create(
      api.organizationId,
      {
        ...(callerId
          ? { parentExecutionId: authority.parentExecutionId ?? callerId }
          : {}),
        ...(independent ? { independent: true } : {}),
        // With a Brief, the task text is this launch's own instructions.
        ...(options.brief
          ? { briefId: options.brief, continuationNote: options.task }
          : { task: options.task }),
        ...(options.type ? { role: options.type } : {}),
        issue: options.issue,
        target: {
          harness:
            resolvedHarness ??
            ((options.account ?? preset?.account)
              ? undefined
              : resolved?.harness),
          model,
          effort: options.effort ?? preset?.effort,
          account: options.account ?? preset?.account,
        },
        after: options.after,
        scopePaths: options.scopePaths,
        forbiddenPaths: options.forbiddenPaths,
        allowOpenDecisions: options.allowOpenDecisions,
        ...(options.join ? { join: true } : {}),
        ...(options.brief || options.issue
          ? await claimContext(env.homeDir, options.cwd)
          : {}),
      }
    )
    if (created.error)
      throw /forbidden|unauthori[sz]ed|permission/i.test(
        created.error.code ?? ''
      )
        ? new DelegationRejectedError('unauthorized', created.error.message)
        : new Error(created.error.message)
    endRefused = (detail) =>
      markLaunchFailed(api, created.data.executionId, null, detail)
    const recipe = await buildLaunchRecipe({
      api,
      executionId: created.data.executionId,
      host: env,
      cwd: options.cwd,
      runtime,
      worktree: options.worktree,
      worktreeSetup: options.worktreeSetup,
      maxRuntimeMs: options.maxRuntimeMs,
      grants: options.grants,
      capabilities: authority.capabilities,
      ...(options.install !== undefined ? { install: options.install } : {}),
    }).catch(async (error: unknown) => {
      // Recorded here with its class; the outer catch must not write it again.
      endRefused = null
      const detail = error instanceof Error ? error.message : String(error)
      await api.projects.delivery.delegation
        .runtimeUpdate(api.organizationId, created.data.executionId, {
          runtimeStatus: 'startup_failed',
          endReason: 'startup-failed',
          endDetail: `Recipe preflight failed: ${detail}`.slice(0, 900),
          endClass: 'crash',
        })
        .catch(() => undefined)
      throw error
    })
    if (
      selectedProfile?.warning &&
      !recipe.warnings.includes(selectedProfile.warning)
    )
      recipe.warnings.push(selectedProfile.warning)
    // What the launch says about where it sits, beside the recipe's own warnings.
    const notes =
      placement.kind === 'parent' && placement.source === 'issue-orchestrator'
        ? [
            `No calling session was found; this launch runs under ${placement.parentExecutionId}, the live orchestrator on its Issue.`,
          ]
        : []
    const launchedBy =
      independent && callerId ? { launchedBy: { id: callerId } } : {}
    if (!launch) {
      out.log(
        JSON.stringify(
          {
            ...recipe,
            warnings: [...notes, ...recipe.warnings],
            ...launchedBy,
            state: 'prepared',
          },
          null,
          2
        )
      )
      return 0
    }
    const { unlink } = await import('node:fs/promises')
    const refuse = async (message: string) => {
      await unlink(recipe.envFile).catch(() => undefined)
      await discardWorkerPrompt(recipe.command)
      await api.projects.delivery.delegation
        .runtimeUpdate(api.organizationId, recipe.executionId, {
          runtimeStatus: 'startup_failed',
          endReason: 'startup-failed',
          endDetail: message,
          endClass: 'crash',
        })
        .catch(() => undefined)
      return failRecipe(out, 'runtime-not-launchable', message)
    }
    switch (recipe.runtime) {
      case 'rex': {
        const { launchRexRecipe } =
          await import('./daemon/rex-recipe-launcher.js')
        const started = await launchRexRecipe({
          projects: api.projects,
          organizationId: api.organizationId,
          homeDir: env.homeDir,
          executionId: recipe.executionId,
          label: recipe.label,
          cwd: recipe.cwd,
          command: recipe.command,
          envFile: recipe.envFile,
          after: recipe.after,
        })
        const check = await checkLaunch({
          api,
          executionId: recipe.executionId,
          local: true,
          timeoutMs: options.confirmTimeoutMs,
        })
        if (check.status === 'failed') {
          out.log(
            JSON.stringify(
              {
                ok: false,
                executionId: recipe.executionId,
                state: 'refused',
                error: check.reason,
              },
              null,
              2
            )
          )
          emitCliError(out, check.reason)
          return 1
        }
        if (check.status === 'unconfirmed')
          recipe.warnings.push(
            unconfirmedWarning(recipe.executionId, check.waitedMs)
          )
        const result = delegateLaunchResult(
          recipe,
          started,
          options.usage,
          recipeChecks
        )
        out.log(
          JSON.stringify(
            {
              ...result,
              warnings: [...notes, ...result.warnings],
              ...launchedBy,
            },
            null,
            2
          )
        )
        return 0
      }
      case 't3':
        return refuse('T3 recipes run in T3: open the recipe there.')
      default: {
        const unreachable: never = recipe.runtime
        throw new Error(`Unhandled recipe runtime: ${String(unreachable)}`)
      }
    }
  } catch (error) {
    await endRefused?.(error instanceof Error ? error.message : String(error))
    const { RexLaunchError } = await import('./runtimes/rex-runner.js')
    const { LaunchRecipeError } = await import('./daemon/launch-recipe.js')
    if (error instanceof RexLaunchError)
      return failRecipe(out, error.kind, error.hint)
    if (error instanceof LaunchRecipeError)
      return failRecipe(out, error.code, error.message, error.reason)
    if (error instanceof DelegationRejectedError)
      return failRecipe(out, error.reason, error.message, error.reason)
    return failRecipe(
      out,
      'recipe-failed',
      error instanceof Error ? error.message : String(error)
    )
  }
}

/** Prints the one JSON error document on stdout; the message also goes to stderr for people reading a terminal. */
function failRecipe(
  out: CliOutput,
  kind: string,
  error: string,
  reason?: DelegationRejectReason
): number {
  out.log(
    JSON.stringify(
      {
        ok: false,
        state: 'refused',
        executionId: null,
        kind,
        error,
        ...(reason ? { reason } : {}),
        checks: [],
      },
      null,
      2
    )
  )
  emitCliError(out, error)
  return 1
}

async function commandDelegateInner(
  env: HostEnvironment,
  out: CliOutput,
  args: string[]
): Promise<number> {
  const parsedArgs = parseDelegateArgs(args)
  if (!parsedArgs.ok) {
    return failDelegate(out, parsedArgs.json, parsedArgs.error, parsedArgs.code)
  }
  if (parsedArgs.value.help) {
    out.log(`Usage: ${DELEGATE_USAGE}`)
    return 0
  }
  const selectedProfile = parsedArgs.value.profile
    ? await readLegacyLaunchProfile(env, parsedArgs.value.profile)
    : undefined
  if (selectedProfile && !selectedProfile.ok) {
    return failDelegate(out, parsedArgs.value.json, selectedProfile.error, 2)
  }
  const preset = selectedProfile?.profile
  const {
    task,
    brief,
    issue,
    parent,
    machine: requestedMachine,
    type,
    grants,
    account = preset?.account,
    model: requestedModel = preset?.model,
    effort = preset?.effort,
    access,
    cwd,
    worktree,
    worktreeSetup,
    scopePaths,
    forbiddenPaths,
    after,
    allowOpenDecisions,
    join,
    maxRuntimeMs,
    wait,
    maxWaitRaw,
    maxWaitMs,
    timeoutMs,
    inactivityRaw,
    confirmTimeoutMs,
    install,
    usage: withUsage,
    json,
    dryRun,
    fix,
    again,
    ignoreUsage,
  } = parsedArgs.value
  let harness =
    parsedArgs.value.harness ??
    (preset && (launchHarnessId(preset.harness) ?? preset.harness))

  const api = await withPhaseDeadline('reading saved credentials', () =>
    resolveDelegationApi(env.homeDir)
  )
  if (!api) {
    return failDelegate(
      out,
      json,
      'No credentials: run eight76 login or connect first.',
      1
    )
  }
  const launchType = await withPhaseDeadline('reading agent types', () =>
    requestedAgentType(api.projects, api.organizationId, type)
  )
  if (!launchType.ok) return failDelegate(out, json, launchType.error, 2)
  const orchestratorType = launchType.type.authority === 'orchestrator'

  // Warnings about the launch and where the parent came from; both reach the output.
  const launchNotes: string[] = []
  if (selectedProfile?.warning) launchNotes.push(selectedProfile.warning)
  const resolvedModel = await resolveLaunchModel(env.homeDir, api, {
    harness,
    model: requestedModel,
  })
  if (!resolvedModel.ok) return failDelegate(out, json, resolvedModel.error, 2)
  if (resolvedModel.harness && !parsedArgs.value.harness && !preset?.harness)
    harness = resolvedModel.harness
  const model =
    requestedModel && !resolvedModel.omitModelFlag
      ? resolvedModel.model
      : undefined
  if (resolvedModel.warning) launchNotes.push(resolvedModel.warning)
  if (resolvedModel.note) launchNotes.push(resolvedModel.note)
  let parentSource: DelegateParentSource = 'environment'
  let parentExecutionId: string | null = null
  // Decided by the type once the caller is known (D02).
  let independent = false
  if (parent) {
    const flagged = await readSessionState(
      api.projects.agentSessions,
      api.organizationId,
      parent,
      projectsRequestDeadline()
    )
    if (
      flagged?.error?.code === 'agent-sessions/not-found' ||
      flagged?.data?.state === 'ended'
    ) {
      return failDelegate(
        out,
        json,
        `Parent ${parent} was not found in this organization or has ended. Nothing was launched.`,
        1
      )
    }
    if (flagged?.error) {
      return failDelegate(
        out,
        json,
        `Could not verify parent ${parent}: ${describeApiError(flagged.error)}. Nothing was launched.`,
        1
      )
    }
    if (!flagged?.data) {
      return failDelegate(
        out,
        json,
        `Could not verify parent ${parent}. Nothing was launched.`,
        1
      )
    }
    parentExecutionId = parent
    parentSource = 'flag'
  }
  if (!parentExecutionId) {
    parentExecutionId = await withPhaseDeadline(
      'finding the calling execution',
      () => resolveCallingExecutionId(env.homeDir)
    )
    parentSource = 'environment'
  }
  const rawTarget =
    harness || model || effort || account
      ? {
          ...(harness ? { harness } : {}),
          ...(account ? { account } : {}),
          ...(model ? { model } : {}),
          ...(effort ? { effort } : {}),
        }
      : undefined

  const buildRequest = (target: typeof rawTarget) => ({
    // With a Brief, the task text is this launch's own instructions.
    ...(brief ? { briefId: brief, continuationNote: task } : { task }),
    ...(issue ? { issue } : {}),
    ...(independent ? { independent: true } : {}),
    ...(type ? { role: type } : {}),
    target,
    scopePaths: scopePaths.length ? scopePaths : undefined,
    forbiddenPaths: forbiddenPaths.length ? forbiddenPaths : undefined,
    after: after.length ? after : undefined,
    ...(allowOpenDecisions ? { allowOpenDecisions: true } : {}),
  })
  const id = newOfflineExecutionId()
  const offline = async (outage: string, target: typeof rawTarget) => {
    if (dryRun) {
      return failDelegate(
        out,
        json,
        `Projects API is unavailable during --dry-run: ${outage}`,
        1
      )
    }
    if (grants || orchestratorType || process.env.PROJECTS_DELEGATION_TOKEN) {
      return failDelegate(
        out,
        json,
        `Cannot verify delegation grants while Projects is unavailable: ${outage}`,
        1
      )
    }
    return launchOffline(env, out, {
      id,
      organizationId: api.organizationId,
      outage,
      parentExecutionId,
      cwd,
      ...(access ? { access } : {}),
      request: buildRequest(target),
      json,
      ...(install !== undefined ? { install } : {}),
      worktree,
      worktreeSetup,
      maxRuntimeMs,
      ...(wait ? { waitMs: timeoutMs } : {}),
    })
  }
  const localTarget = rawTarget

  if (!parentExecutionId) {
    const nativeId = nativeSessionIdFromEnv()
    const binding = nativeId ? await readState(env.homeDir, nativeId) : null
    if (
      binding?.sessionId &&
      (!binding.organizationId || binding.organizationId === api.organizationId)
    ) {
      const session = await readSessionState(
        api.projects.agentSessions,
        api.organizationId,
        binding.sessionId,
        projectsRequestDeadline()
      )
      if (session.error && isProjectsApiUnavailable(session.error))
        return offline(session.error.message, localTarget)
      if (session.error && session.error.code !== 'agent-sessions/not-found') {
        return failDelegate(out, json, describeApiError(session.error), 1)
      }
      if (session.data && session.data.state !== 'ended') {
        parentExecutionId = session.data.id
        parentSource = 'native-session'
      }
    }
  }
  // A conversation that names itself but has no record yet gets its own.
  if (!parentExecutionId && !dryRun) {
    const started = await withPhaseDeadline('opening the calling session', () =>
      startCallingSession(api, {
        brief,
        issue,
        cwd,
        title: task ?? 'Orchestrator',
      })
    )
    if ('outage' in started) return offline(started.outage, localTarget)
    if (started.executionId) {
      parentExecutionId = started.executionId
      parentSource = 'started'
      launchNotes.push(
        `Bound this launch to your session ${parentExecutionId}.`
      )
    }
  }
  const placement = await withPhaseDeadline('placing the launch', () =>
    placeLaunch({
      type: launchType.type,
      parent,
      callerId: parent ? null : parentExecutionId,
      brief,
      issue,
      issueOrchestrators: () =>
        findIssueOrchestrators(
          api,
          { brief, issue },
          projectsRequestDeadline()
        ),
    })
  )
  if (placement.kind === 'outage')
    return offline(placement.message, localTarget)
  // A refused placement is one problem of the launch check below.
  let placementRefusal: { message: string; candidates: string[] } | null = null
  if (placement.kind === 'refused') {
    placementRefusal = {
      message: placement.message,
      candidates: placement.candidates ?? [],
    }
    parentExecutionId = null
  } else if (placement.kind === 'independent') {
    independent = true
    // The API records the launcher; the launch has no parent.
    parentExecutionId = placement.launchedBy
  } else if (placement.source === 'issue-orchestrator') {
    parentExecutionId = placement.parentExecutionId
    parentSource = 'issue-orchestrator'
    launchNotes.push(
      `No calling session was found; this launch runs under ${parentExecutionId}, the live orchestrator on its Issue.`
    )
  }
  let authority: Awaited<ReturnType<typeof resolveLaunchCapabilities>> = {}
  // An independent launch takes none of the caller's ceiling; the API refuses
  // it to a delegated worker token.
  if (parentExecutionId && !independent) {
    const claimedParent = parentExecutionId
    authority = await withPhaseDeadline(
      'verifying the launcher credential',
      () =>
        resolveLaunchCapabilities(api, claimedParent, orchestratorType, grants)
    )
    if (authority.error) {
      return failDelegate(out, json, authority.error, 1)
    }
    if (authority.parentExecutionId) {
      launchNotes.push(
        `The launcher credential belongs to ${authority.parentExecutionId}, not ${claimedParent}; using ${authority.parentExecutionId}.`
      )
      parentExecutionId = authority.parentExecutionId
      parentSource = 'environment'
    }
  }

  // What the launch nests under. An independent launch nests under nothing:
  // the session found above is only who launched it.
  const lineageId = independent ? undefined : (parentExecutionId ?? undefined)
  const launcherJson = () =>
    !parentExecutionId
      ? {}
      : independent
        ? { launchedBy: { id: parentExecutionId } }
        : { parent: { id: parentExecutionId, source: parentSource } }

  let fleetCache: FleetStatus | null | undefined
  let fleetFailureReason: string | null = null
  let boardCache: ExecutionBoard | null | undefined
  const readFleet = async (): Promise<FleetStatus | null> => {
    if (fleetCache !== undefined) return fleetCache
    const result = await readFleetStatus(api)
    fleetCache = result.ok ? result.fleet : null
    fleetFailureReason = result.ok ? null : result.reason
    return fleetCache
  }
  const readBoard = async (refresh = false): Promise<ExecutionBoard | null> => {
    if (!refresh && boardCache !== undefined) return boardCache
    try {
      const res = await api.projects.delivery.machines?.executionBoard?.(
        api.organizationId,
        { signal: AbortSignal.timeout(3000) }
      )
      boardCache = res?.data ?? null
    } catch {
      boardCache = null
    }
    return boardCache
  }
  const fetchMachineDetail = async (
    machineId: string
  ): Promise<Machine | null> => {
    try {
      const res = await api.projects.delivery.fleet?.retrieve?.(
        api.organizationId,
        { machine: machineId, signal: AbortSignal.timeout(3000) }
      )
      return (
        res?.data?.machines.find((m) => m.id === machineId) ??
        res?.data?.machines[0] ??
        null
      )
    } catch {
      return null
    }
  }
  const parentLine = () =>
    !parentExecutionId
      ? null
      : independent
        ? `Launched by ${parentExecutionId}.`
        : `Parent: ${parentExecutionId} (${parentSource}).`
  const lowQuotaNote = lowQuotaWarning
  const readQuota = async () => {
    const fleet = await readFleet()
    return quotaCheckIn(
      fleet?.accounts ?? [],
      undefined,
      fleet?.suspendedRoutes ?? []
    )
  }

  const localCwdExists = existsSync(cwd)
  const [localMachineId, localMachineCfg] = await Promise.all([
    readMachineId(env.homeDir).catch(() => null),
    machineConfig(env.homeDir).catch(() => null),
  ])
  const localMachineLabel = localMachineCfg?.label || hostname()
  const needsFleetUpfront = Boolean(
    requestedMachine || !localCwdExists || dryRun
  )
  const [initialFleet, initialBoard] = needsFleetUpfront
    ? await Promise.all([readFleet(), readBoard()])
    : [null, null]

  const resolvedMachine = await resolveDelegateTargetMachine({
    requestedMachine,
    cwd,
    localCwdExists,
    localMachineId,
    localMachineLabel,
    fleet: initialFleet,
    fleetUnavailableReason: fleetFailureReason,
    board: initialBoard,
    parentExecutionId,
    fetchMachineDetail,
  })
  if (!resolvedMachine.ok) {
    return failDelegate(out, json, resolvedMachine.error, 1, {
      errorCode: resolvedMachine.code,
    })
  }
  const targetMachine = resolvedMachine.target
  const target = targetMachine.local ? localTarget : rawTarget
  const request = buildRequest(target)
  const agyTarget =
    target?.harness === 'agy' || target?.harness === 'antigravity'
  if (agyTarget && target?.account) {
    const busy = busyAccountWarning(await readFleet(), {
      account: target.account,
      machineId: targetMachine.id,
    })
    if (busy) launchNotes.push(busy)
  }

  const checkSettings = await launchCheckSettings(
    api.projects,
    api.organizationId
  )
  const checkDeps = launchCheckDeps({
    api,
    env,
    cwd,
    target: target ?? {},
  })
  const checks = await withPhaseDeadline(
    'checking the launch',
    () =>
      runLaunchCheck(
        {
          cwd,
          machine: {
            local: targetMachine.local,
            id: targetMachine.id ?? null,
            label: targetMachine.label,
          },
          type: launchType.type,
          packages: {
            setting: checkSettings.packageInstall,
            ...(install !== undefined ? { flag: install } : {}),
          },
          ...(target?.harness ? { harness: target.harness } : {}),
          ...(target?.account ? { account: target.account } : {}),
          ...(target?.model ? { model: target.model } : {}),
          ...(brief ? { brief } : {}),
          ...(issue ? { issue } : {}),
          join,
          again,
          ignoreUsage,
          ...(lineageId
            ? {
                queue: {
                  parentExecutionId: lineageId,
                  limit: checkSettings.maxQueuedLaunches,
                },
              }
            : {}),
          fix,
        },
        {
          ...checkDeps,
          readFleet: async () => (await readFleet()) ?? null,
          ...(placementRefusal
            ? {
                placement: async () => ({
                  ok: false as const,
                  ...placementRefusal!,
                }),
              }
            : {}),
        }
      ),
    { timeoutMs: 90_000 }
  )
  const checkProblems = launchProblems(checks)
  for (const check of checks)
    if (check.ok && check.notice) launchNotes.push(check.message)
  if (checkProblems.length && !dryRun) return refuseLaunch(out, json, checks)

  if (dryRun) {
    const [fleet, board] = await Promise.all([readFleet(), readBoard()])
    let previewHarness: string | null = target?.harness ?? null
    const previewAccount: string | null = target?.account ?? null
    const previewModel: string | null = target?.model ?? null
    const previewEffort: string | null = target?.effort ?? null
    if (targetMachine.local && !previewHarness) {
      const accounts = await readAccountsConfig(env.homeDir).catch(() => null)
      const instance = previewAccount
        ? Object.values(accounts?.instances ?? {}).find(
            (i) => i.id === previewAccount || i.accountKey === previewAccount
          )
        : Object.values(accounts?.instances ?? {})[0]
      if (instance) {
        previewHarness = instance.harness
      }
    }

    let admission: LaunchAdmission | null = null
    if (targetMachine.local) {
      try {
        const previewClient = createDaemonClient(
          daemonPaths(env.homeDir, process.env).socket
        )
        if (previewClient) {
          admission = await previewClient
            .call(
              'admission.preview',
              {
                parentExecutionId: lineageId,
                after: after.length ? after : undefined,
                minMemoryMb: DEFAULT_MIN_MEMORY_MB,
              },
              2000
            )
            .catch(() => null)
        }
      } catch {
        admission = null
      }
      if (!admission) {
        if (targetMachine.machine) {
          admission = evaluateMachineAdmission(targetMachine.machine, board, {
            requiredMb: DEFAULT_MIN_MEMORY_MB,
            parentExecutionId: lineageId ?? null,
            after,
          })
        } else {
          const capacity = await readCapacity()
          const maxWorkers =
            localMachineCfg?.maxWorkers ?? heavyConcurrencyLimit(capacity.cores)
          const numbers = {
            availableMb: Math.floor(capacity.availableMb),
            requiredMb: DEFAULT_MIN_MEMORY_MB,
            workers: 0,
            maxWorkers,
            pressure: capacity.pressure,
            queuedCount: 0,
          }
          admission =
            after.length === 0
              ? {
                  ...(targetMachine.id ? { machineId: targetMachine.id } : {}),
                  machineLabel: targetMachine.label,
                  decision: 'admitted',
                  reasonCode: null,
                  reason: null,
                  numbers,
                }
              : normalizeQueuedAdmission({
                  admission: {
                    ...(targetMachine.id
                      ? { machineId: targetMachine.id }
                      : {}),
                    machineLabel: targetMachine.label,
                    decision: 'queued',
                    reasonCode: 'DEPENDENCY_PENDING',
                    reason: `waiting for ${after.join(', ')}`,
                    queuePosition: 1,
                    numbers,
                  },
                })
        }
      }
    } else if (targetMachine.machine) {
      admission = evaluateMachineAdmission(targetMachine.machine, board, {
        requiredMb: DEFAULT_MIN_MEMORY_MB,
        parentExecutionId: lineageId ?? null,
        after,
      })
    } else {
      admission = {
        ...(targetMachine.id ? { machineId: targetMachine.id } : {}),
        machineLabel: targetMachine.label,
        decision: 'queued',
        reasonCode: null,
        reason: 'machine capacity snapshot unavailable',
      }
    }

    const suggested =
      admission.decision !== 'admitted'
        ? suggestMachinesWithRoom(fleet, board, {
            excludeMachineId: targetMachine.id,
            excludeMachineLabel: targetMachine.label,
            parentExecutionId: lineageId ?? null,
          })
        : []
    const finalAdmission: LaunchAdmission = {
      ...admission,
      ...(targetMachine.id && !admission.machineId
        ? { machineId: targetMachine.id }
        : {}),
      ...(targetMachine.label && !admission.machineLabel
        ? { machineLabel: targetMachine.label }
        : {}),
      ...(suggested.length ? { suggestedMachines: suggested } : {}),
    }
    const route = formatLaunchRoute({
      harness: previewHarness ?? undefined,
      model: previewModel ?? undefined,
      effort: previewEffort ?? undefined,
    })
    const dryWarnings = [
      ...launchNotes,
      ...(finalAdmission.warnings ?? []).map((warning) => warning.message),
    ]
    const dryParent = parentLine()
    const summary = [
      formatDryRunPreview({
        route,
        machineLabel: targetMachine.label,
        machineId: targetMachine.id,
        local: targetMachine.local,
        cwd,
        admission: finalAdmission,
        autoPlacedReason: targetMachine.autoPlacedReason,
      }),
      ...(dryParent ? [`  ${dryParent}`] : []),
      ...dryWarnings.map((warning) => `  warning: ${warning}`),
      ...(checkProblems.length
        ? [
            `Would be refused: ${checkProblems.length === 1 ? 'one problem' : `${checkProblems.length} problems`}.`,
            ...formatLaunchChecks(checkProblems),
          ]
        : []),
    ].join('\n')
    if (json) {
      out.log(
        JSON.stringify(
          {
            ok: checkProblems.length === 0,
            state: checkProblems.length
              ? 'refused'
              : finalAdmission.decision === 'admitted'
                ? 'started'
                : 'queued',
            executionId: null,
            reason: checkProblems[0]?.message ?? null,
            checks,
            dryRun: true,
            status: 'dry-run',
            route: route || 'auto',
            ...(previewHarness ? { harness: previewHarness } : {}),
            ...(previewAccount ? { account: previewAccount } : {}),
            ...(previewModel ? { model: previewModel } : {}),
            ...(previewEffort ? { effort: previewEffort } : {}),
            cwd,
            machine: {
              id: targetMachine.id,
              label: targetMachine.label,
              local: targetMachine.local,
              ...(targetMachine.autoPlacedReason
                ? { autoPlacedReason: targetMachine.autoPlacedReason }
                : {}),
            },
            admission: finalAdmission,
            ...launcherJson(),
            ...(dryWarnings.length ? { warnings: dryWarnings } : {}),
            summary,
          },
          null,
          2
        )
      )
    } else {
      out.log(summary)
    }
    return checkProblems.length ? 1 : 0
  }

  const connectDaemon = () =>
    withPhaseDeadline('connecting to the local daemon', () =>
      ensureDaemon({
        homeDir: env.homeDir,
        daemonEntry: daemonEntryOf(realpathSafe(process.argv[1] ?? '')),
        env: process.env,
        startTimeoutMs: 3000,
      })
    )
  const dependencyClient =
    targetMachine.local && after.length ? await connectDaemon() : undefined
  if (dependencyClient === null) {
    return failDelegate(
      out,
      json,
      'A local 876 daemon is required to queue a delegation with --after.',
      1
    )
  }
  const claim = targetMachine.local
    ? brief || issue
      ? await claimContext(env.homeDir, cwd)
      : {}
    : targetMachine.id
      ? { machineId: targetMachine.id }
      : {}
  // A create that got no answer is sent again with the same clientRequestId,
  // which the API treats as the same launch.
  const createDelegation = () =>
    api.projects.delivery.delegations.create(
      api.organizationId,
      {
        ...request,
        ...(parentExecutionId ? { parentExecutionId } : {}),
        clientRequestId: id,
        ...(join ? { join: true } : {}),
        ...claim,
      },
      projectsRequestDeadline()
    )
  let createdRes = await createDelegation()
  if (createdRes.error && isProjectsApiUnavailable(createdRes.error))
    createdRes = await createDelegation()

  if (createdRes.error) {
    if (isProjectsApiUnavailable(createdRes.error)) {
      if (!targetMachine.local) {
        return failDelegate(
          out,
          json,
          `Projects API is unavailable; cannot place delegation on ${targetMachine.label}: ${createdRes.error.message}`,
          1
        )
      }
      return offline(createdRes.error.message, target)
    }
    const message =
      claimRefusalLine(createdRes.error) ?? describeApiError(createdRes.error)
    return failDelegate(out, json, message, 1)
  }
  const created = createdRes.data
  // A launch that stops after its record exists ends that record, so no
  // execution or Issue claim is left behind for a worker that never ran.
  const failUnstarted = async (message: string, code = 1) => {
    await api.projects.delivery.delegation
      .runtimeUpdate(api.organizationId, created.executionId, {
        ...(lineageId ? { parentExecutionId: lineageId } : {}),
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
        endDetail: message.slice(0, 300),
        endClass: 'crash',
      })
      .catch(() => undefined)
    return failDelegate(out, json, message, code)
  }
  if (after.some((depId) => !created.after?.includes(depId))) {
    return await failUnstarted(
      `Projects did not record all --after dependencies for ${created.executionId}. The worker was not started.`,
      1
    )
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

  let startResult: DelegationStartResult | undefined
  let remoteCommandId: string | undefined
  let localClient: Awaited<ReturnType<typeof connectDaemon>> = null

  if (!targetMachine.local) {
    const commandsApi = api.projects.delivery.daemonCommands
    if (!targetMachine.id || !commandsApi?.submitDelegateStart) {
      return await failUnstarted(
        `Cannot dispatch delegation to ${targetMachine.label}: daemon command channel is unavailable.`,
        1
      )
    }
    const submitRes = await commandsApi.submitDelegateStart(
      api.organizationId,
      {
        machine: targetMachine.id,
        executionId: created.executionId,
        ...(created.runId ? { runId: created.runId } : {}),
        cwd,
        ...(install !== undefined ? { install } : {}),
        ...(worktree ? { worktree: true } : {}),
        ...(worktreeSetup ? { worktreeSetup } : {}),
        ...(maxRuntimeMs ? { maxRuntimeMs } : {}),
        ...(grants ? { grants } : {}),
        ...(authority.capabilities
          ? { capabilities: authority.capabilities }
          : {}),
        ...(parentExecutionId
          ? { requestedByExecutionId: parentExecutionId }
          : {}),
      },
      projectsRequestDeadline()
    )
    if (submitRes.error || !submitRes.data) {
      return await failUnstarted(
        submitRes.error
          ? describeApiError(submitRes.error)
          : `Could not dispatch delegation to ${targetMachine.label}.`,
        1
      )
    }
    let cmd = submitRes.data
    remoteCommandId = cmd.id
    const deadline = Date.now() + REMOTE_DISPATCH_WAIT_MS
    let pollAttempt = 0
    while (
      !isTerminalDaemonCommandStatus(cmd.status) &&
      Date.now() < deadline &&
      commandsApi.retrieve
    ) {
      const delayMs =
        REMOTE_POLL_DELAYS_MS[
          Math.min(pollAttempt, REMOTE_POLL_DELAYS_MS.length - 1)
        ]!
      pollAttempt++
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      const polled = await commandsApi
        .retrieve(api.organizationId, cmd.id, {
          signal: AbortSignal.timeout(3000),
        })
        .catch(() => null)
      if (polled?.data) cmd = polled.data
    }

    const cmdResult = 'result' in cmd ? cmd.result : null
    const remoteDelegation = cmdResult?.delegation as
      DelegationStartResult | null | undefined
    const notAccepted = commandNotAcceptedDetail(
      targetMachine.label,
      cmd,
      Math.floor(Date.now() / 1000)
    )
    if (notAccepted) {
      await api.projects.delivery.delegation
        .runtimeUpdate(api.organizationId, created.executionId, {
          parentExecutionId: lineageId,
          runtimeStatus: 'startup_failed',
          endReason: 'command-not-accepted',
          endDetail: notAccepted.slice(0, 300),
          endClass: 'crash',
        })
        .catch(() => undefined)
      return failDelegate(
        out,
        json,
        `Worker ${created.executionId} did not start: ${notAccepted}.`,
        1
      )
    }
    if (cmd.status === 'succeeded') {
      if (
        remoteDelegation &&
        typeof remoteDelegation === 'object' &&
        'ok' in remoteDelegation
      ) {
        startResult = remoteDelegation
      } else {
        startResult = {
          ok: true,
          executionId: created.executionId,
          route:
            formatLaunchRoute({
              harness: created.harness ?? target?.harness,
              model: created.model ?? target?.model,
              effort: target?.effort,
            }) || 'auto',
          harness: created.harness ?? target?.harness,
          model: created.model ?? target?.model,
          effort: target?.effort,
          state: 'queued',
          queuedReason: `dispatched to ${targetMachine.label} (command ${cmd.id})`,
          warnings: [],
        }
      }
    } else if (
      cmd.status === 'failed' ||
      cmd.status === 'expired' ||
      cmd.status === 'cancelled' ||
      cmd.status === 'busy'
    ) {
      if (
        remoteDelegation &&
        typeof remoteDelegation === 'object' &&
        'ok' in remoteDelegation &&
        remoteDelegation.ok === false
      ) {
        startResult = remoteDelegation
      } else {
        const detail = `Remote launch on ${targetMachine.label} ${cmd.status}: ${cmdResult?.error ?? 'its daemon reported no reason'}`
        if (cmd.status !== 'cancelled')
          await api.projects.delivery.delegation
            .runtimeUpdate(api.organizationId, created.executionId, {
              parentExecutionId: lineageId,
              runtimeStatus: 'startup_failed',
              endReason: 'startup-failed',
              endDetail: detail.slice(0, 300),
              endClass: 'crash',
            })
            .catch(() => undefined)
        return failDelegate(out, json, `${detail}.`, 1)
      }
    } else {
      const daemonHolds = detectRemoteDaemonHolds(targetMachine.machine, {
        machineLabel: targetMachine.label,
      })
      const primaryDaemonHold = daemonHolds[0]
      const predicted = targetMachine.machine
        ? evaluateMachineAdmission(targetMachine.machine, await readBoard(), {
            requiredMb: DEFAULT_MIN_MEMORY_MB,
            parentExecutionId: lineageId ?? null,
            after,
          })
        : undefined
      startResult = {
        ok: true,
        executionId: created.executionId,
        route:
          formatLaunchRoute({
            harness: created.harness ?? target?.harness,
            model: created.model ?? target?.model,
            effort: target?.effort,
          }) || 'auto',
        harness: created.harness ?? target?.harness,
        model: created.model ?? target?.model,
        effort: target?.effort,
        state: 'queued',
        queuedReason:
          primaryDaemonHold?.line ??
          (predicted?.decision === 'queued' && predicted.reason
            ? predicted.reason
            : `waiting for ${targetMachine.label} daemon to accept command ${cmd.id}`),
        ...(primaryDaemonHold
          ? {
              admission: {
                ...(targetMachine.id ? { machineId: targetMachine.id } : {}),
                machineLabel: targetMachine.label,
                decision: 'queued',
                reasonCode: primaryDaemonHold.reasonCode,
                reason: primaryDaemonHold.line,
                ...(predicted?.numbers ? { numbers: predicted.numbers } : {}),
              },
            }
          : predicted?.decision === 'queued'
            ? { admission: predicted }
            : {}),
        warnings: [],
      }
    }
  } else {
    localClient = dependencyClient ?? (await connectDaemon())

    if (!localClient) {
      if (worktree) {
        return await failUnstarted(
          'A local 876 daemon is required for isolated worktree setup. No worker was started.',
          1
        )
      }
      // An independent launch is an orchestrator, so it stops here too.
      if (
        grants ||
        orchestratorType ||
        authority.capabilities ||
        !parentExecutionId
      ) {
        return await failUnstarted(
          'A local 876 daemon is required to launch with delegation grants.',
          1
        )
      }
      const warnings: string[] = []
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
        type: launchType.named
          ? launchType.type
          : builtInAgentType(agentTypeForBriefKind(briefRecord?.kind)),
        parentExecutionId,
        taskId: created.taskId,
        target,
        ...(access ? { access } : {}),
        routed: created,
        onWarning: (warning) => warnings.push(warning),
      }).catch((error) => {
        if (error instanceof NativeWorkerAccessError) return error
        throw error
      })
      if (command instanceof NativeWorkerAccessError)
        return await failUnstarted(command.message)
      if (!command) {
        return await failUnstarted(
          'No matching local install found on this machine to build a worker command from.',
          1
        )
      }
      const summary = [
        `876 could not reach its local agent daemon, so no worker was started. The Brief ${briefKey} and the child task ${created.taskId} are recorded. Start the worker yourself with:`,
        command,
        `It joins the Brief when it calls projects_context. Run eight76 daemon start to let 876 launch and watch workers.`,
        ...warnings,
      ].join('\n')

      const quota = await readQuota()
      if (json) {
        out.log(
          JSON.stringify(
            {
              ...created,
              status: 'queued',
              machine: {
                id: targetMachine.id,
                label: targetMachine.label,
                local: true,
              },
              admission: {
                ...(targetMachine.id ? { machineId: targetMachine.id } : {}),
                machineLabel: targetMachine.label,
                decision: 'queued',
                reasonCode: 'DAEMON_UNREACHABLE',
                reason: 'local 876 daemon could not be reached',
              },
              summary,
              ...(warnings.length || lowQuotaNote(quota)
                ? {
                    warnings: [...warnings, lowQuotaNote(quota)].filter(
                      Boolean
                    ),
                  }
                : {}),
              ...(withUsage ? { quota } : {}),
            },
            null,
            2
          )
        )
      } else {
        out.log(`${summary}\n${quota.text}`)
      }
      return 0
    }

    try {
      startResult = await localClient.call(
        'delegation.start',
        {
          executionId: created.executionId,
          cwd,
          install,
          ...(worktree ? { worktree: true } : {}),
          ...(worktreeSetup ? { worktreeSetup } : {}),
          maxRuntimeMs,
          ...(grants ? { grants } : {}),
          ...(authority.capabilities
            ? { capabilities: authority.capabilities }
            : {}),
        },
        DELEGATION_START_TIMEOUT_MS
      )
    } catch (err) {
      return await failUnstarted(
        `Failed to start delegation on daemon: ${err instanceof Error ? err.message : String(err)}`,
        1
      )
    }
  }

  if (!startResult) {
    return failDelegate(out, json, 'Daemon returned no launch result.', 1)
  }

  if (!startResult.ok) {
    const quota = await readQuota()
    const code =
      (startResult.code &&
        PREFLIGHT_ERROR_CODES[startResult.code as PreflightCode]) ??
      startResult.code ??
      'projects/startup-failed'
    return failDelegate(
      out,
      json,
      startResult.error || 'Preflight failed.',
      1,
      { errorCode: code, quota, usage: withUsage }
    )
  }

  if (startResult.state !== 'running' && startResult.state !== 'queued') {
    return failDelegate(
      out,
      json,
      `Launch entered unexpected state "${startResult.state}" instead of running or queued.`,
      1
    )
  }

  let effectiveState: 'running' | 'queued' = startResult.state
  if (maxWaitMs && effectiveState !== 'running') {
    if (localClient) {
      // The daemon holds the wait; this process only blocks on its answer.
      const admitted = await localClient
        .call(
          'admission.wait',
          { executionId: created.executionId, timeoutMs: maxWaitMs },
          maxWaitMs + 10_000
        )
        .catch(() => null)
      if (!admitted || admitted.state === 'unknown') {
        return failDelegate(
          out,
          json,
          `Could not determine admission state for ${created.executionId} while waiting up to ${maxWaitRaw}.`,
          1
        )
      }
      if (admitted.state === 'queued') {
        await localClient
          .call('cancel', {
            executionId: created.executionId,
            reason: `not admitted within ${maxWaitRaw}`,
          })
          .catch(() => undefined)
        const timeoutAdmission = normalizeQueuedAdmission({
          admission: startResult.admission,
          queuedReason: admitted.reason ?? startResult.queuedReason,
          machineId: targetMachine.id,
          machineLabel: targetMachine.label,
        })
        const line = `Not admitted within ${maxWaitRaw}: ${formatAdmissionHold(timeoutAdmission)}. The request was cancelled.`
        return failDelegate(out, json, line, 75, {
          admission: timeoutAdmission,
        })
      }
      if (admitted.state === 'ended') {
        return failDelegate(
          out,
          json,
          `The launch ended before it started: ${admitted.reason ?? 'no reason recorded'}.`,
          1
        )
      }
      effectiveState = 'running'
    } else {
      const waitDeadline = Date.now() + maxWaitMs
      while (Date.now() < waitDeadline) {
        const session = await api.projects.agentSessions
          .retrieve(api.organizationId, created.executionId, {
            signal: AbortSignal.timeout(3000),
          })
          .catch(() => null)
        const state = session?.data?.state
        if (state === 'active') {
          effectiveState = 'running'
          break
        }
        if (state === 'ended') {
          return failDelegate(
            out,
            json,
            `The launch ended before it started on ${targetMachine.label}.`,
            1
          )
        }
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.min(500, Math.max(25, waitDeadline - Date.now()))
          )
        )
      }
      if (effectiveState !== 'running') {
        await api.projects.delivery.machines
          ?.cancelExecutionRequest?.(api.organizationId, created.executionId)
          .catch(() => undefined)
        const timeoutAdmission = normalizeQueuedAdmission({
          admission: startResult.admission,
          queuedReason: startResult.queuedReason,
          machineId: targetMachine.id,
          machineLabel: targetMachine.label,
        })
        const line = `Not admitted within ${maxWaitRaw}: ${formatAdmissionHold(timeoutAdmission)}. The request was cancelled.`
        return failDelegate(out, json, line, 75, {
          admission: timeoutAdmission,
        })
      }
    }
  }

  let admission: LaunchAdmission
  if (effectiveState === 'queued') {
    const [fleet, board] = await Promise.all([
      readFleet(),
      readBoard(!targetMachine.local),
    ])
    const boardHold =
      !targetMachine.local && !startResult.admission?.reasonCode
        ? boardQueueAdmission(board, created.executionId, targetMachine.id)
        : undefined
    const suggested = suggestMachinesWithRoom(fleet, board, {
      excludeMachineId: targetMachine.id,
      excludeMachineLabel: targetMachine.label,
      parentExecutionId: lineageId ?? null,
    })
    const fallbackNumbers =
      !startResult.admission?.numbers && targetMachine.machine
        ? evaluateMachineAdmission(targetMachine.machine, board, {
            requiredMb: DEFAULT_MIN_MEMORY_MB,
            parentExecutionId: lineageId ?? null,
            after,
          }).numbers
        : undefined
    admission = normalizeQueuedAdmission({
      admission: boardHold
        ? {
            ...boardHold,
            numbers: startResult.admission?.numbers ?? fallbackNumbers,
          }
        : startResult.admission
          ? {
              ...startResult.admission,
              ...(fallbackNumbers && !startResult.admission.numbers
                ? { numbers: fallbackNumbers }
                : {}),
            }
          : fallbackNumbers
            ? {
                decision: 'queued',
                reasonCode: null,
                reason: startResult.queuedReason ?? null,
                numbers: fallbackNumbers,
              }
            : undefined,
      queuedReason: startResult.queuedReason,
      machineId: targetMachine.id,
      machineLabel: targetMachine.label,
      suggestedMachines: suggested,
    })
  } else {
    admission = startResult.admission
      ? {
          ...startResult.admission,
          decision: 'admitted',
          reasonCode: null,
          reason: null,
          ...(targetMachine.id && !startResult.admission.machineId
            ? { machineId: targetMachine.id }
            : {}),
          ...(targetMachine.label && !startResult.admission.machineLabel
            ? { machineLabel: targetMachine.label }
            : {}),
        }
      : {
          ...(targetMachine.id ? { machineId: targetMachine.id } : {}),
          machineLabel: targetMachine.label,
          decision: 'admitted',
          reasonCode: null,
          reason: null,
        }
  }

  const remoteDaemonHolds =
    !targetMachine.local && effectiveState === 'queued'
      ? detectRemoteDaemonHolds(targetMachine.machine, {
          machineLabel: targetMachine.label,
          queuedReason: startResult.queuedReason,
          admissionReasonCode: admission.reasonCode,
        })
      : []

  if (wait) {
    if (!json) {
      if (targetMachine.autoPlacedReason)
        out.log(targetMachine.autoPlacedReason)
      const parentText = parentLine()
      if (parentText) out.log(parentText)
      for (const warning of [
        ...launchNotes,
        ...(admission.warnings ?? []).map((entry) => entry.message),
        ...(startResult.warnings ?? []),
      ])
        out.log(warning)
      if (effectiveState === 'queued') {
        for (const hold of remoteDaemonHolds) out.log(hold.line)
        out.log(
          `Queued ${created.executionId} on Brief ${briefKey} (${targetMachine.label}): ${formatAdmissionHold(admission)}.`
        )
        const suggestion = formatSuggestedMachines(admission.suggestedMachines)
        if (suggestion) out.log(suggestion)
      } else {
        out.log(
          `Started ${created.executionId} on ${targetMachine.label}; waiting for completion...`
        )
      }
    }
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
      {
        readQuota,
        warnings: [
          ...launchNotes,
          ...(admission.warnings ?? []).map((entry) => entry.message),
          ...(startResult.warnings ?? []),
        ],
        admission,
      }
    )
  }

  const routeName = startResult.route
  if (!json) {
    if (targetMachine.autoPlacedReason) out.log(targetMachine.autoPlacedReason)
    if (startResult.chose) out.log(startResult.chose)
  }
  const route = formatLaunchRoute({
    harness:
      startResult.harness ?? created.harness ?? target?.harness ?? routeName,
    model: startResult.model ?? created.model ?? target?.model,
    effort: startResult.effort ?? target?.effort,
  })
  const machineSuffix = !targetMachine.local ? ` on ${targetMachine.label}` : ''
  const holdText =
    effectiveState === 'queued' ? formatAdmissionHold(admission) : undefined
  const suggestionText =
    effectiveState === 'queued'
      ? formatSuggestedMachines(admission.suggestedMachines)
      : null
  const waitCommand = `eight76 wait ${created.executionId}`
  const waitHint = `Wait with: ${waitCommand} (run it in the background in harnesses that support it). ${CHECK_WORKERS_HINT}`
  const confirmation: LaunchConfirmation =
    effectiveState === 'running'
      ? await confirmLaunch({
          timeoutMs: confirmTimeoutMs,
          local: targetMachine.local,
          retrieve: () =>
            api.projects.agentSessions.retrieve(
              api.organizationId,
              created.executionId,
              projectsRequestDeadline()
            ),
        })
      : { status: 'skipped' }
  let status: 'running' | 'queued' | 'failed' | 'unconfirmed' = 'queued'
  let exitCode = 0
  let baseSummary: string
  if (effectiveState !== 'running') {
    const queuedLine = `Queued ${created.executionId}${machineSuffix} on Brief ${briefKey}: ${holdText}. It starts automatically. ${waitHint}`
    baseSummary =
      remoteDaemonHolds.length > 0
        ? `${queuedLine}\n${remoteDaemonHolds.map((hold) => hold.line).join('\n')}`
        : queuedLine
  } else if (confirmation.status === 'finished') {
    status = 'running'
    baseSummary = `Started ${created.executionId}: it already ran and filed its report. ${waitHint}`
  } else if (confirmation.status === 'running') {
    status = 'running'
    baseSummary = `Started ${created.executionId}: ${route} runs on ${confirmation.machine ?? targetMachine.label}. ${waitHint}`
  } else if (confirmation.status === 'failed') {
    status = 'failed'
    exitCode = 1
    baseSummary = `Refused ${created.executionId}: the worker did not start: ${confirmation.reason}.`
  } else {
    status = 'unconfirmed'
    baseSummary =
      confirmation.status === 'unconfirmed'
        ? `Started ${created.executionId}, not yet confirmed running after ${Math.round(confirmTimeoutMs / 1000)}s; check eight76 children. ${waitHint}`
        : `Started ${created.executionId}: ${routeName} (${route})${machineSuffix} on Brief ${briefKey}; the start was not checked. ${waitHint}`
  }
  const summary = suggestionText
    ? `${baseSummary}\n${suggestionText}`
    : baseSummary

  const quota = await readQuota()
  const quotaNote = lowQuotaNote(quota)
  const allWarnings = [
    ...launchNotes,
    ...(admission.warnings ?? []).map((entry) => entry.message),
    ...(startResult.warnings ?? []),
    ...(quotaNote ? [quotaNote] : []),
  ]
  if (json) {
    const { executionId, status: _admittedStatus, ...launchDetails } = created
    out.log(
      JSON.stringify(
        {
          ok: status !== 'failed',
          state:
            status === 'failed'
              ? 'refused'
              : status === 'queued'
                ? 'queued'
                : 'started',
          executionId,
          reason:
            status === 'failed' && confirmation.status === 'failed'
              ? confirmation.reason
              : null,
          checks,
          status,
          summary,
          ...launchDetails,
          ...(confirmation.status === 'running'
            ? { pid: confirmation.pid, confirmedAt: confirmation.confirmedAt }
            : {}),
          waitCommand,
          ...launcherJson(),
          route: routeName,
          machine: {
            id: targetMachine.id,
            label: targetMachine.label,
            local: targetMachine.local,
            ...(targetMachine.autoPlacedReason
              ? { autoPlacedReason: targetMachine.autoPlacedReason }
              : {}),
          },
          admission,
          ...(holdText ? { queuedReason: holdText } : {}),
          ...(remoteCommandId ? { commandId: remoteCommandId } : {}),
          ...(allWarnings.length ? { warnings: allWarnings } : {}),
          ...(withUsage ? { quota } : {}),
        },
        null,
        2
      )
    )
  } else {
    out.log(summary)
    const launched = parentLine()
    if (launched) out.log(launched)
    for (const warning of allWarnings) out.log(warning)
    if (withUsage) out.log(quota.text)
  }
  return exitCode
}

const CHECK_WORKERS_HINT =
  'Check your workers at least every 5 minutes with eight76 wait or eight76 fleet board.'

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
  // Needs no daemon, credentials or network: `daemon restart` runs it to see that a build works.
  if (group === '--version') {
    const { name, version, commit } = agentRuntimeProvenance()
    out.log(`${name}@${version} (commit ${commit})`)
    return 0
  }
  // Answered here for every command, before it needs credentials or a daemon.
  if (helpRequested(argv)) {
    const lines: string[] = []
    usage({ log: (line) => lines.push(line) })
    const help = commandUsage(argv, lines)
    if (help) {
      for (const line of help) out.log(line)
      return 0
    }
  }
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
  if (group === 'check') {
    const { commandCheck } = await import('./check.js')
    return commandCheck(argv.slice(1), out)
  }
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
  if (group === 'watch')
    return commandWatch(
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
  if (group === 'restart')
    return commandRestart(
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
  if (group === 'executions') {
    const { commandExecutions } = await import('./executions-command.js')
    return commandExecutions(
      env,
      out,
      [command, ...rest].filter((v): v is string => typeof v === 'string')
    )
  }
  if (group === 'handoff') {
    const { commandHandoff } = await import('./handoff-command.js')
    return commandHandoff(
      env,
      out,
      [command, ...rest].filter((v): v is string => typeof v === 'string')
    )
  }
  if (group === 'models') {
    const { commandModels } = await import('./models-command.js')
    return commandModels(
      env,
      out,
      [command, ...rest].filter((v): v is string => typeof v === 'string')
    )
  }
  if (
    group === 'delegate' &&
    (command === '--dry-run' || rest.includes('--dry-run'))
  ) {
    return commandDelegate(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined)
    )
  }
  if (group === 'recipe' || group === 'delegate') {
    return commandRecipe(
      env,
      out,
      [command, ...rest].filter((a): a is string => a !== undefined),
      group === 'delegate'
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
  if (group === 'docs') {
    return commandDocs(
      [command, ...rest].filter((a): a is string => a !== undefined),
      { env, out }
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
    if (command === 'list' || command === 'pull') {
      return plansCollectionCommand(
        command,
        rest.filter((a): a is string => a !== undefined),
        {
          cwd: process.cwd(),
          homeDir: env.homeDir,
          print: (line: string) => out.log(line),
        }
      )
    }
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
  if (group === 'keepalive') {
    const { commandKeepAlive } = await import('./daemon/keepalive-command.js')
    return commandKeepAlive(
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
