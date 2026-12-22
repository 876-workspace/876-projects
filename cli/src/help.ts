/**
 * The usage of every `eight76` command, in one place. `--help` and `-h` are
 * answered from here before any command runs, so asking for help reads no
 * credentials and calls no server. The global help prints the same forms.
 */
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import { DELEGATE_USAGE, RECIPE_USAGE } from './cli.js'
import { ACCOUNT_KEEPALIVE_USAGE } from './daemon/accounts-keepalive-command.js'
import { FLEET_USAGE } from './daemon/fleet-command.js'
import { KEEPALIVE_HELP } from './daemon/keepalive-command.js'
import { RESTART_USAGE } from './daemon/restart-command.js'
import { RUN_USAGE } from './daemon/run-command.js'
import { USAGE_HELP } from './daemon/usage-command.js'
import { LIVE_USAGE } from './live-command.js'
import { MODELS_USAGE } from './models-command.js'
import { OPERATOR_USAGE } from './operator/index.js'
import { RUN_FINALIZE_USAGE } from './run-finalize.js'

type Command = {
  /** What the command does, in one sentence. */
  about: string
  /**
   * One line per form. A form starts with `eight76 <command>`; a description may
   * follow it after three spaces. Indented lines continue the form above.
   */
  forms: readonly string[]
}

/** A usage constant as forms: without its `Usage:` label and indentation. */
const forms = (usage: string | readonly string[]) =>
  (typeof usage === 'string' ? usage.split('\n') : usage).map((line) =>
    line.replace(/^(Usage:)?\s*/, '').replace(/^(?!eight76 )/, 'eight76 ')
  )

/** The operator families keep their forms in their own modules. */
const operator = (group: string) =>
  forms(OPERATOR_USAGE).filter((line) =>
    line.startsWith(`eight76 ${group} `)
  )

const HARNESSES = Object.keys(HARNESS_LAUNCH_PROFILES).join('|')

/** Every command, in the order the global help lists them. */
export const COMMANDS: Record<string, Command> = {
  login: {
    about: 'Saves a Projects service key and organization on this machine.',
    forms: [
      'eight76 login [--key <key>|-] [--org <id>] [--project <key>] [--user <id>] [--url <origin>]',
      '    --url <origin>  Set the Projects API URL (aliases --api-url and --projects-url). For standalone Projects use --key - to read LOCAL_SERVICE_KEY from stdin.',
    ],
  },
  connect: {
    about: 'Signs in through the browser and sets up every detected harness.',
    forms: ['eight76 connect [--url <origin>] [--device]'],
  },
  setup: {
    about:
      'Registers the Projects MCP server and hooks. Without a selection, setup makes no changes.',
    forms: [
      'eight76 setup [--dry-run] [--yes|-y | --harness <id> ...] [--local [--repo <path>]]',
    ],
  },
  doctor: {
    about: 'Checks the login, the harness setup and this repository.',
    forms: ['eight76 doctor'],
  },
  hook: {
    about:
      'Receives harness events. Harnesses run it; you do not need to run it yourself.',
    forms: [
      'eight76 hook <harness> <event>   Record a harness event read from stdin',
      'eight76 hook path-check   Check an edit against the paths other agents have claimed',
    ],
  },
  mcp: {
    about: 'Manages how harnesses register the Projects MCP server.',
    forms: [
      'eight76 mcp discover [--json]   List the harnesses on this machine',
      'eight76 mcp status [--json]   Show which harnesses have the server registered',
      'eight76 mcp doctor [--json]   Check the registrations, the build and running servers',
      'eight76 mcp sync [--dry-run] [--force] [--json]   Register the server with every harness',
      `eight76 mcp ensure <${HARNESSES}> [--dry-run] [--force] [--json]   Register the server with one harness`,
    ],
  },
  daemon: {
    about: 'Controls the background service that runs workers on this machine.',
    forms: [
      'eight76 daemon run   Run the daemon in this terminal',
      'eight76 daemon start [--json]   Start the daemon in the background',
      'eight76 daemon stop [--json]   Stop the daemon',
      'eight76 daemon status [--json]   Show whether the daemon is running',
      'eight76 daemon install   Install the daemon as a system service',
      'eight76 daemon uninstall   Remove the system service',
    ],
  },
  fleet: {
    about: 'Shows and manages the machines and accounts in the fleet.',
    forms: forms(FLEET_USAGE),
  },
  heavy: {
    about:
      'Runs a heavy command when the machine has room for it, queueing until it does.',
    forms: [
      'eight76 heavy [--class check|test|build|deploy|migrate] [--memory <size>] [--key <key>] [--lock <scope>] [--on <machine>] [--commit <sha>] [--verify <name> [--kind <kind>] [--level <level>]] -- command…',
      'eight76 heavy --check [--class <class>] [--json]   Say whether a heavy command would start now',
      'eight76 heavy queue [--json]   List running and waiting heavy commands',
      'eight76 heavy stats [--since 7d] [--json]   Show how long heavy commands took and what memory they used',
    ],
  },
  claim: {
    about:
      'Claims the open Issue for a failure, or creates and claims one, so two agents do not fix the same thing.',
    forms: [
      'eight76 claim --fingerprint-from <command|test id|error text> --title <text> --finding <owned-defect|operational|unverified> [--scope <glob>…] [--evidence <text>] [--project <key>] [--join] [--json]',
    ],
  },
  wait: {
    about: 'Blocks until a worker, an Issue claim or the fleet changes.',
    forms: [
      'eight76 wait <executionId> [--timeout <ms>] [--inactivity-timeout <ms>] [--json]',
      'eight76 wait --any [--parent <id>] [--since now] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]',
      'eight76 wait --issue <key> [--timeout <ms>]',
      'eight76 wait --fleet [--on <claim|execution|account|machine>…] [--timeout <ms>] [--json]',
    ],
  },
  watch: {
    about: 'Prints what happens to the workers of one agent as it happens.',
    forms: [
      'eight76 watch [--parent <id>] [--timeout <ms>] [--inactivity-timeout <ms>] [--json]',
    ],
  },
  children: {
    about: 'Lists the workers started by one agent.',
    forms: ['eight76 children [--parent <id>] [--json]'],
  },
  live: {
    about: 'Shows the agents that are running now, as the live view does.',
    forms: forms(LIVE_USAGE),
  },
  reparent: {
    about: 'Moves a running worker under another agent.',
    forms: ['eight76 reparent <executionId> [--parent <id>] [--json]'],
  },
  cancel: {
    about: 'Stops one worker.',
    forms: ['eight76 cancel <executionId> [--reason <text>]'],
  },
  accounts: {
    about: 'Manages the provider accounts this machine can launch with.',
    forms: [
      'eight76 accounts list [--json]   List the accounts on this machine',
      'eight76 accounts add <accountKey> --provider <providerKey> [--label <label>] [--kind <subscription|api|install>] [--provider-account-id <id>] [--account-ref <ref>] [--plan <planLabel>] [--status <status>] [--renew <renew>] [--visibility <private|organization>] [--notes <text>] [--json]',
      'eight76 accounts map <instanceId> --harness <harness> --account <accountKey> [--config-dir <path>] [--env <VAR_NAME|KEY=VALUE>] [--api-key-env <VAR_NAME>] [--t3-instance <id>] [--provider <providerKey>] [--label <label>] [--kind <subscription|api|install>] [--provider-account-id <id>] [--link-id <uuid> --confirm-same-login] [--root-sandbox|--no-root-sandbox] [--json]',
      'eight76 accounts link <accountKey> [--link <linkId>] [--json]   Say that installs on two machines use one sign-in',
      'eight76 accounts claim <accountKey> [--json]   Take ownership of an account',
      'eight76 accounts disable <accountKey> [--json]   Stop launching with an account',
      'eight76 accounts enable <accountKey> [--json]   Allow launching with an account again',
      'eight76 accounts detect [--apply] [--salt <salt>] [--machine-id <id>] [--json]   Find signed-in accounts on this machine',
      'eight76 accounts set-window <accountKeyOrRef> --harness <harness> --bucket <bucket> --window <windowKind> [--state <available|exhausted>] [--used <n>] [--limit <n>] [--used-percent <n>] [--unit <unit>] [--scope <scope>] [--raw-id <id>] [--scope-model <model>] [--resets-at <unix|iso>] [--resets-in <seconds|duration>] [--observed-at <unix|iso>] [--json]',
      ...forms(ACCOUNT_KEEPALIVE_USAGE),
      'eight76 accounts import-profiles [--dry-run]   Turn old launch profiles into accounts and installs',
    ],
  },
  keepalive: {
    about: 'Shows the pings that keep account usage windows open.',
    forms: forms(KEEPALIVE_HELP),
  },
  models: {
    about: 'Lists the models this organization can launch, by harness.',
    forms: forms(MODELS_USAGE),
  },
  recipe: {
    about: 'Prints how to launch a Brief without starting anything.',
    forms: forms(RECIPE_USAGE),
  },
  delegate: {
    about: 'Starts a worker on a task or a Brief.',
    forms: forms(DELEGATE_USAGE),
  },
  run: {
    about: 'Starts a worker, and finalizes a Run after its pull request merges.',
    forms: [...forms(RUN_USAGE), ...forms(RUN_FINALIZE_USAGE)],
  },
  usage: {
    about: 'Shows and records how much of each account quota is left.',
    forms: forms(USAGE_HELP),
  },
  resume: {
    about: 'Starts a stopped worker again as a new attempt.',
    forms: ['eight76 resume <executionId> [--print]'],
  },
  restart: {
    about: 'Stops a worker and starts its task again.',
    forms: forms(RESTART_USAGE),
  },
  t3: {
    about: 'Pairs this machine with T3 Code.',
    forms: [
      'eight76 t3 connect --url <environment url> --pairing-code <code>',
    ],
  },
  offline: {
    about: 'Sends work recorded while Projects was unreachable.',
    forms: [
      'eight76 offline sync [<localExecutionId> --parent <executionId>]',
    ],
  },
  guidance: {
    about: 'Keeps the shared rules and skills of this repository up to date.',
    forms: [
      'eight76 guidance sync [--channel canary]   Write the shared rules and skills that apply to this repository',
      "eight76 guidance check [--strict]   Compare this repository's copies with 876 Projects",
      'eight76 guidance diff <slug>   Show how a copy differs from the published revision',
      'eight76 guidance diff --all [--json]   Show every shared file that differs',
      "eight76 guidance diff <slug> --propose-upstream   Send this repository's edit to 876 as a draft revision",
      "eight76 guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876",
    ],
  },
  knowledge: {
    about: 'Copies decision records and glossaries into 876.',
    forms: [
      'eight76 knowledge sync [--repo <path>] [--branch <ref>] [--project <id|key>] [--split-from <repo>] [--dry-run] [--json]   Sync ADRs and glossaries from the default branch to 876',
    ],
  },
  software: {
    about: 'Keeps the software catalog of this repository in 876.',
    forms: [
      'eight76 software sync [--repo <path>] [--branch <ref>] [--project <id|key>] [--dry-run] [--json]   Discover and sync the software catalog from the default branch',
    ],
  },
  docs: {
    about:
      "Reads a Project's documentation. --project defaults to the Project in .876/project.json.",
    forms: [
      'eight76 docs list [--project <key>] [--json]',
      'eight76 docs search <query> [--project <key>] [--json]',
      'eight76 docs reference --kind api|sdk [--entity <key>] [--project <key>] [--json]',
      'eight76 docs errors [--code <code>] [--project <key>] [--json]',
      'eight76 docs coverage [--project <key>] [--json]',
      'eight76 docs check --changed [--base <ref>] [--project <key>] [--json]',
    ],
  },
  commits: {
    about: 'Attributes commits to the Run that made them.',
    forms: [
      "eight76 commits record [<sha>] --run <runId>   Record a commit's files for attribution",
    ],
  },
  plans: {
    about: 'Moves planning folders into 876 and back, and reconciles records.',
    forms: [
      'eight76 plans import <folder> --project <id|key> [--issue <key>] [--goal <key|name>] [--prefer repo|876] [--continues <planId> | --supersedes <planId>] [--dry-run]   Import a planning folder into 876',
      'eight76 plans list --project <id|key> [--status open|all]   List Plan IDs, slugs, titles and status',
      'eight76 plans pull --project <id|key> [--status open|all] [--into plans/] [--force]   Write Plans to planning folders',
      'eight76 plans export <planId> <folder> --project <id|key> [--force]   Write a Plan to a planning folder',
      'eight76 plans reconcile --project <id|key> [--plan <id|key>] [--goal <key|name>] [--limit <1-100>] [--apply]   Reconcile Plan, Run, Brief, Decision and Goal records',
    ],
  },
  release: {
    about: 'Versions, publishes and checks releases.',
    forms: [
      'eight76 release status [unit]                  Show unreleased changes, proposed versions and who is behind',
      'eight76 release status <unit> --compare <a> <b>   Compare two versions or environments',
      'eight76 release prepare <unit...> [--version <0.x.y>] [--pre alpha] [--goal <goal>] [--commit] [--at <sha>]   Version the chosen units and create candidates in 876 Projects',
      '    --version <0.x.y>   Use this version instead of the proposal (one unit only)',
      '    --pre alpha         Prepare a prerelease for staging',
      '    --goal <goal>       Group the releases under a Goal',
      '    --commit            Also make the release commit (for agents and the daemon)',
      '    --at <sha>          Cut from an earlier commit on main',
      'eight76 release publish <unit...> [--npm]   Tag, pack and record the candidates. Never deploys',
      'eight76 release hotfix <unit> --from <tag>   Branch release/<unit>-<0.x> from a production tag and prepare a patch',
      'eight76 release impact <unit> [--create-goal]   Show direct and transitive consumers; optionally open a coordinated Goal',
      "eight76 release verify <unit> <version>   Print the command that checks an artifact's sha256",
    ],
  },
  deploy: {
    about: "Deploys a unit's release and records the deployment.",
    forms: [
      "eight76 deploy <unit> --env <env>   Deploy the unit's latest release (or --version) and record it",
      'eight76 deploy <unit> --env staging|production [--prod] [--version <v>] [--override-reason <text>] [--edition <edition>] [--run <runId>] [--project <id|key>]',
      '    --prod   Required for --env production',
      'eight76 deploy record --release <id> --env staging|production --provider netlify|vercel|other --url <url> --status started|succeeded|failed [--provider-id <id>] [--edition <edition>] [--override-reason <text>] [--project <id|key>]   Record a deployment made another way',
      'eight76 deploy rollback <unit> --env <env> [--to <version>] --reason <text> [--withdraw] --yes [--project <id|key>]',
    ],
  },
  check: {
    about: 'Runs the checks for the files changed in this repository.',
    forms: ['eight76 check --changed'],
  },
  routing: {
    about: 'Shows and sets which harness and model each role uses.',
    forms: operator('routing'),
  },
  policy: {
    about: "Shows and sets a project's development tracking policy.",
    forms: operator('policy'),
  },
  repos: {
    about: 'Registers the repositories that runs work in.',
    forms: operator('repos'),
  },
  projects: { about: 'Creates Projects.', forms: operator('projects') },
  goals: {
    about: 'Manages Goals, which group Issues toward a result.',
    forms: operator('goals'),
  },
  issues: { about: 'Manages Issues.', forms: operator('issues') },
  labels: { about: 'Manages Issue labels.', forms: operator('labels') },
  catalog: {
    about: 'Reads the AI catalog of models and harnesses.',
    forms: operator('catalog'),
  },
  executions: {
    about: 'Shows one worker run and how it ended.',
    forms: ['eight76 executions show <executionId> [--json]'],
  },
}

/** The words a form's second position accepts, such as `archive|restore`. */
function subcommandsOf(form: string): string[] {
  const token = form.split(' ')[2] ?? ''
  return /^[a-z][a-z0-9-]*(\|[a-z0-9-]+)*$/.test(token) ? token.split('|') : []
}

/** An indented line continues the form above it. */
function blocks(lines: readonly string[]): string[][] {
  const out: string[][] = []
  for (const line of lines) {
    if (line.startsWith(' ') && out.length) out.at(-1)!.push(line)
    else out.push([line])
  }
  return out
}

/** The forms of one command, or of one of its subcommands when it is named. */
function commandForms(name: string, subcommand: string | undefined): string[] {
  const all = blocks(COMMANDS[name]!.forms)
  const matching = subcommand
    ? all.filter(([form]) => subcommandsOf(form!).includes(subcommand))
    : []
  return (matching.length ? matching : all).flat()
}

/** Every subcommand a command's forms name. */
export function subcommands(name: string): string[] {
  return [...new Set(COMMANDS[name]!.forms.flatMap(subcommandsOf))]
}

const usageLines = (lines: readonly string[]) =>
  lines.map((line, index) => `${index === 0 ? 'Usage: ' : '       '}${line}`)

/** What `eight76 <command> [<subcommand>] --help` prints: the usage first. */
export function commandHelp(argv: readonly string[]): string[] | null {
  const [name, subcommand] = argv
  if (!name || !Object.hasOwn(COMMANDS, name)) return null
  return [
    ...usageLines(commandForms(name, subcommand)),
    '',
    COMMANDS[name]!.about,
  ]
}

/** The list of commands followed by every form. */
export function globalHelp(): string[] {
  return [
    `Usage: eight76 <${Object.keys(COMMANDS).join('|')}>`,
    ...Object.keys(COMMANDS).flatMap((name) =>
      commandForms(name, undefined).map((line) => `       ${line}`)
    ),
    'Run eight76 <command> --help for one command.',
  ]
}

/**
 * Answers `--help` and `-h`: the named command's usage, or the list of commands.
 * A name that is not a command is a usage error.
 */
export function runHelp(
  argv: readonly string[],
  out: { log(message: string): void }
): number {
  const help = commandHelp(argv)
  for (const line of help ?? globalHelp()) out.log(line)
  return help || argv[0]?.startsWith('-') ? 0 : 2
}
