import { redactSecretShapes } from './secret-shapes.js'

/**
 * Harness-neutral "what is this agent doing now" signal. One current value per
 * Execution, overwritten in place (no row per event). Only derived, short,
 * sanitized text is allowed: a tool category and a file basename, never
 * prompts, file contents, command arguments or tool output.
 */
export const AGENT_ACTIVITY_KINDS = [
  'reading',
  'editing',
  'running',
  'searching',
  'delegating',
  'waiting',
  'thinking',
] as const
export type AgentActivityKind = (typeof AGENT_ACTIVITY_KINDS)[number]

/** plan: the harness's own present-tense task text; tool: derived from a tool event. */
export const AGENT_ACTIVITY_SOURCES = ['plan', 'tool', 'harness'] as const
export type AgentActivitySource = (typeof AGENT_ACTIVITY_SOURCES)[number]

export const AGENT_ACTIVITY_MAX_CHARS = 120

export interface AgentActivityInput {
  text: string
  kind: AgentActivityKind
  source: AgentActivitySource
  /** Unix seconds the activity was observed; the server uses its own clock when absent. */
  at?: number
  /** Optional short present-tense title that follows the activity (e.g. a task's activeForm). */
  title?: string
}

export interface AgentActivity {
  text: string
  kind: AgentActivityKind
  source: AgentActivitySource
  /** ISO timestamp of the observation. */
  at: string
  title?: string | null
}

// Long opaque strings (hex or base64-ish) are never a useful label. Reports keep
// them, because commit ids and paths look the same.
const OPAQUE_TEXT = /\b[A-Za-z0-9+/_-]{40,}={0,2}/g

const redactLabel = (text: string): string =>
  redactSecretShapes(text).replace(OPAQUE_TEXT, '[redacted]')

/** The longest text of a refusal or an end that a reader gets. */
export const HARNESS_REFUSAL_MAX_CHARS = 900

/** Preserve the harness's error text while removing credentials and terminal controls. */
export function sanitizeHarnessRefusal(value: string): string {
  // eslint-disable-next-line no-control-regex
  return redactLabel(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, '').trim().slice(0, HARNESS_REFUSAL_MAX_CHARS)
}

/**
 * Collapse to one line, redact anything resembling a secret or a URL with
 * credentials, and cap at 120 characters. Returns null when nothing is left.
 */
export function sanitizeActivityText(
  value: unknown,
  max = AGENT_ACTIVITY_MAX_CHARS
): string | null {
  if (typeof value !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const text = redactLabel(value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
