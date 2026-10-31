import { readConnectAccessToken, readCredentials } from './credentials.js'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import { GUIDANCE_NUDGE } from './hook-config.js'
import { readHookIdentity, transcriptModel } from './hook-identity.js'
import {
  createConnectServiceCredential,
  createHookClient,
  createHookSessionApi,
  type HookSessionApi,
} from './hook-client.js'
import {
  extractSessionId,
  isSessionStartTool,
  applyTaskTool,
  mapNativeTodos,
  normalizeHookPayload,
  type HookEvent,
  type HookHarness,
} from './hook-normalize.js'
import {
  readState,
  removeState,
  writeState,
  withSessionStateLock,
  type SessionState,
} from '@876/projects/agent-session-state'

/** Hard ceiling for any hook invocation. Harness timeouts are larger. */
export const HOOK_TIMEOUT_MS = 8000

/** Guard common direct delegate commands before any session or network work. */
export function delegationDenial(payload: unknown): string | null {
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
    ? 'Launch delegated workers with eight76 agent run <harness> ... -- <harness command>; details: guidance_get("projects/workflows").'
    : null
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
// merely mentions a delegate CLI (grep, echo, commit messages) is allowed.
// Every simple command is checked on its own: a tracked launch elsewhere in
// the same Bash invocation does not authorize an unrelated raw launch.
function launchesDelegate(source: string, depth = 0): boolean {
  if (depth > 4) return false
  const { commands, substitutions } = splitShell(source)
  if (substitutions.some((inner) => launchesDelegate(inner, depth + 1)))
    return true
  return commands.some((rawWords) => {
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
    if (name === 'eight76') return false
    if (SHELLS.has(name)) {
      const flag = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg))
      return flag >= 0 && launchesDelegate(args[flag + 1] ?? '', depth + 1)
    }
    const profile = Object.values(HARNESS_LAUNCH_PROFILES).find((entry) =>
      entry.binaries.includes(name)
    )
    if (!profile) return false
    const { help, version, readOnly } = profile.probes
    const sameArgs = (probe: readonly string[]) =>
      probe.length === args.length &&
      probe.every((arg, index) => arg === args[index])
    // Read-only subcommands (`models`, `mcp list`) accept further arguments;
    // flag probes such as --help or -v must match exactly.
    const subcommandProbe = (probe: readonly string[]) =>
      !probe[0]!.startsWith('-') &&
      probe.every((arg, index) => arg === args[index])
    return ![help, version, ...readOnly].some(
      (probe) => sameArgs(probe) || subcommandProbe(probe)
    )
  })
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

export const ACTIVE_LINE = (id: string) =>
  `876 session ${id} is active; your todo updates sync automatically. End with session_end.`

export { GUIDANCE_NUDGE }

export interface HookDeps {
  homeDir: string
  env: Record<string, string | undefined>
  /** Overridable for tests; defaults to the credentials file + HTTP client. */
  api?: HookSessionApi | null
  timeoutMs?: number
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
      ? createHookSessionApi({
          projectsApiUrl: PROJECTS_API_URL,
          organizationId: PROJECTS_ORGANIZATION_ID,
          delegationToken: PROJECTS_DELEGATION_TOKEN,
        })
      : null
  }
  const legacy = await readCredentials(deps.homeDir)
  if (legacy) return createHookSessionApi(legacy)
  // No platform key on this machine: fall back to the OAuth connect session,
  // whose per-read access token helper refreshes and persists on expiry.
  try {
    const connect = await readConnectAccessToken(deps.homeDir)
    const organizationId = connect?.session.organizationId
    if (!connect || !organizationId) return null
    const baseUrl = connect.session.projectsApiUrl ?? connect.session.origin
    return createHookClient({
      projectsApiUrl: baseUrl,
      organizationId,
      credential: createConnectServiceCredential(() =>
        readConnectAccessToken(deps.homeDir).then(
          (read) => read?.accessToken ?? null
        )
      ),
    })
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

const PRECREATED_WORKER_WINDOW_MS = 5 * 60_000

async function handle(
  harness: HookHarness,
  event: HookEvent,
  deps: HookDeps,
  api: HookSessionApi | null
): Promise<string> {
  if (event.kind === 'ignore') return ''
  const { homeDir } = deps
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
    ...(deps.env.PROJECTS_EXECUTION_ID
      ? { sessionId: deps.env.PROJECTS_EXECUTION_ID }
      : {}),
  }
  if (organizationId) state.organizationId = organizationId
  if (deps.env.PROJECTS_EXECUTION_ID && !state.parentNativeId)
    state.sessionId = deps.env.PROJECTS_EXECUTION_ID
  const save = () => writeState(homeDir, event.nativeId, state)
  const ensureSession = async (
    title: string,
    parentSessionId?: string,
    plan?: string[]
  ) => {
    if (state.sessionId || !api) return
    // Scoped delegated hooks must only update their launcher-created execution.
    if (deps.env.PROJECTS_DELEGATION_TOKEN) return
    const projectId = deps.env.PROJECTS_PROJECT_ID?.trim()
    const projectKey =
      deps.env.PROJECTS_PROJECT_KEY?.trim() ||
      (!projectId ? (await readCredentials(homeDir))?.projectKey : undefined)
    if (!parentSessionId && !projectId && !projectKey) return
    const started = await api.start({
      title: title.slice(0, 200),
      ...(plan ? { plan, stage: 'planning' as const } : {}),
      ...(parentSessionId
        ? { parentSessionId }
        : projectId
          ? { projectId }
          : { projectKey }),
      identity: identityOf(harness, state),
    })
    state.sessionId = started.id
    await save()
  }

  switch (event.kind) {
    case 'session-start': {
      const configured = await readHookIdentity(harness, deps)
      state.model =
        event.model ??
        (await transcriptModel(event.transcriptPath)) ??
        state.model ??
        configured.model
      state.effort = event.effort ?? state.effort ?? configured.effort
      state.version = event.version ?? configured.version ?? state.version
      if (event.role) state.role = event.role
      if (event.parentNativeId) state.parentNativeId = event.parentNativeId
      await save()
      const parent = state.parentNativeId
        ? await readState(homeDir, state.parentNativeId)
        : null
      if (state.parentNativeId && !parent?.sessionId) return ''
      // Connection establishment discovers identity; only work creates presence.
      if (parent?.sessionId)
        await ensureSession('Delegated work', parent.sessionId)
      if (api && state.sessionId)
        await api.update(state.sessionId, {
          identity: identityOf(harness, state),
        })
      return contextOutput(
        harness,
        event.kind,
        state.sessionId
          ? `${GUIDANCE_NUDGE} ${ACTIVE_LINE(state.sessionId)}`
          : GUIDANCE_NUDGE
      )
    }
    case 'prompt': {
      // Prompt text is private chat content; never publish it as a title.
      // Guidance is injected at session start only; prompts just count as activity.
      if (state.sessionId && api) await api.update(state.sessionId, {})
      return ''
    }
    case 'identity': {
      if (event.agentId) {
        const childId = state.children?.[event.agentId]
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
      // Stop fires every turn: refresh from the transcript, write only on change.
      const model = event.model ?? (await transcriptModel(event.transcriptPath))
      const changed =
        (model !== undefined && model !== state.model) ||
        (event.effort !== undefined && event.effort !== state.effort) ||
        (event.version !== undefined && event.version !== state.version) ||
        (event.role !== undefined && event.role !== state.role)
      if (!changed) {
        // A turn ended: that is activity, even when nothing about the agent changed.
        if (api && state.sessionId && !event.agentId)
          await api.update(state.sessionId, {})
        return ''
      }
      if (model) state.model = model
      if (event.effort) state.effort = event.effort
      if (event.version) state.version = event.version
      if (event.role) state.role = event.role
      await save()
      if (api && state.sessionId)
        await api.update(state.sessionId, {
          identity: identityOf(harness, state),
        })
      return ''
    }
    case 'pre-compact':
    case 'post-compact':
      return state.sessionId
        ? contextOutput(harness, event.kind, ACTIVE_LINE(state.sessionId))
        : ''
    case 'tool': {
      if (!event.agentId && event.model) state.model = event.model
      if (!event.agentId && event.effort) state.effort = event.effort
      if (!event.agentId && !state.model) {
        state.model = await transcriptModel(event.transcriptPath)
        if (state.model) await save()
      }
      if (isSessionStartTool(event.toolName)) {
        // Only a root start binds the caller; a child start (parent set) never touches the binding.
        const input = (event.toolInput ?? {}) as {
          parent?: unknown
          parentSessionId?: unknown
        }
        if (input.parent || input.parentSessionId) return ''
        const id = extractSessionId(event.toolResponse)
        if (id) {
          if (event.agentId)
            state.children = { ...state.children, [event.agentId]: id }
          else state.sessionId = id
          await save()
          if (api)
            await api.update(id, {
              identity: {
                ...identityOf(harness, event.agentId ? { harness } : state),
                ...(event.model ? { model: event.model } : {}),
                ...(event.effort ? { reasoningEffort: event.effort } : {}),
              },
            })
        }
        return ''
      }
      // Incremental task tools never send the whole plan; rebuild it here.
      const rebuilt = event.agentId
        ? null
        : applyTaskTool(
            event.toolName,
            event.toolInput,
            event.toolResponse,
            state.tasks
          )
      if (rebuilt) {
        state.tasks = rebuilt
        await save()
      }
      const todos =
        rebuilt?.map(({ title, status }) => ({ title, status })) ??
        mapNativeTodos(event.toolName, event.toolInput)
      if (!todos || !api) return ''
      // Never attach an unbound subagent's plan to the parent.
      if (event.agentId && !state.children?.[event.agentId]) return ''
      const target =
        (event.agentId ? state.children?.[event.agentId] : undefined) ??
        state.sessionId
      if (target) {
        await api.update(target, {
          tasks: todos,
          ...(event.model || event.effort
            ? {
                identity: {
                  harness,
                  ...(event.model ? { model: event.model } : {}),
                  ...(event.effort ? { reasoningEffort: event.effort } : {}),
                  source: 'observed' as const,
                },
              }
            : {}),
        })
        return ''
      }
      if (todos.length === 0) return ''
      const lead =
        todos.find((t) => t.status === 'in_progress') ??
        todos.find((t) => t.status === 'pending') ??
        todos[0]!
      await ensureSession(
        lead.title,
        undefined,
        todos.map((t) => t.title)
      )
      if (state.sessionId) await api.update(state.sessionId, { tasks: todos })
      return ''
    }
    case 'subagent-start': {
      if (!api || !state.sessionId) return ''
      if (state.children?.[event.agentId])
        return contextOutput(
          harness,
          event.kind,
          ACTIVE_LINE(state.children[event.agentId]!)
        )
      // Reuse an orchestrator-precreated worker (<=5 min old, not yet bound) instead of duplicating it.
      const bound = new Set(Object.values(state.children ?? {}))
      const reusable = (await api.listWorkers(state.sessionId).catch(() => []))
        .filter(
          (w) =>
            !bound.has(w.id) &&
            Date.now() - w.startedAt <= PRECREATED_WORKER_WINDOW_MS
        )
        .sort(
          (a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id)
        )[0]
      if (reusable) {
        state.children = { ...state.children, [event.agentId]: reusable.id }
        await save()
        await api.update(reusable.id, {
          identity: {
            harness,
            ...(event.model ? { model: event.model } : {}),
            ...(event.effort ? { reasoningEffort: event.effort } : {}),
            source: 'observed',
          },
        })
        return contextOutput(harness, event.kind, ACTIVE_LINE(reusable.id))
      }
      const child = await api.start({
        title: (event.agentType ?? 'subagent').slice(0, 200),
        parentSessionId: state.sessionId,
        identity: {
          ...identityOf(harness, { harness, version: state.version }),
          ...(event.model ? { model: event.model } : {}),
          ...(event.effort ? { reasoningEffort: event.effort } : {}),
          ...(event.agentType ? { role: event.agentType } : {}),
        },
      })
      state.children = { ...state.children, [event.agentId]: child.id }
      await save()
      return contextOutput(harness, event.kind, ACTIVE_LINE(child.id))
    }
    case 'subagent-stop': {
      const childId = state.children?.[event.agentId]
      if (!api || !childId) return ''
      if (event.model || event.effort)
        await api.update(childId, {
          identity: {
            harness,
            ...(event.model ? { model: event.model } : {}),
            ...(event.effort ? { reasoningEffort: event.effort } : {}),
            source: 'observed',
          },
        })
      if (await api.isOpen(childId))
        await api.end(childId, {
          outcome: 'completed',
          summary: 'Session ended',
        })
      delete state.children![event.agentId]
      await save()
      return ''
    }
    case 'session-end': {
      if (api) {
        const ids = [...Object.values(state.children ?? {})]
        // The delegated launcher owns the process exit outcome and token revocation.
        if (state.sessionId && !deps.env.PROJECTS_DELEGATION_TOKEN)
          ids.push(state.sessionId)
        await Promise.all(
          ids.map(async (id) => {
            if (await api.isOpen(id))
              await api.end(id, {
                outcome: 'completed',
                summary: 'Session ended',
              })
          })
        )
      }
      await removeState(homeDir, event.nativeId)
      return ''
    }
  }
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
 * Entry point. Never throws, never exceeds the timeout, and returns only the
 * stdout the harness expects (empty for pure bookkeeping).
 */
export async function runHook(
  harness: HookHarness,
  eventName: string,
  stdin: string,
  deps: HookDeps
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    let payload: unknown = {}
    try {
      payload = stdin.trim() ? JSON.parse(stdin) : {}
    } catch {
      return ''
    }
    if (harness === 'claude-code' && eventName === 'PreToolUse') {
      const reason = delegationDenial(payload)
      return reason
        ? JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: reason,
            },
          })
        : ''
    }
    const event = normalizeHookPayload(harness, eventName, payload)
    if (event.kind === 'ignore') return ''
    const work = (async () => {
      const api = await resolveApi(deps)
      return withSessionStateLock(deps.homeDir, event.nativeId, () =>
        handle(harness, event, deps, api)
      )
    })()
    work.catch(() => undefined)
    const timeout = new Promise<string>((resolve) => {
      timer = setTimeout(() => resolve(''), deps.timeoutMs ?? HOOK_TIMEOUT_MS)
    })
    return await Promise.race([work.catch(() => ''), timeout])
  } catch {
    return ''
  } finally {
    if (timer) clearTimeout(timer)
  }
}
