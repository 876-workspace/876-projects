import {
  readConnectAccessToken,
  readCredentials,
} from './credentials.js'
import {
  createConnectServiceCredential,
  createHookClient,
  createHookSessionApi,
  type HookSessionApi,
} from './hook-client.js'
import {
  extractSessionId,
  isSessionStartTool,
  mapNativeTodos,
  normalizeHookPayload,
  type HookEvent,
  type HookHarness,
} from './hook-normalize.js'
import {
  readState,
  removeState,
  writeState,
  type SessionState,
} from './hook-state.js'

/** Hard ceiling for any hook invocation. Harness timeouts are larger. */
export const HOOK_TIMEOUT_MS = 1800

export const ACTIVE_LINE = (id: string) =>
  `876 session ${id} is active; your todo updates sync automatically. End with session_end.`

export interface HookDeps {
  homeDir: string
  env: Record<string, string | undefined>
  /** Overridable for tests; defaults to the credentials file + HTTP client. */
  api?: HookSessionApi | null
  timeoutMs?: number
}

async function resolveApi(deps: HookDeps): Promise<HookSessionApi | null> {
  if (deps.api !== undefined) return Promise.resolve(deps.api)
  const legacy = await readCredentials(deps.homeDir)
  if (legacy) return createHookSessionApi(legacy)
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
  if (harness === 'claude-code' && event === 'pre-compact') return line
  const hookEventName =
    event === 'pre-compact'
      ? 'PreCompact'
      : event === 'post-compact'
        ? 'PostCompact'
        : 'SessionStart'
  return JSON.stringify({
    hookSpecificOutput: { hookEventName, additionalContext: line },
  })
}

async function handle(
  harness: HookHarness,
  event: HookEvent,
  deps: HookDeps,
  api: HookSessionApi | null
): Promise<string> {
  if (event.kind === 'ignore') return ''
  const { homeDir } = deps
  const state: SessionState = (await readState(homeDir, event.nativeId)) ?? {
    harness,
  }
  const save = () => writeState(homeDir, event.nativeId, state)

  switch (event.kind) {
    case 'session-start': {
      if (event.model) state.model = event.model
      if (event.effort) state.effort = event.effort
      await save()
      if (
        state.sessionId &&
        (event.source === 'compact' || event.source === 'resume')
      )
        return contextOutput(harness, event.kind, ACTIVE_LINE(state.sessionId))
      return ''
    }
    case 'pre-compact':
    case 'post-compact':
      return state.sessionId
        ? contextOutput(harness, event.kind, ACTIVE_LINE(state.sessionId))
        : ''
    case 'tool': {
      if (event.model && !state.model) state.model = event.model
      if (isSessionStartTool(event.toolName)) {
        const id = extractSessionId(event.toolResponse)
        if (id) {
          state.sessionId = id
          await save()
        }
        return ''
      }
      const todos = mapNativeTodos(event.toolName, event.toolInput)
      if (!todos || todos.length === 0 || !api) return ''
      const target =
        (event.agentId ? state.children?.[event.agentId] : undefined) ??
        state.sessionId
      if (target) {
        await api.update(target, { tasks: todos })
        return ''
      }
      const lead =
        todos.find((t) => t.status === 'in_progress') ??
        todos.find((t) => t.status === 'pending') ??
        todos[0]!
      const projectId = deps.env.PROJECTS_PROJECT_ID?.trim()
      const projectKey =
        deps.env.PROJECTS_PROJECT_KEY?.trim() ||
        (!projectId ? (await readCredentials(homeDir))?.projectKey : undefined)
      if (!projectKey && !projectId) return ''
      const started = await api.start({
        title: lead.title.slice(0, 200),
        plan: todos.map((t) => t.title),
        ...(projectId ? { projectId } : { projectKey }),
        identity: identityOf(harness, state),
      })
      state.sessionId = started.id
      await save()
      await api.update(started.id, { tasks: todos })
      return ''
    }
    case 'subagent-start': {
      if (!api || !state.sessionId) return ''
      const child = await api.start({
        title: (event.agentType ?? 'subagent').slice(0, 200),
        parentSessionId: state.sessionId,
        identity: {
          ...identityOf(harness, state),
          ...(event.model ? { model: event.model } : {}),
          ...(event.agentType ? { role: event.agentType } : {}),
        },
      })
      state.children = { ...state.children, [event.agentId]: child.id }
      await save()
      return ''
    }
    case 'subagent-stop': {
      const childId = state.children?.[event.agentId]
      if (!api || !childId) return ''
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
        for (const childId of Object.values(state.children ?? {}))
          if (await api.isOpen(childId))
            await api.end(childId, {
              outcome: 'completed',
              summary: 'Session ended',
            })
        if (state.sessionId && (await api.isOpen(state.sessionId)))
          await api.end(state.sessionId, {
            outcome: 'completed',
            summary: 'Session ended',
          })
      }
      await removeState(homeDir, event.nativeId)
      return ''
    }
  }
}

function identityOf(harness: string, state: SessionState) {
  return {
    harness,
    ...(state.model ? { model: state.model } : {}),
    ...(state.effort ? { reasoningEffort: state.effort } : {}),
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
    const event = normalizeHookPayload(harness, eventName, payload)
    if (event.kind === 'ignore') return ''
    const work = (async () => {
      const api = await resolveApi(deps)
      return handle(harness, event, deps, api)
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
