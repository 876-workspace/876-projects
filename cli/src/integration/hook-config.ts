import type { HookHarness } from './hook-normalize.js'

/** argv prefix that invokes the CLI, e.g. ['eight76'] or ['node','/x/cli.js']. */
export type CliInvocation = string[]

export const HOOK_TIMEOUT_SECONDS = 2

const shell = (arg: string) =>
  /^[A-Za-z0-9_@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`

export function hookCommand(
  cli: CliInvocation,
  harness: HookHarness,
  event: string
): string {
  return [...cli, 'hook', harness, event].map(shell).join(' ')
}

/** True for a command we wrote (any invocation prefix). */
export function isOurHookCommand(command: unknown, harness: HookHarness) {
  return (
    typeof command === 'string' &&
    new RegExp(`\\bhook ${harness} \\S+\\s*$`).test(command)
  )
}

const TODO_MATCHER_CLAUDE = 'TodoWrite|mcp__.*876.*__session_start'
const TODO_MATCHER_CODEX = 'update_plan|mcp__.*876.*__session_start'
const TODO_MATCHER_GEMINI = 'write_todos|mcp_.*876.*_session_start'

interface Spec {
  event: string
  /** Event name passed to `eight76 hook`. */
  arg: string
  matcher?: string
}

const CLAUDE: Spec[] = [
  { event: 'SessionStart', arg: 'SessionStart', matcher: 'startup|resume|clear|compact' },
  { event: 'PreCompact', arg: 'PreCompact' },
  { event: 'PostToolUse', arg: 'PostToolUse', matcher: TODO_MATCHER_CLAUDE },
  { event: 'SubagentStart', arg: 'SubagentStart' },
  { event: 'SubagentStop', arg: 'SubagentStop' },
  { event: 'SessionEnd', arg: 'SessionEnd' },
]
const CODEX: Spec[] = [
  { event: 'SessionStart', arg: 'SessionStart' },
  { event: 'PreCompact', arg: 'PreCompact' },
  { event: 'PostCompact', arg: 'PostCompact' },
  { event: 'PostToolUse', arg: 'PostToolUse', matcher: TODO_MATCHER_CODEX },
  { event: 'SubagentStart', arg: 'SubagentStart' },
  { event: 'SubagentStop', arg: 'SubagentStop' },
  { event: 'SessionEnd', arg: 'SessionEnd' },
]
const GEMINI: Spec[] = [
  { event: 'SessionStart', arg: 'SessionStart' },
  { event: 'AfterTool', arg: 'AfterTool', matcher: TODO_MATCHER_GEMINI },
  { event: 'PreCompress', arg: 'PreCompress' },
  { event: 'SessionEnd', arg: 'SessionEnd' },
]
const CURSOR: Spec[] = [
  { event: 'sessionStart', arg: 'sessionStart' },
  { event: 'preCompact', arg: 'preCompact' },
  { event: 'postToolUse', arg: 'postToolUse', matcher: 'TodoWrite|MCP:.*session_start' },
  { event: 'subagentStart', arg: 'subagentStart' },
  { event: 'subagentStop', arg: 'subagentStop' },
  { event: 'sessionEnd', arg: 'sessionEnd' },
]

type Hooks = Record<string, unknown[]>

/** Entries are `{matcher?, hooks:[{type,command,timeout}]}` (Claude/Codex/Gemini). */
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
        command: hookCommand(cli, harness, spec.arg),
        timeout,
      },
    ],
  }
}

function isOursNested(entry: unknown, harness: HookHarness): boolean {
  const hooks = (entry as { hooks?: unknown })?.hooks
  return (
    Array.isArray(hooks) &&
    hooks.some((h) => isOurHookCommand((h as { command?: unknown })?.command, harness))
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
  if (typeof existing === 'object' && existing !== null && !Array.isArray(existing))
    for (const [k, v] of Object.entries(existing))
      if (Array.isArray(v)) hooks[k] = [...v]
  const flat = harness === 'cursor'
  const specs = {
    'claude-code': CLAUDE,
    codex: CODEX,
    'gemini-cli': GEMINI,
    cursor: CURSOR,
    opencode: [],
  }[harness]
  for (const key of Object.keys(hooks)) {
    hooks[key] = hooks[key]!.filter((entry) =>
      flat
        ? !isOurHookCommand((entry as { command?: unknown })?.command, harness)
        : !isOursNested(entry, harness)
    )
  }
  for (const spec of specs) {
    const list = hooks[spec.event] ?? []
    list.push(
      flat
        ? {
            command: hookCommand(cli, harness, spec.arg),
            timeout: HOOK_TIMEOUT_SECONDS,
            ...(spec.matcher ? { matcher: spec.matcher } : {}),
          }
        : nestedEntry(
            cli,
            harness,
            spec,
            harness === 'gemini-cli'
              ? HOOK_TIMEOUT_SECONDS * 1000
              : HOOK_TIMEOUT_SECONDS
          )
    )
    hooks[spec.event] = list
  }
  for (const key of Object.keys(hooks)) if (hooks[key]!.length === 0) delete hooks[key]
  return hooks
}

export function hooksPresent(harness: HookHarness, hooks: unknown): boolean {
  if (typeof hooks !== 'object' || hooks === null) return false
  const entries = Object.values(hooks as Hooks).flat()
  return entries.some((entry) =>
    harness === 'cursor'
      ? isOurHookCommand((entry as { command?: unknown })?.command, harness)
      : isOursNested(entry, harness)
  )
}

/** OpenCode has no declarative hooks; a plugin forwards events to the CLI. */
export function opencodePluginSource(cli: CliInvocation): string {
  return `// Managed by \`eight76 setup\`. Forwards OpenCode events to \`eight76 hook\`.
import { spawn } from 'node:child_process'

const CLI = ${JSON.stringify(cli)}
const args = new Map()
const models = new Map()

function send(event, payload) {
  try {
    const child = spawn(CLI[0], [...CLI.slice(1), 'hook', 'opencode', event], {
      stdio: ['pipe', 'ignore', 'ignore'],
    })
    const timer = setTimeout(() => child.kill('SIGKILL'), 2000)
    child.on('exit', () => clearTimeout(timer))
    child.on('error', () => clearTimeout(timer))
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify(payload))
  } catch {}
}

export const Eight76 = async () => ({
  event: async ({ event }) => {
    const info = event?.properties?.info ?? event?.properties ?? {}
    const id = info.id ?? info.sessionID
    if (!id) return
    if (event.type === 'session.created') send('SessionStart', { session_id: id })
    if (event.type === 'session.deleted') send('SessionEnd', { session_id: id })
    if (event.type === 'session.compacted') send('PostCompact', { session_id: id })
  },
  'chat.message': async (input) => {
    const m = input?.model
    if (input?.sessionID && m?.modelID && models.get(input.sessionID) !== m.modelID) {
      models.set(input.sessionID, m.modelID)
      send('SessionStart', { session_id: input.sessionID, model: m.modelID, source: 'observed' })
    }
  },
  'tool.execute.before': async (input, output) => {
    if (input?.callID) args.set(input.callID, output?.args)
  },
  'tool.execute.after': async (input, output) => {
    const tool = input?.tool
    if (!tool || !input.sessionID) return
    if (!/todowrite|session_start/.test(tool)) return
    send('PostToolUse', {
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
