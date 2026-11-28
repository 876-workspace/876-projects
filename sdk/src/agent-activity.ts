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

const SECRET_PATTERNS: RegExp[] = [
  // URL credentials and query strings (tokens often travel in them).
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@[^\s]*/gi,
  /\bhttps?:\/\/[^\s]*[?&](?:token|key|secret|sig|signature|password|auth|access_token)=[^\s]*/gi,
  // Well-known token shapes.
  /\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  // key=value / key: value assignments of sensitive names.
  /\b[\w.-]*(?:secret|token|password|passwd|api[_-]?key|credential|authorization)[\w.-]*\s*[:=]\s*\S+/gi,
  // Long opaque strings (hex or base64-ish) are never a useful label.
  /\b[A-Za-z0-9+/_-]{40,}={0,2}/g,
]

/** Preserve the harness's error text while removing credentials and terminal controls. */
export function sanitizeHarnessRefusal(value: string): string {
  let text = value
  for (const pattern of SECRET_PATTERNS) text = text.replace(pattern, '[redacted]')
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, '').trim().slice(0, 900)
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
  let text = value
  for (const pattern of SECRET_PATTERNS)
    text = text.replace(pattern, '[redacted]')
  // eslint-disable-next-line no-control-regex
  text = text
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
