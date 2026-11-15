import { sanitizeActivityText } from '@876/projects/agent-activity'

import { terminalFailureMessage } from '../end-reason.js'
import {
  createBucketMap,
  inferWindowKind,
  type BucketMap,
} from './buckets.js'
import { parseQuotaReset } from './quota.js'

export type QuotaLaunch = {
  harness: string
  account?: string | null
  model: string
}

export type QuotaParseInput = {
  exitCode: number | null
  signal: string | null
  tail: string
  launch: QuotaLaunch
  /** The process is still alive: a startup watch reading its output. */
  alive?: boolean
  /** Unix seconds; reset times are relative to it. */
  now?: number
  /** Zone for a time with none of its own; defaults to the machine's. */
  timeZone?: string
  buckets?: BucketMap
}

export type QuotaParse = {
  class: 'quota' | 'auth' | 'none'
  bucket?: string
  resetsAt?: number
  windowKind?: string
  /** The window was chosen from the reset time, not named by the harness. */
  windowInferred?: boolean
  /** The line the verdict rests on, sanitized. */
  evidence: string
}

const NONE: QuotaParse = { class: 'none', evidence: '' }
const EVIDENCE_MAX = 200

type Matcher = {
  quota: RegExp
  auth: RegExp
  /** A window the harness names in its own words, when it does. */
  window?: (line: string) => string | null
}

const MATCHERS: Record<string, Matcher> = {
  // "You've hit your usage limit. … or try again at Nov 15th 2:08 AM."
  codex: {
    quota: /hit your usage limit|usage_limit_reached/i,
    auth: /not logged in|please (?:run )?(?:codex )?login|401\b.*unauthori[sz]ed|unauthori[sz]ed.*\b401\b|invalid api key|token (?:expired|invalid)|refresh token/i,
  },
  // `agy` exits 3 with an AGY_ERROR event: "RESOURCE_EXHAUSTED (code 429): Individual
  // quota reached … Resets in 20h48m".
  agy: {
    quota: /RESOURCE_EXHAUSTED|Individual quota reached|\bcode 429\b/i,
    auth: /UNAUTHENTICATED|not logged in|please (?:run )?\/?login|sign in required|\b401\b.*(?:unauthori[sz]ed|unauthenticated)|invalid api key/i,
  },
  // "You've hit your session limit · resets 3am (America/New_York)".
  claude: {
    quota:
      /hit your (?:session|weekly|monthly|[\w'’ -]{1,40}?) limit|reached your [\w'’ -]{1,40}? limit|usage limit reached|session limit reached|weekly limit reached/i,
    auth: /not logged in|please run \/login|invalid api key|oauth token has expired|authentication_error|\b401\b.*unauthori[sz]ed|unauthori[sz]ed.*\b401\b/i,
    window: (line) =>
      /session limit/i.test(line)
        ? 'five_hour'
        : /weekly limit|limit for this week|this week/i.test(line)
          ? 'weekly'
          : null,
  },
}

/** The text a verdict may rest on: the last terminal event or a plain tail. */
function candidateLines(input: QuotaParseInput): string[] {
  const failed = input.exitCode !== 0 || input.signal !== null
  const lines = input.tail.split(/\r?\n/).filter((line) => line.trim())
  let lastType: string | null = null
  let agyError: string | null = null
  for (const line of lines) {
    try {
      const event = JSON.parse(line)
      const inner = event.msg ?? event
      const type = inner.type
      if (/^(AGY_ERROR|error|result|task_complete|turn\.failed|turn\.completed|response\.failed)$/.test(type)) {
        lastType = type
        agyError = type === 'AGY_ERROR' ? String(inner.message ?? inner.error?.message ?? inner.error ?? '') : null
      }
    } catch {
      // Plain output is considered only in the final five lines below.
    }
  }
  if (lastType === 'AGY_ERROR') return agyError && (failed || input.alive) ? [agyError] : []
  const terminal = terminalFailureMessage(input.tail, failed || input.alive === true)
  return terminal ? [terminal] : []
}

/**
 * What a harness's exit (or live output) says about quota and auth. One
 * parser per harness; anything it does not recognise is `none`, and the
 * generic patterns in `end-reason.ts` remain the last resort.
 */
export function parseHarnessEnd(input: QuotaParseInput): QuotaParse {
  const matcher = MATCHERS[input.launch.harness]
  if (!matcher) return NONE
  const lines = candidateLines(input)
  const authLine = lines.find((line) => matcher.auth.test(line))
  const quotaLine = lines.find((line) => matcher.quota.test(line))
  if (quotaLine) {
    const now = input.now ?? Math.floor(Date.now() / 1000)
    const buckets = input.buckets ?? createBucketMap()
    const bucket = buckets.bucketOf(input.launch.harness, input.launch.model)
    // The reset may sit on the quota line or on a line after it.
    const context = lines.slice(lines.indexOf(quotaLine)).join(' ')
    const resetsAt =
      parseQuotaReset(quotaLine, now, { timeZone: input.timeZone }) ??
      parseQuotaReset(context, now, { timeZone: input.timeZone })
    const named = matcher.window?.(quotaLine) ?? null
    const inferred =
      named === null && resetsAt !== null
        ? inferWindowKind(
            buckets.windowsOf(input.launch.harness, bucket),
            resetsAt - now
          )
        : null
    return {
      class: 'quota',
      bucket,
      ...(resetsAt !== null ? { resetsAt } : {}),
      ...(named
        ? { windowKind: named }
        : inferred
          ? { windowKind: inferred.kind, windowInferred: inferred.inferred }
          : {}),
      evidence: sanitizeActivityText(quotaLine, EVIDENCE_MAX) ?? '',
    }
  }
  if (authLine)
    return {
      class: 'auth',
      evidence: sanitizeActivityText(authLine, EVIDENCE_MAX) ?? '',
    }
  return NONE
}
