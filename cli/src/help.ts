/** Every command of `eight76` with its subcommands; each answers `--help`. */
export const COMMAND_TABLE: Readonly<Record<string, readonly string[]>> = {
  accounts: [
    'list',
    'add',
    'map',
    'link',
    'claim',
    'disable',
    'enable',
    'detect',
    'set-window',
    'keepalive',
    'import-profiles',
  ],
  cancel: [],
  catalog: ['search', 'families', 'family', 'developers'],
  check: ['live-view'],
  children: [],
  claim: [],
  commits: ['record'],
  connect: [],
  daemon: ['run', 'start', 'stop', 'restart', 'status', 'install', 'uninstall'],
  delegate: [],
  deploy: ['record', 'rollback'],
  docs: ['list', 'search', 'reference', 'errors', 'coverage', 'check'],
  doctor: [],
  executions: ['show'],
  fleet: ['status'],
  goals: ['list', 'show', 'create', 'update', 'delete'],
  guidance: ['sync', 'check', 'diff', 'import-repo'],
  handoff: ['create', 'list', 'show', 'key', 'revoke', 'close'],
  heavy: ['queue', 'stats'],
  hook: [],
  issues: ['list', 'show', 'create', 'update'],
  keepalive: ['status'],
  knowledge: ['sync'],
  labels: ['list', 'create', 'update', 'delete'],
  login: [],
  mcp: ['discover', 'status', 'doctor', 'sync', 'ensure'],
  models: [],
  offline: ['sync'],
  plans: ['import', 'list', 'pull', 'export', 'reconcile'],
  policy: ['show', 'set'],
  projects: ['create'],
  recipe: [],
  release: ['status', 'prepare', 'publish', 'hotfix', 'impact', 'verify'],
  reparent: [],
  repos: ['add', 'set'],
  restart: [],
  resume: [],
  routing: ['show', 'set'],
  run: ['finalize'],
  runs: ['close-finished'],
  setup: [],
  software: ['sync'],
  t3: ['connect'],
  usage: ['snapshot', 'check', 'classify', 'show'],
  wait: [],
  watch: [],
}

/** `--help` or `-h` among the command's own arguments, not the ones after `--`. */
export function helpRequested(argv: readonly string[]): boolean {
  const end = argv.indexOf('--')
  return (end < 0 ? argv : argv.slice(0, end)).some(
    (arg) => arg === '--help' || arg === '-h'
  )
}

/** A usage line and the indented lines that describe its options. */
function usageEntries(lines: readonly string[]): string[][] {
  const entries: string[][] = []
  // The first line only lists the command names.
  for (const line of lines.slice(1)) {
    const indent = line.length - line.trimStart().length
    if (indent > 7 && entries.length) entries.at(-1)!.push(line)
    else entries.push([line.trimStart().replace(/^eight76 /, '')])
  }
  return entries
}

/**
 * The usage of the command `argv` names, taken from the full usage lines: the
 * subcommand's own lines when it has some, else the command's. Null when the
 * command does not exist.
 */
export function commandUsage(
  argv: readonly string[],
  lines: readonly string[]
): string[] | null {
  const [group, subcommand] = argv.filter((arg) => !arg.startsWith('-'))
  if (!group) return [...lines]
  if (!Object.hasOwn(COMMAND_TABLE, group)) return null
  const entries = usageEntries(lines)
  const named = (words: string) =>
    entries.filter(
      ([first]) => first === words || first!.startsWith(`${words} `)
    )
  const own = subcommand ? named(`${group} ${subcommand}`) : []
  const found = own.length ? own : named(group)
  return found.flatMap(([first, ...rest], index) => [
    `${index === 0 ? 'Usage:' : '      '} eight76 ${first}`,
    ...rest,
  ])
}
