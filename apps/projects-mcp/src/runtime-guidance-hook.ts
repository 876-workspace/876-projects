import { z } from 'zod'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import {
  invalidateRuntimeGuidance,
  readRuntimeGuidance,
  runtimeGuidanceText,
} from './runtime-guidance'
import {
  COMPLETION_AUDIT,
  PR_METADATA_REMINDER,
  RUNTIME_INVARIANT,
} from './tracking-reminders'
import {
  runtimeGuidanceSnapshotSchema,
  selectRuntimeCards,
  type RuntimeGuidanceBoundary,
} from '@876/projects/guidance'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'

const eventSchema = z.object({
  session_id: z.string().min(1).max(300),
  hook_event_name: z.enum([
    'SessionStart',
    'PreCompact',
    'PostCompact',
    'PostToolUse',
    'PostToolUseFailure',
    'SubagentStart',
    'SubagentStop',
    'Stop',
    'SessionEnd',
  ]),
  source: z.string().optional(),
  tool_name: z.string().max(200).optional(),
  stop_hook_active: z.boolean().optional(),
})
const cacheSchema = z.object({
  snapshot: runtimeGuidanceSnapshotSchema,
  rehydrate: z.boolean(),
  lastToolObligationHash: z.string().nullable().optional(),
})

/** Stable identity for edge-triggered tool guidance: same obligations, no injection. */
export function obligationHash(
  obligations: { code: string; severity: string; message: string }[]
): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        obligations.map((item) => [item.code, item.severity, item.message])
      )
    )
    .digest('hex')
}

export function runtimeHookOutput(
  harness: 'codex-cli' | 'claude-code',
  name: string,
  text: string,
  shadow: boolean
) {
  if (shadow || ['PreCompact', 'PostCompact', 'SessionEnd'].includes(name))
    return {}
  if (harness === 'codex-cli' && ['Stop', 'SubagentStop'].includes(name))
    return { systemMessage: text }
  return {
    hookSpecificOutput: { hookEventName: name, additionalContext: text },
  }
}

// Verified 2026-10-14: learn.chatgpt.com/docs/hooks and code.claude.com/docs/en/hooks.
// Claude compact/end events do not support context output; defer recovery to the next supported event.
export async function runtimeGuidanceHook(
  client: ProjectsOperatorClient,
  config: Config,
  harness: 'codex-cli' | 'claude-code',
  payload: unknown,
  binding: { executionId: string; externalSessionId: string },
  directory = join(homedir(), '.876', 'runtime', 'guidance')
) {
  const event = eventSchema.parse(payload)
  const name = event.hook_event_name
  const feedback = (text: string) =>
    runtimeHookOutput(harness, name, text, config.guidanceMode === 'shadow')
  if (event.session_id !== binding.externalSessionId)
    return feedback(
      'AUTH_RECOVERY_REQUIRED: Bind this native session to its own assigned Execution. Never borrow a parent identity or lease.'
    )
  if (event.stop_hook_active || name === 'SessionEnd') return {}
  // SubagentStart injects into the child. A root binding must never become the child’s assignment.
  if (name === 'SubagentStart')
    return feedback(
      '876 Projects child startup: fetch your Brief and own Execution context; bind your own native session, maintain assigned Tasks and submit your own Report. Root remains responsible for shared Run state and integration. Never inherit the root lease or execution identity.'
    )
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        config.apiUrl,
        config.organizationId,
        config.principal?.grant.executionId,
        binding,
        harness,
      ])
    )
    .digest('hex')
  const path = join(directory, `${key}.json`)
  let cached: z.infer<typeof cacheSchema> | null = null
  try {
    cached = cacheSchema.parse(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      process.stderr.write(
        '[876 Projects Runtime Guidance] Invalid cache ignored.\n'
      )
  }
  const boundary: RuntimeGuidanceBoundary =
    name === 'Stop' || name === 'SubagentStop'
      ? 'stop'
      : name === 'SessionStart'
        ? event.source === 'resume'
          ? 'resume'
          : event.source === 'compact'
            ? 'compact'
            : 'startup'
        : name === 'PreCompact' || name === 'PostCompact' || cached?.rehydrate
          ? 'compact'
          : 'tool'
  const now = Math.floor(Date.now() / 1000)
  const projectsTool = /^(?:mcp__)?876[_-]projects/.test(event.tool_name ?? '')
  const fresh =
    cached &&
    now >= cached.snapshot.generatedAt &&
    now - cached.snapshot.generatedAt <
      (cached.snapshot.obligations.length ? 2 : 8) &&
    (cached.snapshot.presence.expiresAt === null ||
      cached.snapshot.presence.expiresAt >= now)
  const useCache = boundary === 'tool' && !projectsTool && fresh
  if (projectsTool) invalidateRuntimeGuidance(client)
  const result =
    useCache && cached
      ? { data: cached.snapshot, error: null }
      : await readRuntimeGuidance(client, config, binding.executionId, boundary)
  if (result.error)
    return feedback(
      `${RUNTIME_INVARIANT}\nGUIDANCE_NOT_RESOLVED: Preserve known IDs and successful writes; repair tracking. Live presence loss requires repair before continuing work.${boundary === 'stop' ? `\n${COMPLETION_AUDIT}` : ''}`
    )
  if (
    result.data.identity.externalSessionId !== event.session_id ||
    result.data.identity.harness !==
      (harness === 'codex-cli' ? 'codex' : 'claude')
  )
    return feedback(
      'AUTH_RECOVERY_REQUIRED: Assigned Execution/native session linkage does not match. Restore the actual runtime; never borrow its lease.'
    )
  const compact = name === 'PreCompact' || name === 'PostCompact'
  const currentObligationHash = obligationHash(result.data.obligations)
  try {
    const continuation =
      boundary === 'tool'
        ? result
        : await readRuntimeGuidance(client, config, binding.executionId, 'tool')
    if (continuation.error) throw new Error('runtime-cache-unavailable')
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const temporary = `${path}.${randomUUID()}.tmp`
    await writeFile(
      temporary,
      JSON.stringify({
        snapshot: continuation.data,
        rehydrate: compact,
        lastToolObligationHash:
          boundary === 'tool'
            ? currentObligationHash
            : (cached?.lastToolObligationHash ?? null),
      }),
      { mode: 0o600 }
    )
    await rename(temporary, path)
  } catch {
    process.stderr.write(
      '[876 Projects Runtime Guidance] Cache unavailable; next hook will refresh.\n'
    )
  }
  if (config.guidanceMode === 'shadow') {
    process.stderr.write(
      `[876 Projects Runtime Guidance shadow] ${boundary}: ${result.data.obligations.map((i) => i.code).join(',') || 'healthy'}\n`
    )
    return {}
  }
  if (compact) return {}
  const extras: string[] = []
  if (name === 'PostToolUseFailure')
    extras.push(
      'A tool failure does not complete work. Preserve Tasks, repair while actively Live, and record only real blockers.'
    )
  if (name === 'SubagentStop')
    extras.push(
      'Root: inspect the child Report and reconcile integration. A child Report does not complete the shared Run.'
    )
  if (
    /^Bash$|^shell$|github|gh_|pull_request|development_link/.test(
      event.tool_name ?? ''
    )
  )
    extras.push(PR_METADATA_REMINDER)
  // Scenario cards (§14.5): lifecycle orientation plus an edge-triggered
  // presence-loss card. Cards ride the extras budget, so injection stays
  // capped and the presence-loss card fires once per transition.
  for (const card of selectRuntimeCards({
    boundary,
    presenceState: result.data.presence.state,
    previousPresenceState: cached?.snapshot.presence.state ?? null,
    executionId: result.data.assignment.executionId,
    harness: result.data.identity.harness,
  }))
    extras.push(card.text)
  // Edge-triggered tool guidance: a healthy unchanged boundary injects
  // nothing. Changed obligations and meaningful extras still inject.
  if (
    boundary === 'tool' &&
    extras.length === 0 &&
    cached?.lastToolObligationHash === currentObligationHash
  )
    return {}
  const text = [
    runtimeGuidanceText(
      result.data,
      boundary,
      extras.join(' ').split(/\s+/).length
    ),
    ...extras,
  ].join('\n')
  return feedback(text)
}
