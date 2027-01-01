import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { readState, withSessionStateLock } from './agent-session-state.js'
import {
  HARNESS_LAUNCH_PROFILES,
  type LaunchHarnessId,
} from './ai-catalog/seed/harnesses/launch-profiles.js'
import {
  harnessNameClaims,
  launchHarnessId,
  normalizeHarnessName,
} from './ai-catalog/seed/harnesses/harness-names.js'

export const PARENT_SESSION_ENV = 'PROJECTS_PARENT_SESSION'
export const BRIEF_ENV = 'PROJECTS_BRIEF_ID'
export const LAUNCHED_BY_ENV = 'PROJECTS_LAUNCHED_BY'
/**
 * PROJ-220: true only when this environment was built by eight76 delegate/run
 * for this process (delegation token, Brief, or the launch marker). A bare
 * PROJECTS_EXECUTION_ID / PROJECTS_PARENT_SESSION inherited from a shell,
 * tmux server or earlier session proves nothing and must not make a
 * person-started session another orchestrator's worker.
 */
export function isLaunchedEnv(
  env: Record<string, string | undefined>
): boolean {
  return Boolean(
    env.PROJECTS_EXECUTION_ID?.trim() &&
    (env.PROJECTS_DELEGATION_TOKEN?.trim() ||
      env[BRIEF_ENV]?.trim() ||
      env[LAUNCHED_BY_ENV]?.trim() === 'eight76')
  )
}
const RESUME_SOURCES = new Set(['resume', 'restart', 'clear', 'compact'])
/**
 * True when the environment marks a launcher-started or explicitly delegated
 * worker (delegation token, Brief, or `eight76` launch markers).
 */
export function isWorkerLaunchEnv(
  env: Record<string, string | undefined>
): boolean {
  return Boolean(
    isLaunchedEnv(env) ||
    env.PROJECTS_DELEGATION_TOKEN?.trim() ||
    env[BRIEF_ENV]?.trim()
  )
}
/**
 * The tool part of a session reference (`codex:<id>`): the launch id of a
 * tool with a launch profile, except Claude Code, whose references have
 * always read `claude-code`.
 */
export type HarnessKey =
  | 'claude-code'
  | Exclude<LaunchHarnessId, 'claude'>
  | (typeof HOOK_ONLY_HARNESSES)[number]
/**
 * Tools that 876 hooks into but has no launch profile for. Gemini CLI is
 * kept for its hooks and old sessions; the catalog no longer lists it.
 */
const HOOK_ONLY_HARNESSES = ['gemini'] as const
const refKeyOf = (id: LaunchHarnessId): HarnessKey =>
  id === 'claude' ? 'claude-code' : id
export type NativeRef = {
  harness: HarnessKey
  nativeSessionId: string
  agentId?: string
}
const harnesses: readonly HarnessKey[] = [
  ...(Object.keys(HARNESS_LAUNCH_PROFILES) as LaunchHarnessId[]).map(refKeyOf),
  ...HOOK_ONLY_HARNESSES,
]

/** The reference key of any name a tool is known by, else undefined. */
export function harnessRefKey(name: string): HarnessKey | undefined {
  const id = launchHarnessId(name)
  if (id) return refKeyOf(id)
  const bare = normalizeHarnessName(name)
  return HOOK_ONLY_HARNESSES.find(
    (key) => bare === key || bare === `${key}-cli`
  )
}
/**
 * The variables by which a tool marks its child processes. A variable belongs
 * here only when its tool's documentation or source shows that the tool sets it.
 */
const SESSION_VARIABLES: readonly (readonly [HarnessKey, readonly string[]])[] =
  [
    [
      'claude-code',
      [
        'CLAUDE_CODE_SESSION_ID',
        'CLAUDE_SESSION_ID',
        'CLAUDECODE',
        'CLAUDE_CODE_ENTRYPOINT',
        'CLAUDE_CODE_EXECPATH',
        'CLAUDE_PID',
      ],
    ],
    ['codex', ['CODEX_THREAD_ID', 'CODEX_SESSION_ID']],
    ['muse', ['MUSE_SESSION_ID']],
    ['opencode', ['OPENCODE_SESSION_ID', 'OPENCODE']],
    ['cursor', ['CURSOR_TRACE_ID']],
    ['gemini', ['GEMINI_SESSION_ID']],
  ]

/** The harness a child process runs under, from the variables it inherits. */
export function harnessFromEnv(
  env: Record<string, string | undefined> = process.env
): HarnessKey | undefined {
  return SESSION_VARIABLES.find(([, names]) =>
    names.some((name) => env[name])
  )?.[0]
}

/**
 * Removes the session variables of other tools when those of several are set.
 * A tool started inside another one inherits them, so a chat could act as the
 * session of the tool around it. The nearest tool above the process decides;
 * without an answer nothing is removed. Call it once, when a program starts.
 */
export async function dropOtherSessionVariables(
  env: Record<string, string | undefined> = process.env,
  startPid = process.ppid,
  io = processIO
): Promise<void> {
  const present = SESSION_VARIABLES.filter(([, names]) =>
    names.some((name) => env[name])
  )
  if (present.length < 2) return

  const own = await findHarnessProcess(undefined, startPid, io)
  if (!present.some(([harness]) => harness === own?.harness)) return

  for (const [harness, names] of present)
    if (harness !== own?.harness) for (const name of names) delete env[name]
}
/**
 * The harness ref of the conversation running this process, from its own
 * environment, when the harness exports both its kind and its session id.
 */
export function nativeRefFromEnv(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const harness = harnessFromEnv(env)
  const nativeSessionId =
    env.CODEX_THREAD_ID ||
    env.CODEX_SESSION_ID ||
    env.CLAUDE_SESSION_ID ||
    env.CLAUDE_CODE_SESSION_ID ||
    env.OPENCODE_SESSION_ID ||
    env.GEMINI_SESSION_ID
  if (!harness || !nativeSessionId?.trim()) return undefined
  return formatNativeRef({
    harness,
    nativeSessionId: nativeSessionId.trim(),
  })
}
export function formatNativeRef(ref: NativeRef): string {
  return `${ref.harness}:${ref.nativeSessionId}${ref.agentId ? `#${ref.agentId}` : ''}`
}
export function parseNativeRef(value: string): NativeRef | null {
  const match = /^([^:]+):([^:#\s]+)(?:#([^#\s]+))?$/.exec(value)
  if (!match || !harnesses.includes(match[1] as HarnessKey)) return null
  return {
    harness: match[1] as HarnessKey,
    nativeSessionId: match[2]!,
    ...(match[3] ? { agentId: match[3] } : {}),
  }
}
export function parseParentSession(
  value: string | undefined
): { executionId: string } | { nativeRef: NativeRef } | null {
  if (!value) return null
  if (/^agex_[A-Za-z0-9_-]+$/.test(value)) return { executionId: value }
  const ref = parseNativeRef(value)
  return ref ? { nativeRef: ref } : null
}
export type PidEntry = {
  pid: number
  startTime: string
  harness: HarnessKey
  nativeSessionId: string
  nativeRef: string
  executionId: string | null
  cwd: string
  registeredAt: number
  rexBlock?: string
  /** The tool folder of the session; it never leaves the machine. */
  configDir?: string
}
export const pidRegistryDir = (homeDir: string) => join(homeDir, '.876', 'pids')
/** Injectable process I/O keeps ancestry tests independent of the host. */
export type ProcessIO = {
  readFile: (path: string) => Promise<string>
  exec: (file: string, args: string[]) => Promise<string>
  platform: string
}
const execute = promisify(execFile)
const processIO: ProcessIO = {
  readFile: (path) => readFile(path, 'utf8'),
  exec: async (file, args) =>
    (await execute(file, args, { timeout: 500, maxBuffer: 65536 })).stdout,
  platform: process.platform,
}
async function processInfo(pid: number, io: ProcessIO) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null
  try {
    if (io.platform === 'linux') {
      const stat = await io.readFile(`/proc/${pid}/stat`)
      const end = stat.lastIndexOf(')')
      const fields = stat
        .slice(end + 2)
        .trim()
        .split(/\s+/)
      return {
        parent: Number(fields[1]),
        start: fields[19] ?? null,
        name: stat.slice(stat.indexOf('(') + 1, end),
      }
    }
    if (io.platform === 'darwin') {
      const start = Date.parse(
        (await io.exec('ps', ['-o', 'lstart=', '-p', String(pid)])).trim()
      )
      return {
        parent: Number(
          (await io.exec('ps', ['-o', 'ppid=', '-p', String(pid)])).trim()
        ),
        start: Number.isFinite(start) ? String(start) : null,
        name: (await io.exec('ps', ['-o', 'comm=', '-p', String(pid)])).trim(),
      }
    }
  } catch {
    /* Exited processes and unavailable process inspection are no match. */
  }
  return null
}
export async function processStartTime(
  pid: number,
  io = processIO
): Promise<string | null> {
  return (await processInfo(pid, io))?.start ?? null
}
export async function parentPid(
  pid: number,
  io = processIO
): Promise<number | null> {
  return (await processInfo(pid, io))?.parent || null
}
/** Every name each tool is known by, from its launch profile and catalog entry. */
const processNames = new Map<HarnessKey, Set<string>>()
for (const [name, id] of harnessNameClaims())
  if (id !== 'ambiguous') {
    const key = refKeyOf(id)
    processNames.set(key, (processNames.get(key) ?? new Set()).add(name))
  }
for (const key of HOOK_ONLY_HARNESSES) processNames.set(key, new Set([key]))
// The wrapper of a second Claude Code account.
processNames.get('claude-code')?.add('claude2')

const nodePackages: Partial<Record<HarnessKey, RegExp>> = {
  'claude-code': /\/@anthropic-ai\/claude-code\/.*cli\.js$/,
  codex: /\/@openai\/codex\/.*codex\.js$/,
  gemini: /\/@google\/gemini-cli\/.*(?:index|gemini)\.js$/,
  cursor: /\/(?:@cursor\/|cursor-agent\/).*\.(?:m?js|cjs)$/,
  opencode: /\/opencode[^/]*\/.*\.(?:m?js|cjs)$/,
  agy: /\/(?:agy|antigravity)[^/]*\/.*\.(?:m?js|cjs)$/,
}
/** The native installer of Claude Code names its binary after the version. */
const NATIVE_CLAUDE = /(?:^|\/)claude\/versions\/\d[^/]*$/

/** The tool a process or script name belongs to, as `claude`, `codex-1.2.exe` or `grok-bin`. */
function processHarness(name: string): HarnessKey | undefined {
  if (NATIVE_CLAUDE.test(name)) return 'claude-code'
  const own = basename(name)
  // The desktop app, which is not Claude Code.
  if (own === 'Claude') return undefined
  const bare = normalizeHarnessName(own)
    .replace(/\.(?:exe|m?js|cjs)$/, '')
    .replace(/(?:-bin)?(?:-\d[\w.-]*)?$/, '')
  for (const [key, names] of processNames) if (names.has(bare)) return key
  return undefined
}

const INTERPRETER = /^(?:node|nodejs|bun|deno|python3?)(?:$|-)/

/**
 * The tool a process runs: its command name, its first argument, or the
 * package or script an interpreter runs. A version as the whole name says
 * nothing; the path in the first argument tells whose version it is.
 */
export function matchHarnessProcess(
  comm: string,
  args: readonly string[]
): HarnessKey | null {
  const direct = processHarness(comm) ?? processHarness(args[0] ?? '')
  if (direct) return direct
  if (![comm, args[0] ?? ''].some((name) => INTERPRETER.test(basename(name))))
    return null
  const script = args.slice(1).find((part) => part && !part.startsWith('-'))
  if (!script) return null
  for (const [key, pattern] of Object.entries(nodePackages))
    if (pattern?.test(script)) return key as HarnessKey
  return processHarness(script) ?? null
}

const HOST_SUBCOMMANDS = new Set(['rc', 'remote-control'])
const CHAT_FLAGS = new Set(['-p', '--print', '--sdk-url'])
/** Servers of other tools that hold many sessions in one process. */
const SERVER_SUBCOMMANDS: Partial<Record<HarnessKey, string>> = {
  codex: 'app-server',
  opencode: 'serve',
}
/**
 * Flags of Claude Code that take a value (`claude --help`, 2.1.358, and
 * code.claude.com/docs/en/cli-reference). The word after one of them is never
 * a subcommand, also where the value is optional.
 */
const VALUE_FLAGS = new Set([
  '--agent',
  '--agents',
  '--append-system-prompt',
  '--append-system-prompt-file',
  '--autocompact',
  '--cloud',
  '-d',
  '--debug',
  '--debug-file',
  '--effort',
  '--environment',
  '--fallback-model',
  '--from-pr',
  '--input-format',
  '--json-schema',
  '--max-budget-usd',
  '--max-turns',
  '--model',
  '-n',
  '--name',
  '--output-format',
  '--permission-mode',
  '--permission-prompt-tool',
  '--permission-prompts',
  '--plugin-url',
  '--prompt-suggestions',
  '--remote-control',
  '--remote-control-session-name-prefix',
  '-r',
  '--resume',
  '--session-id',
  '--setting-sources',
  '--settings',
  '--system-prompt',
  '--system-prompt-file',
  '--system-prompt-snapshot',
  '--teleport',
  '-w',
  '--worktree',
])
/** Flags that take every word up to the next flag. */
const LIST_FLAGS = new Set([
  '--add-dir',
  '--allowedTools',
  '--allowed-tools',
  '--betas',
  '--disallowedTools',
  '--disallowed-tools',
  '--file',
  '--mcp-config',
  '--plugin-dir',
  '--tools',
])

/** True when the first word that is no flag and no flag's value names the host. */
function runsRemoteControl(args: readonly string[]): boolean {
  let values = 0
  for (const arg of args.slice(1)) {
    if (arg.startsWith('-'))
      values = LIST_FLAGS.has(arg) ? Infinity : VALUE_FLAGS.has(arg) ? 1 : 0
    else if (values > 0) values--
    // Any other word is a prompt, which can hold these names too.
    else return HOST_SUBCOMMANDS.has(arg)
  }
  return false
}

/**
 * True for a process that serves many sessions (`claude remote-control`,
 * `codex app-server`, `opencode serve`). It is never the process of one
 * session.
 */
export function isSharedHost(
  harness: HarnessKey,
  args: readonly string[]
): boolean {
  const server = SERVER_SUBCOMMANDS[harness]
  if (server) return args.includes(server)
  return (
    harness === 'claude-code' &&
    !args.some((arg) => CHAT_FLAGS.has(arg)) &&
    runsRemoteControl(args)
  )
}

/** The command line of a process, or null when it cannot be read. */
async function processArgs(
  pid: number,
  io: ProcessIO
): Promise<string[] | null> {
  try {
    return io.platform === 'linux'
      ? (await io.readFile(`/proc/${pid}/cmdline`)).split('\0').filter(Boolean)
      : (await io.exec('ps', ['-ww', '-o', 'command=', '-p', String(pid)]))
          .split(/\s+/)
          .filter(Boolean)
  } catch {
    return null
  }
}

/**
 * True for a process that no search for a session may pass or return: a
 * shared host, or one that could be a shared host because only its command
 * line tells and that cannot be read.
 */
function endsSearch(name: string, args: string[] | null): boolean {
  if (args) {
    const harness = matchHarnessProcess(name, args)
    return harness !== null && isSharedHost(harness, args)
  }
  const tool = processHarness(name)
  return (
    tool === 'claude-code' ||
    (tool !== undefined && tool in SERVER_SUBCOMMANDS) ||
    // The native installer names the process after its version, npm after node.
    /^\d+\.\d/.test(name) ||
    INTERPRETER.test(basename(name))
  )
}

export type HarnessProcess = {
  pid: number
  harness: HarnessKey
  args: string[]
}

/**
 * The nearest process at or above `startPid` that runs one session of the
 * tool, or of any tool when none is named. A shared host ends the search:
 * what runs under it belongs to one of its chats, never to it or to anything
 * above it.
 */
export async function findHarnessProcess(
  harness: HarnessKey | undefined,
  startPid = process.ppid,
  io = processIO
): Promise<HarnessProcess | null> {
  let pid: number | null = startPid
  const seen = new Set<number>()
  for (let depth = 0; pid && depth < 20 && !seen.has(pid); depth++) {
    seen.add(pid)
    const info = await processInfo(pid, io)
    if (!info) break
    const args = await processArgs(pid, io)
    if (endsSearch(info.name, args)) return null
    const matched = matchHarnessProcess(info.name, args ?? [])
    if (matched && (!harness || matched === harness))
      return { pid, harness: matched, args: args ?? [] }
    pid = info.parent
  }
  return null
}

export async function findHarnessPid(
  harness: HarnessKey,
  startPid = process.ppid,
  io = processIO
): Promise<number | null> {
  return (await findHarnessProcess(harness, startPid, io))?.pid ?? null
}
/**
 * One writer of a process's entry at a time. A hook of a conversation that has
 * ended can run while the next one registers under the same process.
 */
const withPidLock = <T>(
  homeDir: string,
  pid: number,
  work: () => Promise<T>
): Promise<T> => withSessionStateLock(homeDir, `pid-${pid}`, work)

async function writePidEntry(homeDir: string, entry: PidEntry): Promise<void> {
  await mkdir(pidRegistryDir(homeDir), { recursive: true, mode: 0o700 })
  const file = join(pidRegistryDir(homeDir), `${entry.pid}.json`)
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(tmp, JSON.stringify(entry), { mode: 0o600 })
    await rename(tmp, file)
  } finally {
    await rm(tmp, { force: true })
  }
}
export async function registerPid(
  homeDir: string,
  entry: PidEntry
): Promise<void> {
  await withPidLock(homeDir, entry.pid, () => writePidEntry(homeDir, entry))
}
const deletePidEntry = (homeDir: string, pid: number) =>
  rm(join(pidRegistryDir(homeDir), `${pid}.json`), { force: true })
export async function removePidEntry(
  homeDir: string,
  pid: number
): Promise<void> {
  await withPidLock(homeDir, pid, () => deletePidEntry(homeDir, pid))
}
export async function readPidEntry(
  homeDir: string,
  pid: number,
  io = processIO
): Promise<PidEntry | null> {
  try {
    const entry: PidEntry = JSON.parse(
      await readFile(join(pidRegistryDir(homeDir), `${pid}.json`), 'utf8')
    )
    if (
      entry.pid === pid &&
      entry.startTime &&
      entry.startTime === (await processStartTime(pid, io)) &&
      parseNativeRef(entry.nativeRef)
    ) {
      if (
        entry.harness !== 'claude-code' &&
        !(entry.harness in SERVER_SUBCOMMANDS)
      )
        return entry
      const args = await processArgs(pid, io)
      // Nobody can tell now whose process this is; a later read may.
      if (!args) return null
      // Older versions registered a shared host as one of its sessions.
      if (!isSharedHost(entry.harness, args)) return entry
    }
    await deletePidEntry(homeDir, pid)
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'ENOENT' &&
      !(error instanceof SyntaxError)
    )
      throw error
    if (error instanceof SyntaxError) await deletePidEntry(homeDir, pid)
  }
  return null
}
/**
 * Changes the entry of a process only while it still names `nativeSessionId`,
 * so that a late caller never brings an ended conversation back.
 */
export async function updatePidEntry(
  homeDir: string,
  pid: number,
  nativeSessionId: string,
  change: Partial<PidEntry>
): Promise<void> {
  await withPidLock(homeDir, pid, async () => {
    const entry = await readPidEntry(homeDir, pid)
    if (entry?.nativeSessionId === nativeSessionId)
      await writePidEntry(homeDir, {
        ...entry,
        ...change,
        pid: entry.pid,
        startTime: entry.startTime,
      })
  })
}
/**
 * The entry of the nearest registered session above a process. A shared host
 * ends the search, as in `findHarnessProcess`: a chat under it is no part of
 * the chat that started the host.
 */
export async function resolveAncestorEntry(
  homeDir: string,
  opts: { startPid?: number; excludePid?: number } = {},
  io = processIO
): Promise<PidEntry | null> {
  let pid: number | null = opts.startPid ?? process.ppid
  const seen = new Set<number>()
  for (let depth = 0; pid && depth < 20 && !seen.has(pid); depth++) {
    seen.add(pid)
    const info = await processInfo(pid, io)
    if (!info) break
    if (pid !== opts.excludePid) {
      const entry = await readPidEntry(homeDir, pid, io)
      if (entry) return entry
      if (endsSearch(info.name, await processArgs(pid, io))) return null
    }
    pid = info.parent
  }
  return null
}
export async function resolveLineage(
  opts: {
    env: Record<string, string | undefined>
    homeDir: string
    selfNativeRef?: string
    selfHarnessPid?: number
    /** Hook SessionStart source (`startup`, `resume`, `clear`, `compact`, `restart`). */
    source?: string
  },
  io = processIO
): Promise<
  | { kind: 'managed'; executionId: string; briefId?: string }
  | {
      kind: 'parent'
      parent: { executionId: string } | { nativeRef: NativeRef }
      briefId?: string
      source: 'env' | 'ancestry'
    }
  | { kind: 'none'; briefId?: string }
> {
  const brief = opts.env[BRIEF_ENV] ? { briefId: opts.env[BRIEF_ENV] } : {}
  const executionId = opts.env.PROJECTS_EXECUTION_ID
  if (executionId && isLaunchedEnv(opts.env))
    return {
      kind: 'managed',
      executionId,
      ...brief,
    }
  const workerEnv = isWorkerLaunchEnv(opts.env)
  const isResumed = Boolean(opts.source && RESUME_SOURCES.has(opts.source))
  // A resumed or restarted interactive session is never a delegated worker of
  // an earlier session via inherited environment or ancestry.
  if (isResumed && !workerEnv) return { kind: 'none', ...brief }

  const selfRef = opts.selfNativeRef ? parseNativeRef(opts.selfNativeRef) : null
  const parent = parseParentSession(opts.env[PARENT_SESSION_ENV])
  const ancestor = await resolveAncestorEntry(
    opts.homeDir,
    { excludePid: opts.selfHarnessPid },
    io
  )
  const sameHarnessParent = Boolean(
    parent &&
    'nativeRef' in parent &&
    selfRef &&
    parent.nativeRef.harness === selfRef.harness
  )
  if (
    parent &&
    ('nativeRef' in parent
      ? formatNativeRef(parent.nativeRef) !== opts.selfNativeRef &&
        (!sameHarnessParent || workerEnv)
      : !executionId) &&
    // Hooks export their own ref for their shell's descendants. When the
    // process tree confirms that ref, the hook must match a launch intent.
    (!ancestor ||
      brief.briefId ||
      ('nativeRef' in parent
        ? formatNativeRef(parent.nativeRef) !== ancestor.nativeRef
        : parent.executionId !== ancestor.executionId))
  )
    return { kind: 'parent', parent, source: 'env', ...brief }
  if (ancestor && ancestor.nativeRef !== opts.selfNativeRef)
    return {
      kind: 'parent',
      // Keep the native ref even after the ancestor has been bound. It
      // identifies the local state containing the orchestrator's launch intent.
      parent: { nativeRef: parseNativeRef(ancestor.nativeRef)! },
      source: 'ancestry',
      ...brief,
    }
  return { kind: 'none', ...brief }
}

/** The session-start/attempt `parent` input for a resolved lineage parent. */
export function parentInput(
  parent: { executionId: string } | { nativeRef: NativeRef }
): { sessionId: string } | { nativeRef: string } {
  return 'executionId' in parent
    ? { sessionId: parent.executionId }
    : { nativeRef: formatNativeRef(parent.nativeRef) }
}

const UUID_MACHINE_ID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const T3_INTERPRETERS = new Set(['node', 'bun', 'deno', 'python', 'python3'])
const MAX_T3_ANCESTOR_DEPTH = 8

/** Reads ~/.876/machine-id when present and valid without creating one. */
export async function readMachineId(homeDir: string): Promise<string | null> {
  try {
    const existing = (
      await readFile(join(homeDir, '.876', 'machine-id'), 'utf8')
    ).trim()
    return UUID_MACHINE_ID.test(existing) ? existing : null
  } catch {
    return null
  }
}

/** Extracts the T3 thread id from process env when present. */
export function readT3EnvThreadRef(
  env: Record<string, string | undefined>
): string | undefined {
  const value = env.T3_THREAD_ID?.trim() || env.T3CODE_THREAD_ID?.trim() || ''
  return value ? value.slice(0, 200) : undefined
}

/** True when a process is the T3 server/CLI host itself (not `t3-resource-monitor`). */
export function isT3ServeProcess(proc: {
  name: string
  args?: readonly string[]
}): boolean {
  const args = proc.args ?? []
  const own = basename(args[0] ?? proc.name)
  if (/^t3$/.test(proc.name) || /^t3$/.test(own)) return true
  if (!T3_INTERPRETERS.has(proc.name) && !T3_INTERPRETERS.has(own)) return false
  const script = basename(
    args.find((arg, index) => index > 0 && !arg.startsWith('-')) ?? ''
  )
  return /^t3(?:\.m?js)?$/.test(script)
}

/** Walks up `pid`'s parent chain and returns true when an ancestor is the T3 server. */
export async function hasT3Ancestor(
  pid: number,
  options: {
    root?: string
    platform?: NodeJS.Platform
    psCommand?: (
      pid: number
    ) => Promise<{ ppid: number; args: string[] } | null>
  } = {}
): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  const plat = options.platform ?? process.platform
  const root = options.root ?? '/proc'
  const seen = new Set<number>([pid])

  const readNode = async (
    targetPid: number
  ): Promise<{ ppid: number; name: string; args: string[] } | null> => {
    if (plat === 'linux') {
      try {
        const stat = await readFile(
          join(root, String(targetPid), 'stat'),
          'utf8'
        )
        const end = stat.lastIndexOf(')')
        const name = stat.slice(stat.indexOf('(') + 1, end)
        const fields = stat
          .slice(end + 2)
          .trim()
          .split(/\s+/)
        const ppid = Number(fields[1])
        const args = (
          await readFile(
            join(root, String(targetPid), 'cmdline'),
            'utf8'
          ).catch(() => '')
        )
          .split('\0')
          .filter(Boolean)
        return { ppid, name, args }
      } catch {
        return null
      }
    }
    if (plat === 'darwin') {
      try {
        if (options.psCommand) {
          const info = await options.psCommand(targetPid)
          return info
            ? {
                ppid: info.ppid,
                name: basename(info.args[0] ?? ''),
                args: info.args,
              }
            : null
        }
        const out = (
          await execute(
            'ps',
            ['-o', 'ppid=,command=', '-p', String(targetPid)],
            { timeout: 500, maxBuffer: 65536 }
          )
        ).stdout.trim()
        const match = /^(\d+)\s+(.*)$/.exec(out)
        if (!match) return null
        const args = match[2]!.trim().split(/\s+/).filter(Boolean)
        return {
          ppid: Number(match[1]),
          name: basename(args[0] ?? ''),
          args,
        }
      } catch {
        return null
      }
    }
    return null
  }

  const self = await readNode(pid)
  let nextPid = self?.ppid ?? 0
  for (
    let depth = 0;
    depth < MAX_T3_ANCESTOR_DEPTH && nextPid > 0 && !seen.has(nextPid);
    depth++
  ) {
    seen.add(nextPid)
    const ancestor = await readNode(nextPid)
    if (!ancestor) break
    if (isT3ServeProcess(ancestor)) return true
    nextPid = ancestor.ppid
  }
  return false
}

/**
 * Maps a PROJECTS_PARENT_SESSION value to the 876 execution it names. An
 * execution id is returned as is. A harness ref (`claude-code:<id>[#agent]`)
 * is resolved through the local hook state the harness hooks write
 * (`~/.876/sessions/<nativeId>.json`), then through `lookupNativeRef` (a live
 * API lookup) when given. `isLive` rejects a locally bound execution that has
 * ended so a stale binding never becomes a parent.
 */
export async function resolveParentSessionExecution(
  homeDir: string,
  value: string | undefined,
  opts: {
    readSessionState?: (
      homeDir: string,
      nativeId: string
    ) => Promise<{
      sessionId?: string
      children?: Record<string, string>
    } | null>
    lookupNativeRef?: (nativeRef: string) => Promise<string | null>
    isLive?: (executionId: string) => Promise<boolean>
  } = {}
): Promise<string | null> {
  const parsed = parseParentSession(value?.trim())
  if (!parsed) return null
  if ('executionId' in parsed) return parsed.executionId
  const { nativeSessionId, agentId } = parsed.nativeRef
  const readSessionState = opts.readSessionState ?? readState
  const state = await readSessionState(homeDir, nativeSessionId).catch(
    () => null
  )
  const bound = agentId ? state?.children?.[agentId] : state?.sessionId
  if (bound && (!opts.isLive || (await opts.isLive(bound).catch(() => true))))
    return bound
  return (
    (await opts
      .lookupNativeRef?.(formatNativeRef(parsed.nativeRef))
      .catch(() => null)) ?? null
  )
}

/** Depth-first search of a session tree for the newest live session with `nativeRef`. */
export function findLiveSessionByNativeRef<
  T extends {
    id: string
    nativeRef?: string | null
    state?: string
    endedAt?: unknown
    children?: T[]
  },
>(sessions: readonly T[], nativeRef: string): T | null {
  for (const session of sessions) {
    if (
      session.nativeRef === nativeRef &&
      session.state !== 'ended' &&
      session.endedAt == null
    )
      return session
    const child = session.children?.length
      ? findLiveSessionByNativeRef(session.children, nativeRef)
      : null
    if (child) return child
  }
  return null
}
