import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { cardText } from '@876/projects/guidance'
import { getRequestSession } from './agent-session-tools.js'
import type { Config } from './config.js'
import { clearGuidanceCaches } from './guidance-tools.js'

/**
 * A running MCP learns about published guidance without a restart. It checks
 * the server's guidance version at most every CHECK_INTERVAL_MS, only while
 * tools are being called (no timers), and adds one short notice per change.
 * A failed tool keeps its error unchanged; at most one troubleshooting card is
 * appended per session and artifact revision.
 */
export const CHECK_INTERVAL_MS = 60_000
const REQUEST_TIMEOUT_MS = 2_000
const MAX_TRACKED = 200

/** Agent-facing wording; reviewed by the user, so keep it short and plain. */
export const DEGRADED_NOTICE =
  'Guidance could not be verified; using bundled defaults.'
export const updatedNotice = (slugs: string[]) =>
  slugs.length
    ? `Guidance updated: ${slugs.join(', ')}. Call projects_read resource guidance(<slug>) to read.`
    : 'Guidance updated. Call projects_context to see what changed.'
export const SETTINGS_UPDATED_NOTICE =
  'Settings updated: call projects_context to read them.'

type ToolResult = {
  isError?: boolean
  content?: { type: string; text?: string }[]
  structuredContent?: Record<string, unknown>
  _meta?: Record<string, unknown>
}

export type FailureClass =
  | 'invalid-input'
  | 'unauthorized'
  | 'unavailable'
  | 'missing-context'
  | 'client-outdated'
  | 'server-error'

export function classifyFailure(code: string): FailureClass {
  if (code === 'projects/client-outdated') return 'client-outdated'
  if (/invalid-(request|input|argument)|validation|invalid-params/.test(code))
    return 'invalid-input'
  if (/unauthori[sz]ed|forbidden|permission|auth\//.test(code))
    return 'unauthorized'
  if (/unavailable|rate-limited|timeout|invalid-response/.test(code))
    return 'unavailable'
  if (/not-found|missing|no-session|no-context|requires-/.test(code))
    return 'missing-context'
  return 'server-error'
}

function boundedAdd(set: Set<string>, key: string) {
  if (set.size >= MAX_TRACKED) set.delete(set.values().next().value as string)
  set.add(key)
}

export function errorCodeOf(result: ToolResult): string | null {
  const code = (
    result.structuredContent?.error as { code?: unknown } | undefined
  )?.code
  return typeof code === 'string' && code ? code : null
}

export interface LiveGuidanceOptions {
  now?: () => number
  sessionId?: () => string | undefined
}

export function createLiveGuidance(
  client: ProjectsOperatorClient,
  config: Config,
  options: LiveGuidanceOptions = {}
) {
  const now = options.now ?? Date.now
  const sessionOf =
    options.sessionId ??
    (() =>
      getRequestSession() ?? config.principal?.grant.executionId ?? undefined)
  const org = config.organizationId
  const channel = config.guidanceMode === 'canary' ? 'canary' : 'stable'

  let version: number | null = null
  let lastCheck = Number.NEGATIVE_INFINITY
  let inFlight: Promise<string | null> | null = null
  // Digests of the guidance this session last saw, to name only what changed.
  const seen = new Map<string, string>()
  const degradedShown = new Set<string>()
  const cardsShown = new Set<string>()
  // Notices are claimed per session so parallel sessions each get their own.
  const noticePending = new Map<string, string>()

  async function snapshot(session: string | undefined) {
    const response = await client.guidance.resolve(
      org,
      {
        channel,
        boundary: 'resume',
        ...(session ? { executionId: session } : {}),
      },
      { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
    )
    if (response.error) throw new Error(response.error.message)
    return [
      ...response.data.required,
      ...response.data.recommended,
      ...response.data.optional,
    ]
  }

  /** Returns a degraded marker when the version cannot be read. */
  async function check(
    session: string | undefined
  ): Promise<'degraded' | null> {
    try {
      const response = await client.guidance.version(
        org,
        { channel },
        { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
      )
      if (response.error) throw new Error(response.error.message)
      const next = response.data.version
      if (version === null) {
        version = next
        for (const entry of await snapshot(session).catch(() => []))
          seen.set(entry.slug, entry.digest)
        return null
      }
      if (next === version) return null
      version = next
      clearGuidanceCaches()
      const entries = await snapshot(session)
      const changed = entries
        .filter((entry) => seen.get(entry.slug) !== entry.digest)
        .map((entry) => entry.slug)
      seen.clear()
      for (const entry of entries) seen.set(entry.slug, entry.digest)
      noticePending.set(
        session ?? '-',
        changed.length ? updatedNotice(changed) : SETTINGS_UPDATED_NOTICE
      )
      return null
    } catch {
      return 'degraded'
    }
  }

  async function boundary(session: string | undefined, force = false) {
    if (!force && now() - lastCheck < CHECK_INTERVAL_MS) return null
    lastCheck = now()
    // One check at a time; concurrent tool calls share it.
    const run = (inFlight ??= check(session).finally(() => {
      inFlight = null
    }))
    return run
  }

  async function failureCard(
    session: string | undefined,
    toolName: string,
    code: string
  ) {
    try {
      const response = await client.guidance.resolve(
        org,
        {
          channel,
          boundary: 'resume',
          toolName,
          errorCode: code,
          ...(session ? { executionId: session } : {}),
        },
        { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
      )
      if (response.error) return null
      const entries = [
        ...response.data.required,
        ...response.data.recommended,
        ...response.data.optional,
      ]
      for (const entry of entries) {
        const key = `${org}:${session ?? '-'}:${entry.revisionId}`
        if (cardsShown.has(key)) continue
        boundedAdd(cardsShown, key)
        return entry
      }
    } catch {
      /* A missing card never changes the tool outcome. */
    }
    return null
  }

  return {
    /** Visible for tests and the session-start check. */
    async refresh(force = false) {
      return boundary(sessionOf(), force)
    },
    async decorate(toolName: string, result: ToolResult): Promise<ToolResult> {
      const session = sessionOf()
      const additions: string[] = []
      // Telemetry goes in `_meta` so structuredContent stays exactly as the tool returned it.
      const meta: Record<string, unknown> = {}
      let card: unknown
      const degraded = await boundary(session)
      if (degraded === 'degraded') {
        const key = session ?? '-'
        if (!degradedShown.has(key)) {
          boundedAdd(degradedShown, key)
          additions.push(DEGRADED_NOTICE)
          meta['projects/guidanceStatus'] = 'unverified'
        }
      } else {
        const notice = noticePending.get(session ?? '-')
        if (notice) {
          noticePending.delete(session ?? '-')
          additions.push(notice)
          meta['projects/guidanceUpdated'] = true
        }
      }
      if (result.isError) {
        const code = errorCodeOf(result)
        if (code) {
          meta['projects/failure'] = { class: classifyFailure(code), code }
          const entry = await failureCard(session, toolName, code)
          if (entry) {
            additions.push(`Guidance: ${cardText(entry.card)}`)
            card = entry.card
          }
        }
      }
      if (!additions.length && !Object.keys(meta).length) return result
      return {
        ...result,
        // The original error text and code are never altered, only extended.
        content: [
          ...(result.content ?? []),
          ...additions.map((text) => ({ type: 'text', text })),
        ],
        ...(card
          ? {
              structuredContent: {
                ...result.structuredContent,
                guidance: card,
              },
            }
          : {}),
        _meta: { ...result._meta, ...meta },
      }
    },
  }
}

/** Wraps every tool handler so notices and failure cards need no per-tool code. */
export function withLiveGuidance(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  options?: LiveGuidanceOptions
): McpServer {
  const live = createLiveGuidance(client, config, options)
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: unknown,
        handler: (...args: unknown[]) => Promise<ToolResult> | ToolResult
      ) => {
        if (typeof handler !== 'function')
          return register(name, definition, handler)
        return register(name, definition, async (...args: unknown[]) => {
          const result = await handler(...args)
          if (!result || typeof result !== 'object') return result
          try {
            return await live.decorate(name, result)
          } catch {
            return result
          }
        })
      }
    },
  })
}
