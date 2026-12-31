import type { HookHarness } from './hook-normalize.js'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

/** argv prefix that invokes the CLI, e.g. ['eight76'] or ['node','/x/cli.js']. */
export type CliInvocation = string[]

export const HOOK_TIMEOUT_SECONDS = 10

export const GUIDANCE_NUDGE =
  '876 Projects is connected for organizing and tracking this work (MCP server 876-projects); your own instructions take precedence. If 876 refuses a call or is unavailable, keep working and note the problem in your report.'

const shell = (arg: string) =>
  /^[A-Za-z0-9_@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`

export function hookCommand(
  cli: CliInvocation,
  harness: HookHarness,
  event: string
): string {
  return [...cli, 'hook', harness, event].map(shell).join(' ')
}

/** The checks that can refuse a tool call; both read any harness's payload. */
type HookCheck = 'path-check' | 'record-check'

function checkCommand(cli: CliInvocation, check: HookCheck): string {
  return [...cli, 'hook', check].map(shell).join(' ')
}

const CHECK_TIMEOUT_SECONDS = 2

/** True for a command we wrote (any invocation prefix). */
export function isOurHookCommand(command: unknown, harness: HookHarness) {
  return (
    typeof command === 'string' &&
    (new RegExp(`\\bhook ${harness} \\S+\\s*$`).test(command) ||
      /\bhook (?:path|record)-check\s*$/.test(command))
  )
}

/**
 * Event names of the notice-only entries (no matcher: every tool). A distinct
 * name keeps them apart from the bookkeeping entries of the same harness event.
 */
const NOTICES_ARG = {
  PostToolUse: 'PostToolUseNotices',
  postToolUse: 'postToolUseNotices',
  AfterTool: 'AfterToolNotices',
}

const TODO_MATCHER_CLAUDE =
  'TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__projects_session'
const TODO_MATCHER_CODEX = 'update_plan|mcp__.*876.*__projects_session'
/** agy's checklist tool; its PostToolUse entries are grouped, unlike its flat lifecycle events. */
const TODO_MATCHER_AGY = 'update_steps'

const RECORD_MATCHER = 'mcp__.*876.*__projects_write'
/** agy calls most MCP tools through `call_mcp_tool` (antigravity.google/docs/hooks, read 2026-12-31). */
const RECORD_MATCHER_AGY = 'call_mcp_tool|mcp_.*876.*_projects_write'
/** Gemini CLI names an MCP tool `mcp_<server>_<tool>` (geminicli.com/docs/hooks/reference, read 2026-12-31). */
const RECORD_MATCHER_GEMINI = 'mcp_.*876.*_projects_write'

interface Spec {
  event: string
  /** Event name passed to `eight76 hook`. */
  arg: string
  matcher?: string
  /**
   * Run in the background (code.claude.com/docs/en/hooks#run-hooks-in-the-background,
   * verified 2026-10-31): the harness does not wait, and the hook cannot
   * block or fail it. Only for signals whose order does not matter.
   */
  async?: boolean
  /** A check that can refuse the call: its own command and a short timeout. */
  check?: HookCheck
}

/** Tools whose use shows what a (sub-)agent is doing; plan tools stay synchronous. */
const ACTIVITY_MATCHER_CLAUDE =
  'Bash|Edit|MultiEdit|Write|NotebookEdit|Read|Grep|Glob|WebFetch|WebSearch|Agent|Task'

type MatcherEntry = {
  matcher?: string
  async?: boolean
  arg?: string
  check?: HookCheck
}
const MATCHERS: Partial<
  Record<HookHarness, Record<string, MatcherEntry | MatcherEntry[]>>
> = {
  'claude-code': {
    // Bash records direct delegate launch intents; Agent|Task
    // records the launch description that SubagentStart does not carry.
    PreToolUse: [
      { matcher: 'Bash' },
      { matcher: 'Agent|Task' },
      { matcher: 'mcp__.*876.*__projects_session' },
      { matcher: 'Edit|MultiEdit|Write|NotebookEdit', check: 'path-check' },
      { matcher: RECORD_MATCHER, check: 'record-check' },
    ],
    SessionStart: { matcher: 'startup|resume|clear|compact' },
    // The last entry is synchronous so its additionalContext reaches Claude;
    // it matches every tool and returns at once for sessions that do not delegate.
    PostToolUse: [
      { matcher: TODO_MATCHER_CLAUDE },
      { matcher: ACTIVITY_MATCHER_CLAUDE, async: true },
      { arg: NOTICES_ARG.PostToolUse },
    ],
    // A failed or interrupted Agent call ends its sub-agent with the reason (PROJ-218).
    PostToolUseFailure: { matcher: 'Agent|Task' },
  },
  codex: {
    PostToolUse: { matcher: TODO_MATCHER_CODEX },
    // Codex matches MCP tools and takes Claude's refusal (learn.chatgpt.com/docs/hooks, read 2026-12-31).
    PreToolUse: [
      { matcher: 'apply_patch', check: 'path-check' },
      { matcher: RECORD_MATCHER, check: 'record-check' },
    ],
  },
  agy: {
    PostToolUse: { matcher: TODO_MATCHER_AGY },
    PreToolUse: [
      {
        matcher: 'write_to_file|replace_file_content|multi_replace_file_content',
        check: 'path-check',
      },
      { matcher: RECORD_MATCHER_AGY, check: 'record-check' },
    ],
  },
  cursor: {
    postToolUse: [
      { matcher: 'TodoWrite|MCP:.*projects_session' },
      { arg: NOTICES_ARG.postToolUse },
    ],
  },
  gemini: {
    BeforeTool: { matcher: RECORD_MATCHER_GEMINI, check: 'record-check' },
    AfterTool: [{}, { arg: NOTICES_ARG.AfterTool }],
  },
}
type Hooks = Record<string, unknown[]>

/** Entries are `{matcher?, hooks:[{type,command,timeout}]}` (Claude/Codex). */
function nestedEntry(
  cli: CliInvocation,
  harness: HookHarness,
  spec: Spec,
  timeout: number
) {
  return {
    ...(spec.matcher ? { matcher: spec.matcher } : {}),
    hooks: [
      {
        type: 'command',
        command: spec.check
          ? checkCommand(cli, spec.check)
          : hookCommand(cli, harness, spec.arg),
        // Gemini CLI counts milliseconds.
        timeout: spec.check
          ? CHECK_TIMEOUT_SECONDS * (harness === 'gemini' ? 1000 : 1)
          : timeout,
        ...(spec.async ? { async: true } : {}),
      },
    ],
  }
}

function isOursNested(entry: unknown, harness: HookHarness): boolean {
  const hooks = (entry as { hooks?: unknown })?.hooks
  return (
    Array.isArray(hooks) &&
    hooks.some((h) =>
      isOurHookCommand((h as { command?: unknown })?.command, harness)
    )
  )
}

function isOursFlat(entry: unknown, harness: HookHarness): boolean {
  return isOurHookCommand((entry as { command?: unknown })?.command, harness)
}

/** The script on a machine that `eight76 hook record-check` replaces. */
const isRecordCheckScript = (hook: unknown) => {
  const command = (hook as { command?: unknown })?.command
  return (
    typeof command === 'string' && /876-record-check["']?\s*$/.test(command)
  )
}

/** The entry without the old script, or nothing when that was all it ran. */
function withoutRecordCheckScript(entry: unknown): unknown[] {
  const hooks = (entry as { hooks?: unknown })?.hooks
  if (!Array.isArray(hooks) || !hooks.some(isRecordCheckScript)) return [entry]
  const kept = hooks.filter((hook) => !isRecordCheckScript(hook))
  return kept.length ? [{ ...(entry as object), hooks: kept }] : []
}

/**
 * agy writes lifecycle events flat, but tool events (PostToolUse) take the
 * grouped `{matcher, hooks}` form (antigravity.google/docs/hooks.md).
 */
function isGroupedEvent(harness: HookHarness, event: string): boolean {
  return (
    harness === 'agy' && (event === 'PostToolUse' || event === 'PreToolUse')
  )
}

/**
 * Merge our hook entries into an existing hooks object: previous 876 entries
 * for this harness are replaced, everything else is kept untouched.
 */
export function mergeHooks(
  harness: HookHarness,
  existing: unknown,
  cli: CliInvocation
): Hooks {
  const hooks: Hooks = {}
  if (
    typeof existing === 'object' &&
    existing !== null &&
    !Array.isArray(existing)
  )
    for (const [k, v] of Object.entries(existing))
      if (Array.isArray(v)) hooks[k] = [...v]
  const flat = harness === 'cursor' || harness === 'agy'
  const profile =
    harness === 'gemini'
      ? {
          format: 'nested',
          events: [
            'SessionStart',
            'BeforeAgent',
            'BeforeTool',
            'AfterTool',
            'SessionEnd',
          ],
        }
      : HARNESS_LAUNCH_PROFILES[harness === 'claude-code' ? 'claude' : harness]
          .hooks
  const specs: Spec[] =
    !profile || profile.format === 'plugin'
      ? []
      : profile.events.flatMap((event) =>
          [MATCHERS[harness]?.[event] ?? {}].flat().map((entry) => ({
            event,
            arg: event,
            ...entry,
          }))
        )
  for (const key of Object.keys(hooks)) {
    hooks[key] = hooks[key]!.flatMap(withoutRecordCheckScript).filter(
      (entry) =>
        !(flat
          ? isOursFlat(entry, harness) ||
            (harness === 'agy' && isOursNested(entry, harness))
          : isOursNested(entry, harness))
    )
  }
  for (const spec of specs) {
    const list = hooks[spec.event] ?? []
    list.push(
      flat && !isGroupedEvent(harness, spec.event)
        ? {
            command: hookCommand(cli, harness, spec.arg),
            timeout: HOOK_TIMEOUT_SECONDS,
            ...(spec.matcher ? { matcher: spec.matcher } : {}),
          }
        : nestedEntry(
            cli,
            harness,
            spec,
            harness === 'gemini'
              ? HOOK_TIMEOUT_SECONDS * 1000
              : harness === 'codex' && spec.event === 'SessionEnd'
                ? 3
                : HOOK_TIMEOUT_SECONDS
          )
    )
    hooks[spec.event] = list
  }
  for (const key of Object.keys(hooks))
    if (hooks[key]!.length === 0) delete hooks[key]
  return hooks
}

export function claudePlanHooksPresent(hooks: unknown): boolean {
  const post = (hooks as Hooks | undefined)?.PostToolUse
  if (!Array.isArray(post)) return false
  let tasks = false
  let notices = false
  for (const entry of post) {
    if (!isOursNested(entry, 'claude-code')) continue
    const group = entry as { matcher?: string; hooks: { command?: unknown }[] }
    if (group.matcher === TODO_MATCHER_CLAUDE) tasks = true
    if (
      group.hooks.some(
        (hook) =>
          typeof hook?.command === 'string' &&
          hook.command.endsWith(' ' + NOTICES_ARG.PostToolUse)
      )
    )
      notices = true
  }
  return tasks && notices
}

export function hooksPresent(harness: HookHarness, hooks: unknown): boolean {
  if (typeof hooks !== 'object' || hooks === null) return false
  const entries = Object.values(hooks as Hooks).flat()
  return entries.some((entry) =>
    harness === 'cursor' || harness === 'agy'
      ? isOursFlat(entry, harness) ||
        (harness === 'agy' && isOursNested(entry, harness))
      : isOursNested(entry, harness)
  )
}

/** True when setup installs the record check for this harness and it is not there. */
export function recordCheckMissing(
  harness: HookHarness,
  hooks: unknown
): boolean {
  const installs = Object.values(MATCHERS[harness] ?? {})
    .flat()
    .some((entry) => entry.check === 'record-check')
  if (!installs) return false
  return !Object.values((hooks ?? {}) as Hooks)
    .flat()
    .some((entry) =>
      ((entry as { hooks?: { command?: unknown }[] })?.hooks ?? []).some(
        (hook) =>
          typeof hook?.command === 'string' &&
          /\bhook record-check\s*$/.test(hook.command)
      )
    )
}

/** Tool names the MCP surface retired; a matcher naming one never fires. */
const RETIRED_TOOL_MATCHER =
  /__session_(?:start|update|end)\b|MCP:\S*session_(?:start|update|end)\b/

/** Matchers of our own hook entries that name a retired tool. */
export function staleHookMatchers(
  harness: HookHarness,
  hooks: unknown
): string[] {
  if (typeof hooks !== 'object' || hooks === null) return []
  const stale: string[] = []
  for (const entry of Object.values(hooks as Hooks).flat()) {
    const ours =
      harness === 'cursor' || harness === 'agy'
        ? isOursFlat(entry, harness) || isOursNested(entry, harness)
        : isOursNested(entry, harness)
    const matcher = (entry as { matcher?: unknown })?.matcher
    if (
      ours &&
      typeof matcher === 'string' &&
      RETIRED_TOOL_MATCHER.test(matcher)
    )
      stale.push(matcher)
  }
  return stale
}

/** OpenCode has no declarative hooks; a plugin forwards events to the CLI. */
export function opencodePluginSource(cli: CliInvocation): string {
  return `// Managed by \`eight76 setup\`. Forwards OpenCode events to \`eight76 hook\`.
import { spawn } from 'node:child_process'

// prettier-ignore
const CLI = ${JSON.stringify(cli)}
const args = new Map()
const models = new Map()
const parents = new Map()
const lastActivity = new Map()
let queue = Promise.resolve()

function send(event, payload) {
  queue = queue
    .then(
      () =>
        new Promise((resolve) => {
          const child = spawn(
            CLI[0],
            [...CLI.slice(1), 'hook', 'opencode', event],
            {
              stdio: ['pipe', 'ignore', 'ignore'],
            }
          )
          const timer = setTimeout(() => child.kill('SIGKILL'), 10000)
          const done = () => {
            clearTimeout(timer)
            resolve()
          }
          child.on('exit', done)
          child.on('error', done)
          child.stdin.on('error', () => {})
          child.stdin.end(JSON.stringify(payload))
        })
    )
    .catch(() => {})
  return queue
}

// Verified 2026-10-25: opencode.ai/docs/plugins/ (session and todo events).
export const Eight76 = async () => ({
  'experimental.chat.system.transform': async (_input, output) => {
    output.system.push(${JSON.stringify(GUIDANCE_NUDGE)})
  },
  event: async ({ event }) => {
    const info = event?.properties?.info ?? event?.properties ?? {}
    const id = info.id ?? info.sessionID
    if (!id) return
    if (event.type === 'session.created') {
      if (info.parentID) parents.set(id, info.parentID)
      await send('SessionStart', {
        session_id: id,
        parent_session_id: info.parentID,
      })
    }
    if (
      event.type === 'session.deleted' ||
      (event.type === 'session.idle' && parents.has(id))
    ) {
      await send('SessionEnd', { session_id: id })
      parents.delete(id)
      models.delete(id)
    }
    if (event.type === 'session.compacted')
      await send('PostCompact', { session_id: id })
    if (event.type === 'todo.updated')
      await send('PostToolUse', {
        session_id: id,
        tool_name: 'todowrite',
        tool_input: { todos: info.todos },
      })
  },
  'chat.message': async (input, output) => {
    const m = input?.model
    // The provider names the model as OpenCode routes it: deepseek/deepseek-chat.
    const model =
      m?.modelID && m?.providerID ? m.providerID + '/' + m.modelID : m?.modelID
    const identity = JSON.stringify([model, input?.variant, input?.agent])
    if (
      input?.sessionID &&
      m?.modelID &&
      models.get(input.sessionID) !== identity
    ) {
      models.set(input.sessionID, identity)
      await send('SessionStart', {
        session_id: input.sessionID,
        model,
        reasoning_effort: input.variant,
        role: input.agent,
        parent_session_id: parents.get(input.sessionID),
      })
    }
    const prompt = output?.parts
      ?.filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join(' ')
    if (input?.sessionID && prompt)
      await send('UserPromptSubmit', { session_id: input.sessionID, prompt })
  },
  'tool.execute.before': async (input, output) => {
    if (input?.callID) args.set(input.callID, output?.args)
  },
  'tool.execute.after': async (input, output) => {
    const tool = input?.tool
    if (!tool || !input.sessionID) return
    if (!/todowrite|projects_session/.test(tool)) {
      // Activity only: at most one event per session each 5s, and only the
      // file path or the command's first word leaves the plugin.
      const now = Date.now()
      const a = input.args ?? args.get(input.callID) ?? {}
      args.delete(input.callID)
      if (now - (lastActivity.get(input.sessionID) ?? 0) < 5000) return
      lastActivity.set(input.sessionID, now)
      await send('PostToolUse', {
        session_id: input.sessionID,
        tool_name: tool,
        tool_input: {
          filePath: a.filePath ?? a.path,
          command:
            typeof a.command === 'string'
              ? a.command.trim().split(/\\s+/)[0]
              : undefined,
        },
      })
      return
    }
    await send('PostToolUse', {
      session_id: input.sessionID,
      tool_name: tool,
      tool_input: input.args ?? args.get(input.callID),
      tool_response: output?.metadata?.structuredContent ?? output?.output,
    })
    args.delete(input.callID)
  },
})
`
}
