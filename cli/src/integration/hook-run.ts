import { configDirField } from '../daemon/session-artifacts.js'
import {
  cursorOf,
  fleetDigestFor,
  type AgentSessionParentInput,
} from '@876/projects'
import {
  createConnectServiceCredential,
  readConnectAccessToken,
  readCredentials,
} from './credentials.js'
import { readProjectManifest } from '../project-manifest.js'
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import {
  findHarnessPid,
  processStartTime,
  registerPid,
  updatePidEntry,
  removePidEntry,
  resolveLineage,
  isLaunchedEnv,
  isWorkerLaunchEnv,
  formatNativeRef,
  parentInput,
  readMachineId,
  readT3EnvThreadRef,
} from '@876/projects/agent-lineage'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import {
  daemonEntryOf,
  daemonWatchesPid,
  startDaemonForHook,
  watchWithDaemon,
} from '../daemon/hook.js'
import { hasT3Ancestor } from '../daemon/observer.js'
import { OFFLINE_EXECUTION_ENV } from '../daemon/child-env.js'
import { readOfflineExecution } from '../daemon/offline-executions.js'
import { GUIDANCE_NUDGE } from './hook-config.js'
import {
  STOP_NOTICE_LEAD,
  TERMINAL_NOTICE_KINDS,
  delegatingUntil,
  isDelegating,
  noticeBlock,
} from './hook-notices.js'
import type { AgentActivityKind } from '@876/projects/agent-activity'
import { deriveToolActivity, planActivity } from './hook-activity.js'
import {
  readHookIdentity,
  subagentMeta,
  transcriptModel,
} from './hook-identity.js'
import {
  createHookClient,
  createHookSessionApi,
  type HookEndInput,
  type HookSessionApi,
} from './hook-client.js'
import {
  extractSessionId,
  isSessionStartTool,
  applyTaskTool,
  isAgentTool,
  isDelegateTool,
  isProjectsTool,
  mapNativeTodos,
  normalizeHookPayload,
  type HookEvent,
  type HookHarness,
} from './hook-normalize.js'
import {
  readState,
  removeState,
  updateState,
  withSessionStateLock,
  writeState,
  type SessionState,
} from '@876/projects/agent-session-state'
import { todoReminder } from './hook-todos.js'

/** Hard ceiling for any hook invocation. Harness timeouts are larger. */
export const HOOK_TIMEOUT_MS = 8000

/** A delegate harness CLI that a Bash command starts directly. */
export interface DelegateLaunch {
  /** Launch-profile id of the harness (`codex`, `claude`, `cursor`, …). */
  harness: string
  /**
   * The simple command that starts it, from the harness binary onward, with
   * shell quoting removed. Not redacted: callers must redact before storing.
   */
  command: string
}

/**
 * Which delegate harness a PreToolUse Bash payload starts, or null. Detection
 * only: no hook denies a tool call, and Phase 03 records the launch intent.
 */
export function detectDelegateLaunch(payload: unknown): DelegateLaunch | null {
  if (!payload || typeof payload !== 'object') return null
  const input = payload as {
    tool_name?: unknown
    tool_input?: { command?: unknown }
  }
  if (
    input.tool_name !== 'Bash' ||
    typeof input.tool_input?.command !== 'string'
  )
    return null
  return launchesDelegate(input.tool_input.command)
}

const WRAPPERS = new Set([
  'env',
  'nohup',
  'sudo',
  'time',
  'nice',
  'exec',
  'command',
  'setsid',
  'stdbuf',
  'timeout',
  'xargs',
])
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash'])

// Only the program each simple command runs is checked, so quoted text that
// merely mentions a delegate CLI (grep, echo, commit messages) is not a launch.
// Every simple command is checked on its own: a tracked launch elsewhere in
// the same Bash invocation does not hide an unrelated raw launch.
function launchesDelegate(source: string, depth = 0): DelegateLaunch | null {
  if (depth > 4) return null
  const { commands, substitutions } = splitShell(source)
  for (const inner of substitutions) {
    const found = launchesDelegate(inner, depth + 1)
    if (found) return found
  }
  for (const rawWords of commands) {
    const words = withoutRedirections(rawWords)
    let i = 0
    const skipOptions = () => {
      while (
        i < words.length &&
        (words[i]!.startsWith('-') ||
          /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]!) ||
          /^\d+(?:\.\d+)?[smhd]?$/.test(words[i]!))
      )
        i++
    }
    while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]!)) i++
    while (i < words.length && WRAPPERS.has(basename(words[i]!))) {
      i++
      skipOptions()
    }
    const name = basename(words[i] ?? '')
    const args = words.slice(i + 1)
    if (name === 'eight76') continue
    if (SHELLS.has(name)) {
      const flag = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg))
      const found =
        flag >= 0 ? launchesDelegate(args[flag + 1] ?? '', depth + 1) : null
      if (found) return found
      continue
    }
    const profiles = Object.entries(HARNESS_LAUNCH_PROFILES)
    const match = profiles.find(([, entry]) => entry.binaries.includes(name))
    if (!match) continue
    const [harness, profile] = match
    const { help, version, readOnly, models } = profile.probes
    const sameArgs = (probe: readonly string[]) =>
      probe.length === args.length &&
      probe.every((arg, index) => arg === args[index])
    // Read-only subcommands (`models`, `mcp list`) accept further arguments;
    // flag probes such as --help or -v must match exactly.
    const subcommandProbe = (probe: readonly string[]) =>
      !probe[0]!.startsWith('-') &&
      probe.every((arg, index) => arg === args[index])
    const isProbe = [
      help,
      version,
      ...(models ? [models.args] : []),
      ...readOnly,
    ].some((probe) => sameArgs(probe) || subcommandProbe(probe))
    if (!isProbe) return { harness, command: words.slice(i).join(' ') }
  }
  return null
}

const REDIRECTION = /^(?:\d*|&)(?:>>?&?|<&?|<>)(.*)$/

// Redirections (`2>&1`, `>/dev/null`, `</dev/null`, `> file`) are not arguments.
function withoutRedirections(words: string[]): string[] {
  const kept: string[] = []
  for (let i = 0; i < words.length; i++) {
    const match = REDIRECTION.exec(words[i]!)
    if (!match) kept.push(words[i]!)
    else if (!match[1] && !/&$/.test(words[i]!)) i++
  }
  return kept
}

function basename(word: string): string {
  return word.slice(word.lastIndexOf('/') + 1)
}

/**
 * Splits shell source into simple commands (words with quotes removed) and
 * the bodies of $(…) and `…` substitutions, which are checked separately.
 */
function splitShell(source: string): {
  commands: string[][]
  substitutions: string[]
} {
  const commands: string[][] = []
  const substitutions: string[] = []
  let words: string[] = []
  let word = ''
  let inWord = false
  let quote: "'" | '"' | null = null
  const heredocs: { delimiter: string; stripTabs: boolean; quoted: boolean }[] =
    []
  const endWord = () => {
    if (inWord) words.push(word)
    word = ''
    inWord = false
  }
  const endCommand = () => {
    endWord()
    if (words.length) commands.push(words)
    words = []
  }
  const readSubstitution = (start: number): number => {
    let level = 1
    let i = start
    let inner: "'" | '"' | null = null
    for (; i < source.length; i++) {
      const c = source[i]!
      if (inner) {
        if (c === inner) inner = null
      } else if (c === "'" || c === '"') inner = c
      else if (c === '(') level++
      else if (c === ')' && --level === 0) break
    }
    substitutions.push(source.slice(start, i))
    return i
  }
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (quote === "'") {
      if (c === "'") quote = null
      else word += c
      continue
    }
    if (c === '$' && source[i + 1] === '(') {
      i = readSubstitution(i + 2)
      inWord = true
      continue
    }
    if (c === '`') {
      const end = source.indexOf('`', i + 1)
      const stop = end < 0 ? source.length : end
      substitutions.push(source.slice(i + 1, stop))
      i = stop
      inWord = true
      continue
    }
    if (quote === '"') {
      if (c === '"') quote = null
      else if (c === '\\' && i + 1 < source.length) word += source[++i]
      else word += c
      continue
    }
    if (c === '<' && source[i + 1] === '<' && source[i + 2] !== '<') {
      const match = source
        .slice(i)
        .match(/^<<(-?)[ \t]*((?:'[^']*'|"[^"]*"|\\.|[^\s;&|<>])+)/)
      if (match) {
        endWord()
        const raw = match[2]!
        heredocs.push({
          delimiter: raw.replace(/['"]/g, '').replace(/\\(.)/g, '$1'),
          stripTabs: match[1] === '-',
          quoted: /['"\\]/.test(raw),
        })
        i += match[0].length - 1
        continue
      }
    }
    if (c === "'" || c === '"') {
      quote = c
      inWord = true
    } else if (c === '\\' && i + 1 < source.length) {
      word += source[++i]
      inWord = true
    } else if (/\s/.test(c)) {
      if (c === '\n') {
        endCommand()
        for (const heredoc of heredocs.splice(0)) {
          let cursor = i + 1
          while (cursor < source.length) {
            const newline = source.indexOf('\n', cursor)
            const end = newline < 0 ? source.length : newline
            const line = source.slice(cursor, end)
            if (
              (heredoc.stripTabs ? line.replace(/^\t+/, '') : line) ===
              heredoc.delimiter
            ) {
              i = end
              break
            }
            if (!heredoc.quoted) {
              for (let j = cursor; j < end; j++) {
                if (source[j] === '\\') j++
                else if (source[j] === '$' && source[j + 1] === '(')
                  j = readSubstitution(j + 2)
                else if (source[j] === '`') {
                  const close = source.indexOf('`', j + 1)
                  if (close >= 0) {
                    substitutions.push(source.slice(j + 1, close))
                    j = close
                  }
                }
              }
            }
            i = end
            cursor = end + 1
          }
        }
      } else endWord()
    } else if (
      c === '&' &&
      (source[i - 1] === '>' || source[i - 1] === '<' || source[i + 1] === '>')
    ) {
      // Part of a redirection (2>&1, &>file), not a command separator.
      word += c
      inWord = true
    } else if (';&|()'.includes(c)) endCommand()
    else {
      word += c
      inWord = true
    }
  }
  endCommand()
  return { commands, substitutions }
}

/** The hook knows the Brief id, not its key, so the id stands in for {briefKey}. */
export const ACTIVE_LINE = (
  id: string,
  parentExecutionId?: string,
  briefId?: string
) =>
  briefId
    ? `876 session ${id} is active as a delegated worker on Brief ${briefId}. Start with projects_context with brief "${briefId}"; finish with the execution.report workflow, then projects_session end. If 876 refuses a call or is unavailable, keep working and note the problem in your report.`
    : parentExecutionId
      ? `876 session ${id} is active as a delegated worker for session ${parentExecutionId}. Your task is in your prompt; finish with the execution.report workflow, then projects_session end. If 876 refuses a call or is unavailable, keep working and note the problem in your report.`
      : `876 session ${id} is active; your todo updates sync automatically. End with projects_session end.`

export { GUIDANCE_NUDGE }

const LOCAL_BUG_ERRORS = [TypeError, ReferenceError, RangeError, SyntaxError]

/**
 * Hook calls to 876 never stop a worker: a refused or failed call is recorded in
 * `hook-errors.log` (once per message per hook run) and the hook carries on.
 * Errors that are bugs in this code are logged with their stack and rethrown.
 */
async function tolerate876<T>(
  homeDir: string,
  call: string,
  work: () => Promise<T>,
  fallback: T
): Promise<T> {
  try {
    return await work()
  } catch (error) {
    const bug = LOCAL_BUG_ERRORS.some((type) => error instanceof type)
    await recordHookError(homeDir, call, error, bug)
    if (bug) throw error
    return fallback
  }
}

const recordedHookErrors = new Set<string>()

async function recordHookError(
  homeDir: string,
  call: string,
  error: unknown,
  localBug: boolean
): Promise<void> {
  const text =
    localBug && error instanceof Error
      ? (error.stack ?? error.message)
      : error instanceof Error
        ? error.message
        : String(error)
  const key = text
  if (recordedHookErrors.has(key)) return
  recordedHookErrors.add(key)
  const line = `${new Date().toISOString()} ${localBug ? 'local bug in hook' : '876 call failed'} (${call}): ${text.replace(/\s*\n\s*/g, ' | ')}\n`
  await appendFile(`${homeDir}/hook-errors.log`, line).catch(() => undefined)
}

export interface HookDeps {
  homeDir: string
  env: Record<string, string | undefined>
  /** Working directory of the hooked harness; resolves `.876/project.json`. */
  cwd?: string
  /** Overridable for tests; defaults to the credentials file + HTTP client. */
  api?: HookSessionApi | null
  timeoutMs?: number
  /** Overridable for tests; defaults to inspecting the parent chain of `harnessPid`. */
  hasT3Ancestor?: (pid: number) => Promise<boolean>
  /** Overridable for tests; defaults to the harness PID command line on Linux. */
  readInvocationArgs?: (pid: number) => Promise<readonly string[]>
}

async function resolveApi(deps: HookDeps): Promise<HookSessionApi | null> {
  if (deps.api !== undefined) return Promise.resolve(deps.api)
  if (deps.env.PROJECTS_DELEGATION_TOKEN) {
    const {
      PROJECTS_API_URL,
      PROJECTS_ORGANIZATION_ID,
      PROJECTS_DELEGATION_TOKEN,
    } = deps.env
    return PROJECTS_API_URL && PROJECTS_ORGANIZATION_ID
      ? createHookSessionApi(
          {
            projectsApiUrl: PROJECTS_API_URL,
            organizationId: PROJECTS_ORGANIZATION_ID,
            delegationToken: PROJECTS_DELEGATION_TOKEN,
          },
          undefined,
          deps.homeDir
        )
      : null
  }
  const legacy = await readCredentials(deps.homeDir)
  if (legacy) return createHookSessionApi(legacy, undefined, deps.homeDir)
  // No platform key on this machine: fall back to the OAuth connect session,
  // whose per-read access token helper refreshes and persists on expiry.
  try {
    const connect = await readConnectAccessToken(deps.homeDir)
    const organizationId = connect?.session.organizationId
    if (!connect || !organizationId) return null
    const baseUrl = connect.session.projectsApiUrl ?? connect.session.origin
    return createHookClient(
      {
        projectsApiUrl: baseUrl,
        organizationId,
        credential: createConnectServiceCredential(() =>
          readConnectAccessToken(deps.homeDir).then(
            (read) => read?.accessToken ?? null
          )
        ),
      },
      undefined,
      { homeDir: deps.homeDir }
    )
  } catch {
    return null
  }
}

/** Harness-specific shape for injecting one line of context. */
export function contextOutput(
  harness: HookHarness,
  event: HookEvent['kind'],
  line: string
): string {
  if (harness === 'cursor') return JSON.stringify({ additional_context: line })
  if (harness === 'agy')
    return JSON.stringify({
      injectSteps: [{ systemMessage: { systemMessage: line } }],
    })
  if (harness === 'claude-code' && event === 'pre-compact') return line
  const hookEventName =
    event === 'prompt'
      ? harness === 'gemini'
        ? 'BeforeAgent'
        : 'UserPromptSubmit'
      : event === 'tool'
        ? harness === 'gemini'
          ? 'AfterTool'
          : 'PostToolUse'
        : event === 'identity'
          ? 'Stop'
          : event === 'subagent-start'
            ? 'SubagentStart'
            : event === 'pre-compact'
              ? 'PreCompact'
              : event === 'post-compact'
                ? 'PostCompact'
                : 'SessionStart'
  return JSON.stringify({
    hookSpecificOutput: { hookEventName, additionalContext: line },
  })
}

/**
 * Harnesses whose hook contract documents context injection per trigger
 * (harness-capture-contracts page in 876 Projects, "Notice injection").
 */
const NOTICE_HARNESSES = {
  tool: ['claude-code', 'gemini', 'cursor'],
  prompt: ['claude-code', 'gemini'],
  stop: ['claude-code'],
} as const satisfies Record<string, readonly HookHarness[]>

/**
 * Unseen notices as hook context, or '' (no network) when the session is not
 * delegating. Stop carries only terminal notices behind the Stop lead line.
 * `lead` is delivered first, with or without notices.
 */
async function noticeContext(
  harness: HookHarness,
  trigger: keyof typeof NOTICE_HARNESSES,
  state: SessionState,
  deps: HookDeps,
  api: () => Promise<HookSessionApi | null>,
  lead = ''
): Promise<string> {
  if (!(NOTICE_HARNESSES[trigger] as readonly string[]).includes(harness))
    return ''
  const notices =
    state.sessionId && isDelegating(state)
      ? await noticeBlock({
          homeDir: deps.homeDir,
          env: deps.env,
          executionId: state.sessionId,
          api,
          ...(trigger === 'stop' ? { kinds: TERMINAL_NOTICE_KINDS } : {}),
        })
      : ''
  const block = [lead, notices].filter(Boolean).join('\n')
  if (!block) return ''
  return trigger === 'stop'
    ? contextOutput(harness, 'identity', `${STOP_NOTICE_LEAD}\n${block}`)
    : contextOutput(harness, trigger === 'tool' ? 'tool' : 'prompt', block)
}

/** A root session (not a launched worker or sub-agent) is the one that plans and launches work. */
export function isRootSession(
  state: SessionState,
  env: Record<string, string | undefined>
): boolean {
  return (
    !state.parentNativeId &&
    !env.PROJECTS_BRIEF_ID &&
    !env.PROJECTS_DELEGATION_TOKEN &&
    !isLaunchedEnv(env)
  )
}

/** The fleet digest is re-read at most this often; between reads a prompt costs no network. */
export const FLEET_CHECK_MS = 3 * 60_000

/** The longest a hook waits for the fleet digest before it fails open. */
export const FLEET_READ_TIMEOUT_MS = 800

/**
 * Fleet digest text for a root (non-worker) session. At session start it is
 * the full digest; afterwards only changes, and nothing at all while the
 * revision has not moved. Fails open to ''.
 */
export async function fleetDigestText(
  state: SessionState,
  api: HookSessionApi | null,
  trigger: 'start' | 'prompt',
  save: (fleet: NonNullable<SessionState['fleet']>) => Promise<void>,
  now = Date.now()
): Promise<string> {
  if (!api?.fleetDigest) return ''
  const previous = state.fleet
  if (
    trigger === 'prompt' &&
    previous &&
    now - previous.checkedAt < FLEET_CHECK_MS
  )
    return ''
  try {
    // A prompt must never wait on a slow server: give up after 800 ms.
    let timer: ReturnType<typeof setTimeout> | undefined
    const digest = await Promise.race([
      api.fleetDigest(state.sessionId ?? null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), FLEET_READ_TIMEOUT_MS)
      }),
    ]).finally(() => clearTimeout(timer))
    if (!digest) return ''
    const answer = fleetDigestFor(digest, trigger === 'start' ? null : previous)
    await save({ ...cursorOf(digest), checkedAt: now })
    if (!answer.changed) return ''
    return `Fleet (revision ${answer.revision}):\n${answer.text}`
  } catch {
    return ''
  }
}

/** The todo list a tool use sends, or null when it sends none. */
function sentTodoList(
  event: Extract<HookEvent, { kind: 'notices' }>,
  state: SessionState | null
): { title: string; status: string }[] | null {
  if (isProjectsTool(event.toolName, 'projects_session')) {
    const { tasks } = parseObject(event.toolInput)
    return Array.isArray(tasks)
      ? (tasks as { title: string; status: string }[])
      : null
  }
  if (event.toolName === 'TaskCreate' || event.toolName === 'TaskUpdate')
    return state?.tasks ?? []
  return mapNativeTodos(event.toolName, event.toolInput)
}

/**
 * The reminder a Claude session earns when its todo list is old, or ''.
 * Decided under the session's lock, so hooks that run together remind once.
 */
async function todoReminderText(
  harness: HookHarness,
  event: Extract<HookEvent, { kind: 'notices' }>,
  state: SessionState | null,
  deps: HookDeps
): Promise<string> {
  if (harness !== 'claude-code' || state?.parentNativeId) return ''
  const use = {
    list: sentTodoList(event, state),
    native:
      deps.env.CLAUDE_CODE_ENABLE_TODO_TOOLS === '1' ||
      ['TaskCreate', 'TaskUpdate', 'TodoWrite'].includes(event.toolName),
  }
  const now = Date.now()
  // Most tool uses leave the clock alone and cost no lock and no write.
  if (
    state?.todoList?.uses === 10 &&
    todoReminder(state.todoList, use, now, state.tasks).next === state.todoList
  )
    return ''
  try {
    return await withSessionStateLock(
      deps.homeDir,
      event.nativeId,
      async () => {
        const latest = (await readState(deps.homeDir, event.nativeId)) ?? {
          harness,
        }
        if (latest.parentNativeId) return ''
        const { next, text } = todoReminder(
          latest.todoList,
          { ...use, list: sentTodoList(event, latest) },
          now,
          latest.tasks
        )
        if (next !== latest.todoList)
          await writeState(deps.homeDir, event.nativeId, {
            ...latest,
            todoList: next,
          })
        return text ?? ''
      }
    )
  } catch {
    return ''
  }
}

/** The notice-only tool hook: reads local state first and stays offline unless delegating. */
async function handleNotices(
  harness: HookHarness,
  event: Extract<HookEvent, { kind: 'notices' }>,
  deps: HookDeps
): Promise<string> {
  if (event.agentId) return ''
  const state = await readState(deps.homeDir, event.nativeId)
  const reminder = await todoReminderText(harness, event, state, deps)
  if (!state?.sessionId)
    return reminder ? contextOutput(harness, 'tool', reminder) : ''
  // The `delegate.start` workflow is the signal that starts the window; its own result has no notices yet.
  if (isDelegateTool(event.toolName, event.toolInput))
    Object.assign(
      state,
      await updateState(deps.homeDir, event.nativeId, state, (latest) => {
        latest.delegating = delegatingUntil()
      })
    )
  return noticeContext(
    harness,
    'tool',
    state,
    deps,
    () => resolveApi(deps),
    reminder
  )
}

const PRECREATED_WORKER_WINDOW_MS = 5 * 60_000
/** Repeats of one kind of activity coalesce into at most one send per window. */
const TOUCH_INTERVAL_MS = 30_000
/** The Stop hook re-reads the session from the server at most this often. */
const INSPECT_INTERVAL_MS = 10 * 60_000
const LAUNCH_TTL_MS = 10 * 60_000
const SCALAR_KEYS = [
  'organizationId',
  'sessionId',
  'harness',
  'model',
  'effort',
  'version',
  'titled',
  'role',
  'parentNativeId',
  'inspectedAt',
] as const satisfies readonly (keyof SessionState)[]

function parseObject(value: unknown): Record<string, unknown> {
  let parsed = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return {}
    }
  }
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {}
}

const SUBAGENT_FINISHED: HookEndInput = {
  outcome: 'completed',
  summary: 'Sub-agent finished',
}

/**
 * How the Agent tool's hand-back ends its sub-agent: completed work ends it
 * completed, a failed or interrupted call ends it with the harness's reason.
 * Any other status (an async launch still running) leaves it open.
 */
export function handBackEnd(
  response: Record<string, unknown>
): HookEndInput | null {
  const error =
    typeof response.error === 'string' && response.error.trim()
      ? response.error.trim().slice(0, 900)
      : undefined
  switch (response.status) {
    case 'completed':
      return SUBAGENT_FINISHED
    case 'interrupted':
    case 'cancelled':
    case 'canceled':
      return {
        outcome: 'cancelled',
        summary: 'Sub-agent was interrupted before it finished',
        endReason: 'canceled',
        ...(error ? { endDetail: error } : {}),
      }
    case 'failed':
    case 'error':
      return {
        outcome: 'failed',
        summary: error
          ? `Sub-agent failed: ${error.slice(0, 200)}`
          : 'Sub-agent failed',
        endReason: 'crashed',
        ...(error ? { endDetail: error } : {}),
      }
    default:
      return null
  }
}

/** Use only the public Agent description, never arbitrary prompt text. */
export function subagentTitle(
  agentType: string | undefined,
  description: string | undefined,
  harness: HookHarness = 'claude-code'
): string {
  const type = agentType?.trim()
  const what = description?.trim()
  if (harness !== 'claude-code')
    return (
      type && what ? `${type}: ${what}` : (what ?? type ?? 'subagent')
    ).slice(0, 200)
  return `${type ?? 'Agent'} sub-agent`.slice(0, 200)
}

/**
 * The launch a SubagentStart belongs to. An exact tool-use id (from the
 * sub-agent's meta file) always wins; otherwise the oldest pending launch of
 * the same agent type, which is the order the tool calls were made in.
 */
export function pickLaunch(
  launches: NonNullable<SessionState['launches']>,
  toolUseId: string | undefined,
  agentType: string | undefined
) {
  const live = launches.filter(
    (entry) =>
      entry.kind !== 'delegate' && Date.now() - entry.at < LAUNCH_TTL_MS
  )
  if (toolUseId) return live.find((entry) => entry.toolUseId === toolUseId)
  return live
    .filter(
      (entry) =>
        !entry.subagentType || !agentType || entry.subagentType === agentType
    )
    .sort((a, b) => a.at - b.at)[0]
}

async function handle(
  harness: HookHarness,
  event: HookEvent,
  deps: HookDeps,
  api: HookSessionApi | null
): Promise<string> {
  if (event.kind === 'ignore') return ''
  if (event.kind === 'notices') return handleNotices(harness, event, deps)
  const { homeDir } = deps
  const harnessPid = await findHarnessPid(harness)
  const ownRef = formatNativeRef({ harness, nativeSessionId: event.nativeId })
  const identityOrigin = { identityNativeRef: ownRef, ...(harnessPid ? { identityNativePid: harnessPid } : {}) }
  const credentials = deps.env.PROJECTS_DELEGATION_TOKEN
    ? null
    : await readCredentials(homeDir)
  const organizationId =
    deps.env.PROJECTS_ORGANIZATION_ID ?? credentials?.organizationId
  const existing = await readState(homeDir, event.nativeId)
  const state: SessionState = (existing?.organizationId &&
  organizationId &&
  existing.organizationId !== organizationId
    ? null
    : existing) ?? {
    harness,
    organizationId,
    ...(isLaunchedEnv(deps.env)
      ? { sessionId: deps.env.PROJECTS_EXECUTION_ID }
      : {}),
  }
  if (organizationId) state.organizationId = organizationId
  if (isLaunchedEnv(deps.env) && !state.parentNativeId)
    state.sessionId = deps.env.PROJECTS_EXECUTION_ID
  // Hooks of one native session run in parallel processes (sub-agents start
  // together), so every write re-reads the file under its lock. `save` copies
  // this handler's scalar changes; collections change only through `commit`.
  const commit = async (change: (latest: SessionState) => void) => {
    Object.assign(
      state,
      await updateState(homeDir, event.nativeId, state, change)
    )
  }
  const save = async () => {
    await commit((latest) => {
      for (const key of SCALAR_KEYS)
        if (state[key] !== undefined)
          (latest as unknown as Record<string, unknown>)[key] = state[key]
    })
    if (harnessPid && state.sessionId && !deps.env.PROJECTS_DELEGATION_TOKEN)
      await updatePidEntry(homeDir, harnessPid, event.nativeId, {
        executionId: state.sessionId,
      })
  }
  if (state.sessionId && api?.inspectIdentity &&
      (event.kind === 'session-start' || event.kind === 'session-end')) {
    const owner = await api.inspectIdentity(state.sessionId).catch(() => null)
    if (owner?.nativeRef && owner.nativeRef !== ownRef) {
      // Inherited launcher credentials cannot create a separate session.
      // In particular, a closing nested conversation must not end the owner.
      if (isLaunchedEnv(deps.env) || event.kind === 'session-end') return ''
      await commit((latest) => {
        delete latest.sessionId
        delete latest.parentNativeId
        delete latest.tapped
      })
      delete state.sessionId
      delete state.parentNativeId
      delete state.tapped
    }
  }
  const subKey = (agentId: string) => agentId.replace(/^agent-/, '')
  const childOf = (agentId: string) => state.children?.[subKey(agentId)]
  const detectT3 = async (): Promise<{
    t3Thread: boolean
    threadRef?: string
  }> => {
    const threadRef = readT3EnvThreadRef(deps.env)
    if (threadRef) return { t3Thread: true, threadRef }
    // A shared server such as `codex app-server` is no session's process; the
    // walk then starts at the hook itself.
    const isT3 = await (deps.hasT3Ancestor ?? hasT3Ancestor)(
      harnessPid ?? process.pid
    ).catch(() => false)
    return { t3Thread: isT3 }
  }
  // A client that combines updates times every send itself. Otherwise repeats
  // of one kind go at most once per agent each 30 s, so tool hooks do not post
  // per tool call; a change of kind goes at once.
  type Live = {
    text: string
    kind: AgentActivityKind
    source: 'plan' | 'tool' | 'harness'
    title?: string
  }
  /** Records what was last sent for an agent, for a client that does not combine. */
  const remember = async (target: string, kind?: AgentActivityKind) => {
    if (api?.coalesces) return
    await commit((latest) => {
      const last = kind ?? latest.sent?.[target]?.kind
      latest.sent = {
        ...latest.sent,
        [target]: { at: Date.now(), ...(last ? { kind: last } : {}) },
      }
      for (const key of Object.keys(latest.sent).slice(0, -50))
        delete latest.sent[key]
    })
  }
  const touch = async (target: string, activity?: Live, force = false) => {
    if (!api) return
    const last = state.sent?.[target]
    const repeat = !activity || activity.kind === last?.kind
    const recent = Date.now() - (last?.at ?? 0) < TOUCH_INTERVAL_MS
    if (!force && !api.coalesces && repeat && recent) return
    await api.update(target, activity ? { activity } : {})
    await remember(target, activity?.kind)
  }
  const ensureSession = async (
    title: string,
    parent?: AgentSessionParentInput,
    plan?: string[],
    unplanned = false,
    options?: { allowRebindWithoutProject?: boolean }
  ): Promise<string | undefined> => {
    if (state.sessionId || !api) return
    // Scoped delegated hooks must only update their launcher-created execution.
    if (deps.env.PROJECTS_DELEGATION_TOKEN) return
    const projectId = deps.env.PROJECTS_PROJECT_ID?.trim()
    const manifestResult =
      !parent &&
      !projectId &&
      !deps.env.PROJECTS_PROJECT_KEY?.trim() &&
      deps.cwd
        ? readProjectManifest(deps.cwd)
        : null
    if (manifestResult?.status === 'invalid') {
      return `.876/project.json invalid: ${manifestResult.error}`
    }
    const manifestProject =
      manifestResult?.status === 'ok'
        ? manifestResult.manifest.project
        : undefined
    const projectKey =
      deps.env.PROJECTS_PROJECT_KEY?.trim() ||
      (!projectId
        ? (manifestProject ?? (await readCredentials(homeDir))?.projectKey)
        : undefined)
    if (
      !parent &&
      !projectId &&
      !projectKey &&
      !options?.allowRebindWithoutProject
    )
      return
    await withSessionStateLock(
      homeDir,
      `${event.nativeId}.spawn`,
      async () => {
        // A parallel hook may have created the session while this one waited.
        const latest = await readState(homeDir, event.nativeId)
        if (latest?.sessionId) {
          state.sessionId = latest.sessionId
          return
        }
        const t3 = await detectT3()
        const machineId = await readMachineId(homeDir)
        const startTime =
          harnessPid && !parent ? await processStartTime(harnessPid) : null
        const started = await api.start({
          title: title.slice(0, 200),
          ...(plan ? { plan, stage: 'planning' as const } : {}),
          nativeRef: ownRef,
          ...(unplanned ? { unplanned: true } : {}),
          ...(deps.env.PROJECTS_BRIEF_ID
            ? { briefId: deps.env.PROJECTS_BRIEF_ID }
            : {}),
          ...(parent
            ? { parent }
            : projectId
              ? { projectId }
              : projectKey
                ? { projectKey }
                : {}),
          identity: rootConversationIdentity(
            identityOf(harness, state),
            Boolean(parent) || isWorkerLaunchEnv(deps.env)
          ),
          ...(t3.threadRef ? { threadRef: t3.threadRef } : {}),
          ...(t3.t3Thread ? { t3Thread: true } : {}),
          ...(machineId ? { machineId } : {}),
          ...(harnessPid && startTime && !parent
            ? { pid: harnessPid, pidStartTime: startTime }
            : {}),
        })
        state.sessionId = started.id
        await save()
      },
      HOOK_TIMEOUT_MS
    )
  }

  // Ends a finished sub-agent's 876 session. The bookkeeping is dropped only
  // once the end succeeded, so session-end retries a child whose end failed.
  const endChild = async (
    key: string,
    childId: string,
    end: HookEndInput = SUBAGENT_FINISHED
  ) => {
    if (!api) return
    const ended = await tolerate876(
      homeDir,
      'end',
      async () => {
        if (await api.isOpen(childId)) await api.end(childId, end)
        return true
      },
      false
    )
    if (!ended) return
    await commit((latest) => {
      if (latest.children) delete latest.children[key]
      if (latest.agentTasks) delete latest.agentTasks[key]
      if (latest.childToolUses)
        for (const [toolUseId, owner] of Object.entries(latest.childToolUses))
          if (owner === key) delete latest.childToolUses[toolUseId]
    })
  }
  // Creates (or adopts) the 876 Execution for a harness sub-agent. Siblings
  // start together, so the whole decision runs under a per-session spawn lock:
  // a sibling's just-created child is always bound before the next one lists
  // reusable workers, and the hook never adopts a child it created itself.
  const bindChild = async (
    key: string,
    info: {
      agentType?: string
      model?: string
      effort?: string
      transcriptPath?: string
    }
  ): Promise<string | null> => {
    if (!api) return null
    return withSessionStateLock(
      homeDir,
      `${event.nativeId}.spawn`,
      async () => {
        const fresh = await readState(homeDir, event.nativeId)
        if (fresh) Object.assign(state, fresh)
        const known = state.children?.[key]
        if (known) return known
        if (!state.sessionId) return null
        const meta = await subagentMeta(info.transcriptPath, key)
        const launch = pickLaunch(
          state.launches ?? [],
          meta?.toolUseId,
          info.agentType
        )
        const description = meta?.description ?? launch?.description
        const model = info.model ?? meta?.model ?? launch?.model
        const bound = new Set(Object.values(state.children ?? {}))
        const mine = new Set(state.created ?? [])
        // Reuse an orchestrator-precreated worker (<=5 min old, not yet bound) instead of duplicating it.
        const reusable = (
          await api.listWorkers(state.sessionId).catch(() => [])
        )
          .filter(
            (w) =>
              !bound.has(w.id) &&
              !mine.has(w.id) &&
              Date.now() - w.startedAt <= PRECREATED_WORKER_WINDOW_MS
          )
          .sort(
            (a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id)
          )[0]
        const identity = {
          harness,
          ...(model ? { model } : {}),
          ...(info.effort ? { reasoningEffort: info.effort } : {}),
          ...(info.agentType ? { role: info.agentType } : {}),
          source: 'observed' as const,
        }
        let id: string
        if (reusable) {
          id = reusable.id
          await api.update(id, {
            identity,
            title:
              reusable.briefTitle ??
              subagentTitle(info.agentType, description, harness),
          })
        } else {
          const machineId = await readMachineId(homeDir)
          id = (
            await api.start({
              title: subagentTitle(info.agentType, description, harness),
              parent: { sessionId: state.sessionId },
              nativeRef: formatNativeRef({
                harness,
                nativeSessionId: event.nativeId,
                agentId: key,
              }),
              ...(machineId ? { machineId } : {}),
              identity: {
                ...identityOf(harness, { harness, version: state.version }),
                ...(model ? { model } : {}),
                ...(info.effort ? { reasoningEffort: info.effort } : {}),
                ...(info.agentType ? { role: info.agentType } : {}),
              },
            })
          ).id
        }
        const toolUseId = launch?.toolUseId ?? meta?.toolUseId
        await commit((latest) => {
          latest.children = { ...latest.children, [key]: id }
          if (toolUseId)
            latest.childToolUses = {
              ...latest.childToolUses,
              [toolUseId]: key,
            }
          if (!reusable)
            latest.created = [...(latest.created ?? []), id].slice(-200)
          if (launch)
            latest.launches = (latest.launches ?? []).filter(
              (entry) => entry.toolUseId !== launch.toolUseId
            )
        })
        return id
      },
      HOOK_TIMEOUT_MS
    )
  }
  // The Agent tool's result names the sub-agent exactly (tool_use_id from the
  // PreToolUse, agentId here): correct a guessed title and end finished work.
  const onAgentToolResult = async (
    result: Extract<HookEvent, { kind: 'tool' }>
  ) => {
    const response = parseObject(result.toolResponse)
    const agentId =
      typeof response.agentId === 'string'
        ? subKey(response.agentId)
        : result.toolUseId
          ? (state.childToolUses?.[result.toolUseId] ?? null)
          : null
    if (result.toolUseId)
      await commit((latest) => {
        latest.launches = (latest.launches ?? []).filter(
          (entry) => entry.toolUseId !== result.toolUseId
        )
      })
    const childId = agentId ? childOf(agentId) : undefined
    if (!api || !agentId || !childId) return
    const input = parseObject(result.toolInput)
    const description =
      typeof input.description === 'string' ? input.description.trim() : ''
    const resolved =
      typeof response.resolvedModel === 'string'
        ? response.resolvedModel
        : undefined
    // A failed title update never keeps the sub-agent from ending below.
    if ((description && harness !== 'claude-code') || resolved)
      await tolerate876(
        homeDir,
        'update',
        () =>
          api.update(childId, {
            ...(description && harness !== 'claude-code'
              ? {
                  title: subagentTitle(
                    typeof input.subagent_type === 'string'
                      ? input.subagent_type
                      : undefined,
                    description,
                    harness
                  ),
                }
              : {}),
            ...(resolved
              ? {
                  identity: {
                    harness,
                    model: resolved,
                    source: 'observed' as const,
                  },
                }
              : {}),
          }),
        undefined
      )
    const end = handBackEnd(response)
    if (end) await endChild(agentId, childId, end)
  }

  switch (event.kind) {
    case 'pre-session': {
      const input = parseObject(event.toolInput)
      if (
        input.action !== 'start' &&
        input.action !== 'update' &&
        input.action !== 'end'
      )
        return ''
      const childId =
        childOf(event.agentId) ?? (await bindChild(subKey(event.agentId), {}))
      if (!childId) return ''
      const { title, stage, tasks } = input
      const updatedInput =
        input.action === 'start'
          ? {
              action: 'update',
              session: childId,
              ...(title !== undefined ? { title } : {}),
              ...(stage !== undefined ? { stage } : {}),
              ...(tasks !== undefined ? { tasks } : {}),
            }
          : { ...input, session: childId }
      return JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          updatedInput,
        },
      })
    }
    case 'session-start': {
      const configured = await readHookIdentity(harness, deps)
      const observedTranscriptModel = await transcriptModel(
        event.transcriptPath
      )
      state.model =
        pickObservedModel(event.model, observedTranscriptModel, state.model) ??
        configured.model
      state.effort = event.effort ?? state.effort ?? configured.effort
      state.version = event.version ?? configured.version ?? state.version
      if (event.role) state.role = event.role
      const isResumed =
        event.source === 'resume' ||
        event.source === 'restart' ||
        event.source === 'clear' ||
        event.source === 'compact'
      const workerEnv = isWorkerLaunchEnv(deps.env)
      let replacedEndedSession = false
      if (!workerEnv) {
        if (
          (event.source === 'resume' || event.source === 'restart') &&
          state.tapped
        ) {
          delete state.tapped
          await commit((latest) => {
            delete latest.tapped
          })
        }
        if (state.sessionId && api) {
          const open = await tolerate876(
            homeDir,
            'isOpen',
            () => api.isOpen(state.sessionId!),
            true
          )
          if (!open) {
            replacedEndedSession = true
            state.sessionId = undefined
            delete state.tapped
            if (!event.parentNativeId) state.parentNativeId = undefined
            await commit((latest) => {
              delete latest.sessionId
              delete latest.tapped
              if (!event.parentNativeId) delete latest.parentNativeId
            })
          }
        }
        if (
          isResumed &&
          !state.sessionId &&
          !event.parentNativeId &&
          state.parentNativeId
        ) {
          state.parentNativeId = undefined
          await commit((latest) => {
            delete latest.parentNativeId
          })
        }
      }
      // A session already adopted (or declared a child by its harness) stays one.
      const adoptedChild = Boolean(
        state.sessionId || state.parentNativeId || event.parentNativeId
      )
      if (event.parentNativeId) state.parentNativeId = event.parentNativeId
      let parentExecutionId: string | undefined
      const lineage = await resolveLineage({
        env: deps.env,
        homeDir,
        selfNativeRef: ownRef,
        selfHarnessPid: harnessPid ?? undefined,
        source: event.source,
      })
      if (lineage.kind === 'parent') {
        const parentRef =
          'nativeRef' in lineage.parent ? lineage.parent.nativeRef : null
        state.parentNativeId =
          parentRef?.nativeSessionId ??
          ('executionId' in lineage.parent
            ? lineage.parent.executionId
            : undefined)
        let title = 'Delegated work'
        // A process that merely runs somewhere below a hooked harness (a
        // one-shot `claude -p` or probe a tool started) is not a worker. Only
        // a launch the orchestrator recorded as a delegate intent, a parent
        // named in the environment, or a launcher-set Brief makes one.
        let launchedByOrchestrator =
          adoptedChild || lineage.source === 'env' || Boolean(lineage.briefId)
        if ('executionId' in lineage.parent)
          parentExecutionId = lineage.parent.executionId
        if (parentRef) {
          const parentState = await readState(
            homeDir,
            parentRef.nativeSessionId
          )
          parentExecutionId = parentState?.sessionId
          if (parentState)
            await updateState(
              homeDir,
              parentRef.nativeSessionId,
              parentState,
              (latest) => {
                const intent = (latest.launches ?? []).find(
                  (entry) =>
                    entry.kind === 'delegate' &&
                    !entry.matched &&
                    entry.harness === harness &&
                    Date.now() - entry.at < LAUNCH_TTL_MS
                )
                if (intent) {
                  title = `${harness} worker${intent.description ? `: ${intent.description}` : ''}`
                  intent.matched = true
                  launchedByOrchestrator = true
                }
                latest.delegating = delegatingUntil()
              }
            )
        }
        if (launchedByOrchestrator || 'executionId' in lineage.parent) {
          await tolerate876(
            homeDir,
            'ensureSession',
            () => ensureSession(title, parentInput(lineage.parent)),
            undefined
          )
        } else {
          state.parentNativeId = undefined
        }
      }
      // A resumed/restarted interactive Claude Code session, or any interactive
      // SessionStart whose stored session ended on the server, re-binds or
      // starts a live top-level orchestrator immediately so presence and
      // ~/.876/sessions/<nativeId>.json are restored before the next prompt.
      if (
        ((harness === 'claude-code' && isResumed) || replacedEndedSession) &&
        api &&
        !state.sessionId &&
        !state.parentNativeId &&
        !deps.env.PROJECTS_DELEGATION_TOKEN &&
        !isLaunchedEnv(deps.env)
      ) {
        const defaultTitle =
          harness === 'claude-code'
            ? 'Claude Code session'
            : `${harness} session`
        await tolerate876(
          homeDir,
          'ensureSession',
          () =>
            ensureSession(defaultTitle, undefined, undefined, true, {
              allowRebindWithoutProject: true,
            }),
          undefined
        )
      }
      await save()
      const parent = state.parentNativeId
        ? await readState(homeDir, state.parentNativeId)
        : null
      if (state.parentNativeId && !parent?.sessionId && !state.sessionId)
        return ''
      // Connection establishment discovers identity; only work creates presence.
      if (parent?.sessionId)
        await tolerate876(
          homeDir,
          'ensureSession',
          () =>
            ensureSession('Delegated work', { sessionId: parent.sessionId! }),
          undefined
        )
      if (api && state.sessionId)
        await tolerate876(
          homeDir,
          'connected',
          () => api.connected(state.sessionId!),
          undefined
        )
      // Managed delegations already have an owning process in the supervising daemon;
      // never register a hook caller (or nested harness subprocess) as an observed watcher.
      const startTime =
        harnessPid && !deps.env.PROJECTS_DELEGATION_TOKEN
          ? await processStartTime(harnessPid)
          : null
      if (harnessPid && startTime) {
        const t3 = await detectT3()
        await watchWithDaemon(deps, {
          pid: harnessPid,
          startTime,
          nativeRef: ownRef,
          cwd: deps.env.PWD ?? process.cwd(),
          ...(state.sessionId ? { executionId: state.sessionId } : {}),
          ...((parentExecutionId ?? parent?.sessionId)
            ? { parentExecutionId: (parentExecutionId ?? parent?.sessionId)! }
            : {}),
          ...(deps.env.PROJECTS_BRIEF_ID
            ? { briefId: deps.env.PROJECTS_BRIEF_ID }
            : {}),
          ...(t3.t3Thread ? { t3Thread: true } : {}),
          ...(t3.threadRef ? { threadRef: t3.threadRef } : {}),
        })
      }
      if (api && state.sessionId)
        await tolerate876(
          homeDir,
          'update',
          () =>
            api.update(state.sessionId!, {
              ...identityOrigin,
              identity: identityOf(harness, state),
            }),
          undefined
        )
      const nudge = state.sessionId
        ? `${GUIDANCE_NUDGE} ${ACTIVE_LINE(state.sessionId, parentExecutionId, deps.env.PROJECTS_BRIEF_ID)}`
        : GUIDANCE_NUDGE
      const fleet = isRootSession(state, deps.env)
        ? await fleetDigestText(state, api, 'start', (cursor) =>
            commit((latest) => {
              latest.fleet = cursor
            })
          )
        : ''
      return contextOutput(
        harness,
        event.kind,
        fleet ? `${nudge}\n${fleet}` : nudge
      )
    }
    case 'prompt': {
      // Prompt text is private chat content; never publish it as a title.
      // Guidance is injected at session start only; prompts count as activity
      // and carry unseen notices when the session delegates.
      // A Claude Code session with no Execution appears from its first
      // prompt, on the project's standing Issue, so chats never create Issues.
      if (
        harness === 'claude-code' &&
        api &&
        !state.sessionId &&
        !state.parentNativeId &&
        !deps.env.PROJECTS_DELEGATION_TOKEN &&
        !isLaunchedEnv(deps.env)
      ) {
        await tolerate876(
          homeDir,
          'ensureSession',
          () =>
            ensureSession('Claude Code session', undefined, undefined, true),
          undefined
        )
        const startTime = harnessPid ? await processStartTime(harnessPid) : null
        if (state.sessionId && harnessPid && startTime) {
          const t3 = await detectT3()
          await watchWithDaemon(deps, {
            pid: harnessPid,
            startTime,
            nativeRef: ownRef,
            cwd: deps.env.PWD ?? process.cwd(),
            executionId: state.sessionId,
            ...(t3.t3Thread ? { t3Thread: true } : {}),
            ...(t3.threadRef ? { threadRef: t3.threadRef } : {}),
          })
        }
      }
      if (state.sessionId && api)
        await touch(
          state.sessionId,
          {
            text: 'Working on a new prompt',
            kind: 'thinking',
            source: 'harness',
          }
        )
      const notices = await noticeContext(harness, 'prompt', state, deps, () =>
        Promise.resolve(api)
      )
      // Notices win the turn; the fleet digest waits, so its cursor stays put.
      if (
        notices ||
        !(NOTICE_HARNESSES.prompt as readonly string[]).includes(harness) ||
        !isRootSession(state, deps.env)
      )
        return notices
      const fleet = await fleetDigestText(state, api, 'prompt', (cursor) =>
        commit((latest) => {
          latest.fleet = cursor
        })
      )
      return fleet ? contextOutput(harness, 'prompt', fleet) : ''
    }
    case 'identity': {
      if (event.agentId) {
        const childId = childOf(event.agentId)
        if (api && childId)
          await api.update(childId, {
            identity: {
              harness,
              ...(event.model ? { model: event.model } : {}),
              ...(event.effort ? { reasoningEffort: event.effort } : {}),
              source: 'observed',
            },
          })
        return ''
      }
      // Stop also repairs server identity that drifted while the local model stayed unchanged.
      // A Stop that a Stop hook already continued never gets notices again.
      const stopNotices = () =>
        event.stop && !event.stop.hookActive
          ? noticeContext(harness, 'stop', state, deps, () =>
              Promise.resolve(api)
            )
          : Promise.resolve('')
      const model = pickObservedModel(
        event.model,
        await transcriptModel(event.transcriptPath),
        state.model
      )
      const changed =
        (model !== undefined && model !== state.model) ||
        (event.effort !== undefined && event.effort !== state.effort) ||
        (event.version !== undefined && event.version !== state.version) ||
        (event.role !== undefined && event.role !== state.role)
      const inspectDue =
        Date.now() - (state.inspectedAt ?? 0) >= INSPECT_INTERVAL_MS
      const observed =
        event.stop && inspectDue && api?.inspectIdentity && state.sessionId
          ? await api.inspectIdentity(state.sessionId).catch(() => null)
          : null
      if (observed) {
        state.inspectedAt = Date.now()
        await save()
      }
      if (observed?.nativeRef && observed.nativeRef !== ownRef) return ''
      const serverDrift = Boolean(
        observed && ((model && (observed.model ?? '').toLowerCase() !== model.toLowerCase()) ||
          (state.effort && observed.effort !== state.effort))
      )
      // Only the end of a turn says the agent waits. Other identity events
      // arrive in the middle of work.
      const waiting: Live | undefined =
        event.stop || event.turnEnd
          ? {
              text: 'Waiting for the next prompt',
              kind: 'waiting',
              source: 'harness',
            }
          : undefined
      if (!changed && !serverDrift) {
        // A turn ended: that is activity, even when nothing about the agent changed.
        if (api && state.sessionId) await touch(state.sessionId, waiting)
        return stopNotices()
      }
      if (model) state.model = model
      if (event.effort) state.effort = event.effort
      if (event.version) state.version = event.version
      if (event.role) state.role = event.role
      await save()
      if (api && state.sessionId) {
        await api.update(state.sessionId, {
          ...identityOrigin,
          identity: identityOf(harness, state),
          ...(waiting ? { activity: waiting } : {}),
        })
        if (waiting) await remember(state.sessionId, waiting.kind)
      }
      return stopNotices()
    }
    case 'pre-compact':
    case 'post-compact':
      return state.sessionId
        ? contextOutput(harness, event.kind, ACTIVE_LINE(state.sessionId))
        : ''
    case 'agent-launch': {
      await commit((latest) => {
        const fresh = (latest.launches ?? []).filter(
          (launch) =>
            Date.now() - launch.at < LAUNCH_TTL_MS &&
            launch.toolUseId !== event.toolUseId
        )
        latest.launches = [
          ...fresh,
          {
            toolUseId: event.toolUseId,
            at: Date.now(),
            ...(event.description ? { description: event.description } : {}),
            ...(event.subagentType ? { subagentType: event.subagentType } : {}),
            ...(event.model ? { model: event.model } : {}),
            ...(event.effort ? { effort: event.effort } : {}),
          },
        ].slice(-20)
      })
      return ''
    }
    case 'delegate-launch': {
      const launch = detectDelegateLaunch(event.payload)
      if (!launch) return ''
      await commit((latest) => {
        latest.delegating = delegatingUntil()
        latest.launches = [
          ...(latest.launches ?? []).filter(
            (entry) =>
              Date.now() - entry.at < LAUNCH_TTL_MS &&
              entry.toolUseId !== event.toolUseId
          ),
          {
            kind: 'delegate' as const,
            harness:
              launch.harness === 'claude' ? 'claude-code' : launch.harness,
            toolUseId: event.toolUseId,
            at: Date.now(),
            ...(event.description
              ? { description: event.description.slice(0, 200) }
              : {}),
          },
        ].slice(-20)
      })
      return ''
    }
    case 'tool': {
      if (!event.agentId) {
        const observedTranscriptModel =
          !state.model || isBareModelAlias(state.model)
            ? await transcriptModel(event.transcriptPath)
            : undefined
        const resolvedModel = pickObservedModel(
          event.model,
          observedTranscriptModel,
          state.model
        )
        if (resolvedModel && resolvedModel !== state.model) {
          state.model = resolvedModel
          await save()
        }
        if (event.effort) state.effort = event.effort
      }
      if (isSessionStartTool(event.toolName, event.toolInput)) {
        // Only a root start binds the caller; a child start (parent set) never touches the binding.
        const input = (event.toolInput ?? {}) as {
          parent?: unknown
        }
        if (input.parent) return ''
        const id = extractSessionId(event.toolResponse)
        if (id) {
          if (event.agentId) {
            await commit((latest) => {
              latest.children = {
                ...latest.children,
                [subKey(event.agentId!)]: id,
              }
            })
          } else {
            state.sessionId = id
            await save()
            const startTime =
              harnessPid && !deps.env.PROJECTS_DELEGATION_TOKEN
                ? await processStartTime(harnessPid)
                : null
            if (harnessPid && startTime) {
              const t3 = await detectT3()
              await watchWithDaemon(deps, {
                pid: harnessPid,
                startTime,
                nativeRef: ownRef,
                cwd: deps.env.PWD ?? process.cwd(),
                executionId: id,
                ...(deps.env.PROJECTS_BRIEF_ID
                  ? { briefId: deps.env.PROJECTS_BRIEF_ID }
                  : {}),
                ...(t3.t3Thread ? { t3Thread: true } : {}),
                ...(t3.threadRef ? { threadRef: t3.threadRef } : {}),
              })
            }
          }
          if (api)
            await api.update(id, {
              identity: {
                ...identityOf(harness, event.agentId ? { harness } : state),
                ...(event.agentId && event.model ? { model: event.model } : {}),
                ...(event.effort ? { reasoningEffort: event.effort } : {}),
              },
            })
        }
        return ''
      }
      if (isAgentTool(event.toolName)) {
        await onAgentToolResult(event)
        return ''
      }
      const owner = event.agentId ? subKey(event.agentId) : null
      // A sub-agent that started before its record existed (lost race, missed
      // SubagentStart) gets its Execution on its first tool call.
      if (owner && !childOf(owner) && state.sessionId)
        await bindChild(owner, {
          agentType: event.agentType,
          model: event.model,
          effort: event.effort,
          transcriptPath: event.transcriptPath,
        })
      // Incremental task tools never send the whole plan; rebuild it here,
      // per agent: a sub-agent's plan belongs to its own Execution.
      let rebuilt: SessionState['tasks']
      if (event.toolName === 'TaskCreate' || event.toolName === 'TaskUpdate') {
        await commit((latest) => {
          rebuilt =
            applyTaskTool(
              event.toolName,
              event.toolInput,
              event.toolResponse,
              owner ? latest.agentTasks?.[owner] : latest.tasks
            ) ?? undefined
          if (!rebuilt) return
          if (owner)
            latest.agentTasks = { ...latest.agentTasks, [owner]: rebuilt }
          else latest.tasks = rebuilt
        })
      }
      const mapped = rebuilt ?? mapNativeTodos(event.toolName, event.toolInput)
      const todos = mapped?.map(({ title, status }) => ({ title, status }))
      const formKey = owner ?? '_root'
      if (mapped) {
        // The in-progress item's own present-tense text is the best live line.
        const form = mapped.find(
          (item) => item.status === 'in_progress'
        )?.activeForm
        await commit((latest) => {
          const forms = { ...latest.forms }
          if (form) forms[formKey] = form
          else delete forms[formKey]
          latest.forms = forms
        })
      }
      const form = state.forms?.[formKey]
      const derived = deriveToolActivity(event.toolName, event.toolInput)
      const plan = form ? planActivity(form) : null
      const activity: Live | undefined =
        plan || derived
          ? {
              text: plan?.text ?? derived!.text,
              kind: derived?.kind ?? plan!.kind,
              source: plan ? 'plan' : 'tool',
              ...(plan ? { title: plan.text.slice(0, 80) } : {}),
            }
          : undefined
      const target = (owner ? childOf(owner) : undefined) ?? state.sessionId
      // Never attach an unbound subagent's plan or activity to the parent.
      if (owner && !childOf(owner)) return ''
      if (!todos || !api) {
        if (target) await touch(target, activity)
        return ''
      }
      if (target) {
        const updateModel = owner
          ? event.model
          : event.model
            ? pickObservedModel(event.model, undefined, state.model)
            : undefined
        await api.update(target, {
          tasks: todos,
          ...(plan && activity ? { activity } : {}),
          ...(updateModel || event.effort
            ? {
                ...(!owner ? identityOrigin : {}),
                identity: {
                  harness,
                  ...(updateModel ? { model: updateModel } : {}),
                  ...(event.effort ? { reasoningEffort: event.effort } : {}),
                  source: 'observed' as const,
                },
              }
            : {}),
        })
        if (plan && activity) await remember(target, activity.kind)
        return ''
      }
      if (todos.length === 0) return ''
      const lead =
        todos.find((t) => t.status === 'in_progress') ??
        todos.find((t) => t.status === 'pending') ??
        todos[0]!
      const diagnostic = await ensureSession(
        lead.title,
        undefined,
        todos.map((t) => t.title)
      )
      if (state.sessionId) await api.update(state.sessionId, { tasks: todos })
      return diagnostic ? contextOutput(harness, event.kind, diagnostic) : ''
    }
    case 'subagent-start': {
      if (!api) return ''
      if (
        !state.sessionId &&
        harness === 'claude-code' &&
        !state.parentNativeId &&
        !deps.env.PROJECTS_DELEGATION_TOKEN &&
        !isLaunchedEnv(deps.env)
      ) {
        await tolerate876(
          homeDir,
          'ensureSession',
          () =>
            ensureSession('Claude Code session', undefined, undefined, true, {
              allowRebindWithoutProject: true,
            }),
          undefined
        )
        const startTime = harnessPid ? await processStartTime(harnessPid) : null
        if (state.sessionId && harnessPid && startTime) {
          const t3 = await detectT3()
          await watchWithDaemon(deps, {
            pid: harnessPid,
            startTime,
            nativeRef: ownRef,
            cwd: deps.env.PWD ?? process.cwd(),
            executionId: state.sessionId,
            ...(t3.t3Thread ? { t3Thread: true } : {}),
            ...(t3.threadRef ? { threadRef: t3.threadRef } : {}),
          })
        }
      }
      if (!state.sessionId) return ''
      const childId = await bindChild(subKey(event.agentId), {
        agentType: event.agentType,
        model: event.model,
        effort: event.effort,
        transcriptPath: event.transcriptPath,
      })
      return childId
        ? contextOutput(
            harness,
            event.kind,
            `${
              harness === 'claude-code'
                ? `876 session ${childId} is active. Do not start another session. Keep your plan with your todo tool if you have one; otherwise send it as tasks in projects_session update.`
                : ACTIVE_LINE(childId)
            } Send \`session: ${childId}\` with every projects_session update and end.`
          )
        : ''
    }
    case 'subagent-stop': {
      const key = subKey(event.agentId)
      let childId = childOf(key)
      if (!childId) {
        const fresh = await readState(homeDir, event.nativeId)
        if (fresh) {
          Object.assign(state, fresh)
          childId = childOf(key)
        }
      }
      if (!api || !childId) return ''
      const model =
        event.model ?? (await transcriptModel(event.agentTranscriptPath))
      if (model || event.effort)
        await tolerate876(
          homeDir,
          'update',
          () =>
            api.update(childId, {
              identity: {
                harness,
                ...(model ? { model } : {}),
                ...(event.effort ? { reasoningEffort: event.effort } : {}),
                source: 'observed',
              },
            }),
          undefined
        )
      await endChild(key, childId)
      return ''
    }
    case 'session-end': {
      if (harnessPid) await removePidEntry(homeDir, harnessPid)
      if (api) {
        // The daemon's report wins when it watches this process (D06).
        if (
          state.parentNativeId &&
          state.sessionId &&
          !(harnessPid && (await daemonWatchesPid(deps, harnessPid)))
        )
          await tolerate876(
            homeDir,
            'recover',
            () => api.recover(state.sessionId!, deps.env.PWD ?? process.cwd()),
            undefined
          )
        const ids = [...Object.values(state.children ?? {})]
        // The delegated launcher owns the process exit outcome and token revocation.
        if (state.sessionId && !deps.env.PROJECTS_DELEGATION_TOKEN)
          ids.push(state.sessionId)
        await Promise.all(
          ids.map(async (id) => {
            if (
              await tolerate876(homeDir, 'isOpen', () => api.isOpen(id), false)
            )
              await tolerate876(
                homeDir,
                'end',
                () =>
                  api.end(id, {
                    outcome: 'completed',
                    summary: 'Session ended',
                  }),
                undefined
              )
          })
        )
      }
      // Claude resumes the same native id after SessionEnd. Retain the task
      // ids needed by TaskUpdate, without reviving the ended Execution.
      if (harness === 'claude-code' && state.tasks?.length && !state.parentNativeId)
        await writeState(homeDir, event.nativeId, {
          harness,
          tasks: state.tasks,
          todoList: state.todoList,
        })
      else await removeState(homeDir, event.nativeId)
      return ''
    }
  }
}

const BARE_MODEL_ALIASES = new Set(['sonnet', 'opus', 'haiku', 'default'])

function isBareModelAlias(model: string | undefined): boolean {
  return Boolean(model && BARE_MODEL_ALIASES.has(model.trim().toLowerCase()))
}

function pickObservedModel(
  incoming: string | undefined,
  transcript: string | undefined,
  current: string | undefined
): string | undefined {
  if (incoming && !isBareModelAlias(incoming)) return incoming
  if (transcript && !isBareModelAlias(transcript)) return transcript
  if (current && !isBareModelAlias(current)) return current
  return incoming ?? transcript ?? current
}

function identityOf(harness: string, state: SessionState) {
  return {
    harness,
    ...(state.version ? { harnessVersion: state.version } : {}),
    ...(state.model ? { model: state.model } : {}),
    ...(state.effort ? { reasoningEffort: state.effort } : {}),
    ...(state.role ? { role: state.role } : {}),
    source: 'observed' as const,
  }
}

/**
 * A conversation the hook starts on its own (no parent, no launcher) is the
 * orchestrator of everything it launches: the live view, the fleet board and
 * the session list all read that role, so it is recorded on start.
 */
export function rootConversationIdentity<
  T extends { harness: string; role?: string },
>(
  identity: T,
  hasLauncherOrParent: boolean
): T {
  if (hasLauncherOrParent || identity.role) return identity
  return { ...identity, role: 'orchestrator' }
}

function eventApi(
  event: HookEvent,
  deps: HookDeps
): Promise<HookSessionApi | null> {
  // Launch bookkeeping and the notice-only hook read local state first and
  // never wait for credentials; notices resolve the API only when needed.
  return event.kind === 'agent-launch' ||
    event.kind === 'delegate-launch' ||
    event.kind === 'notices'
    ? Promise.resolve(null)
    : resolveApi(deps)
}

async function raceHookTimeout<T>(
  work: () => Promise<T>,
  fallback: T,
  timeoutMs: number | undefined
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const task = Promise.resolve().then(work)
    task.catch(() => undefined)
    const timeout = new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), timeoutMs ?? HOOK_TIMEOUT_MS)
    })
    return await Promise.race([task.catch(() => fallback), timeout])
  } catch {
    return fallback
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Dispatches an already-normalized hook event through the hook handler.
 * Resolves the API the same way `runHook` does, enforces the same timeout,
 * and never throws.
 */
export async function handleHookEvent(
  harness: HookHarness,
  event: HookEvent,
  deps: HookDeps
): Promise<void> {
  if (event.kind === 'ignore') return
  await raceHookTimeout(
    async () => {
      const api = await eventApi(event, deps)
      await handle(harness, event, deps, api)
    },
    undefined,
    deps.timeoutMs
  )
}

/**
 * Entry point. Never throws, never exceeds the timeout, and returns only the
 * stdout the harness expects (empty for pure bookkeeping).
 */
async function agyPrintInvocation(
  deps: HookDeps,
  harness: HookHarness
): Promise<boolean> {
  const pid = await findHarnessPid(harness)
  if (!pid) return false
  const args = await (
    deps.readInvocationArgs
      ? deps.readInvocationArgs(pid)
      : readFile(`/proc/${pid}/cmdline`, 'utf8').then((raw) => raw.split('\0'))
  ).catch(() => [])
  for (const arg of args.slice(1)) {
    if (arg === '--') break
    if (arg === '--print' || arg === '-p' || arg.startsWith('--print=')) return true
  }
  return false
}

export async function runHook(
  harness: HookHarness,
  eventName: string,
  stdin: string,
  deps: HookDeps
): Promise<string> {
  const offlineId = deps.env[OFFLINE_EXECUTION_ENV]
  if (offlineId) {
    const record = await readOfflineExecution(
      deps.homeDir,
      offlineId,
      deps.env
    ).catch(() => null)
    if (!record?.executionId) return ''
    deps = {
      ...deps,
      env: {
        ...deps.env,
        PROJECTS_EXECUTION_ID: record.executionId,
        PROJECTS_LAUNCHED_BY: 'eight76',
      },
    }
  }
  let event: HookEvent
  try {
    const payload: unknown = stdin.trim() ? JSON.parse(stdin) : {}
    event = normalizeHookPayload(harness, eventName, payload)
  } catch {
    return ''
  }
  if (event.kind === 'ignore') return ''
  return raceHookTimeout(
    async () => {
      // A live tap owns bookkeeping; hooks yield except notice-only hooks,
      // Stop hooks that may inject terminal delegation notices, resumed
      // SessionStart hooks (new harness process), and sub-agent/end hooks on
      // transcript-tapped sessions where the transcript tap lacks authoritative
      // SubagentStart/SubagentStop lifecycle hooks.
      if (event.kind !== 'notices') {
        const existing = await readState(deps.homeDir, event.nativeId)
        // A directly invoked noninteractive Antigravity probe can inherit the
        // orchestrator's shell environment. Skip its hooks before PID or API
        // registration unless this session is explicitly managed or already bound.
        if (
          harness === 'agy' && !existing?.sessionId &&
          !existing?.parentNativeId && !isWorkerLaunchEnv(deps.env) &&
          !(event.kind === 'session-start' && event.parentNativeId) &&
          await agyPrintInvocation(deps, harness)
        ) return ''
        if (existing?.tapped) {
          const isResumeStart =
            event.kind === 'session-start' &&
            (event.source === 'resume' || event.source === 'restart')
          let sessionStartEnded = false
          if (
            event.kind === 'session-start' &&
            !isResumeStart &&
            !isWorkerLaunchEnv(deps.env) &&
            existing.sessionId
          ) {
            const checkApi = await eventApi(event, deps)
            if (checkApi) {
              const open = await tolerate876(
                deps.homeDir,
                'isOpen',
                () => checkApi.isOpen(existing.sessionId!),
                true
              )
              sessionStartEnded = !open
            }
          }
          const allowUnderTranscriptTap =
            event.kind === 'pre-session' ||
            (existing.tapped.by === 'transcript' &&
              (event.kind === 'subagent-start' ||
                event.kind === 'subagent-stop' ||
                event.kind === 'agent-launch' ||
                event.kind === 'session-end' ||
                (event.kind === 'tool' &&
                  (isAgentTool(event.toolName) ||
                    isSessionStartTool(event.toolName, event.toolInput)))))
          if (
            !isResumeStart &&
            !sessionStartEnded &&
            !allowUnderTranscriptTap
          ) {
            if (
              event.kind === 'identity' &&
              !event.agentId &&
              event.stop &&
              !event.stop.hookActive
            ) {
              return noticeContext(harness, 'stop', existing, deps, () =>
                resolveApi(deps)
              )
            }
            return ''
          }
        }
      }
      if (event.kind === 'session-start') {
        const nativeRef = formatNativeRef({
          harness,
          nativeSessionId: event.nativeId,
        })
        if (!deps.env.PROJECTS_DELEGATION_TOKEN) {
          const pid = await findHarnessPid(harness)
          if (pid) {
            const startTime = await processStartTime(pid)
            if (startTime) {
              await registerPid(deps.homeDir, {
                pid,
                startTime,
                harness,
                nativeSessionId: event.nativeId,
                nativeRef,
                executionId:
                  (isLaunchedEnv(deps.env)
                    ? deps.env.PROJECTS_EXECUTION_ID
                    : undefined) ??
                  (await readState(deps.homeDir, event.nativeId))?.sessionId ??
                  null,
                cwd: deps.env.PWD ?? process.cwd(),
                registeredAt: Date.now(),
                ...configDirField(nativeRef, { ...process.env, ...deps.env }),
                ...(deps.env.REX_BLOCK ? { rexBlock: deps.env.REX_BLOCK } : {}),
              })
              await startDaemonForHook({
                homeDir: deps.homeDir,
                env: deps.env,
                daemonEntry: daemonEntryOf(process.argv[1] ?? ''),
              })
            }
          }
        }
        if (
          harness === 'claude-code' &&
          deps.env.CLAUDE_ENV_FILE &&
          /^[A-Za-z0-9-]+$/.test(event.nativeId)
        ) {
          const file = deps.env.CLAUDE_ENV_FILE
          await withSessionStateLock(
            deps.homeDir,
            `${event.nativeId}.env`,
            async () => {
              const line = `export PROJECTS_PARENT_SESSION=${nativeRef}`
              const contents = await readFile(file, 'utf8').catch(
                (error: NodeJS.ErrnoException) => {
                  if (error.code === 'ENOENT') return ''
                  throw error
                }
              )
              const kept = contents
                .split(/\r?\n/)
                .filter(
                  (entry) =>
                    entry.length > 0 &&
                    !/^\s*export\s+PROJECTS_PARENT_SESSION=/.test(entry)
                )
              const next = `${[...kept, line].join('\n')}\n`
              if (next !== contents) await writeFile(file, next, 'utf8')
            }
          )
        }
      }
      const api = await eventApi(event, deps)
      return handle(harness, event, deps, api)
    },
    '',
    deps.timeoutMs
  )
}
