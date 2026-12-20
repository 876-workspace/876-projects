import { sanitizeActivityText, sanitizeHarnessRefusal } from '@876/projects/agent-activity'

import {
  cleanModelErrorMessage,
  extractTerminalFailure,
  findModelRejectionLine,
  isEight76RefusalLine,
  isQuotaOrAuthMessage,
  isStructuredModelError,
} from '../end-reason.js'
import { createBucketMap, inferWindowKind, type BucketMap } from './buckets.js'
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
  /** A JSON harness event was already seen in this run's log (the tail may have lost it). */
  sawEvent?: boolean
  /** Unix seconds; reset times are relative to it. */
  now?: number
  /** Zone for a time with none of its own; defaults to the machine's. */
  timeZone?: string
  buckets?: BucketMap
}

export type QuotaParse = {
  class: 'quota' | 'auth' | 'model' | 'none'
  bucket?: string
  resetsAt?: number
  windowKind?: string
  /** The window was chosen from the reset time, not named by the harness. */
  windowInferred?: boolean
  /** The line the verdict rests on, sanitized. */
  evidence: string
}

/**
 * AI Gateway answers 402 when the model is not one the Token Pass covers
 * ("Token Pass only covers requests served by the token-pass provider"). The
 * pass is not spent: this is a route error for that model, never quota. A 429
 * is the spent rolling window and a 403 the spent monthly allowance.
 */
const TOKEN_PASS_NOT_COVERED =
  /token pass only covers requests served by the token-pass provider/i

const NONE: QuotaParse = { class: 'none', evidence: '' }
const EVIDENCE_MAX = 200

type Matcher = {
  quota: RegExp
  auth: RegExp
  quotaFallback?: RegExp
  /** A window the harness names in its own words, when it does. */
  window?: (line: string) => string | null
}

const MATCHERS: Record<string, Matcher> = {
  // "You've hit your usage limit. … or try again at Nov 15th 2:08 AM."
  codex: {
    quota: /hit your usage limit|usage_limit_reached/i,
    auth: /not logged in|please (?:run )?(?:codex )?login|401\b.*unauthori[sz]ed|unauthori[sz]ed.*\b401\b|invalid api key|token (?:expired|invalid)|refresh token/i,
    quotaFallback: /(?:429\b.*(?:token pass|gateway|quota|rate limit)|403\b.*(?:token pass|gateway|quota|allowance)|(?:token pass|gateway|quota|allowance).*\b(?:429|403)\b)/i,
  },
  // `agy` exits 3 with an AGY_ERROR event: "RESOURCE_EXHAUSTED (code 429): Individual
  // quota reached … Resets in 20h48m".
  agy: {
    quota: /RESOURCE_EXHAUSTED|Individual quota reached|\bcode 429\b/i,
    auth: /UNAUTHENTICATED|authentication required|not logged in|please (?:run )?\/?login|sign in required|\b401\b.*(?:unauthori[sz]ed|unauthenticated)|invalid api key/i,
  },
  // "You've hit your session limit · resets 3am (America/New_York)".
  claude: {
    quota:
      /hit your (?:session|weekly|monthly|[\w'’ -]{1,40}?) limit|reached your [\w'’ -]{1,40}? limit|usage limit reached|session limit reached|weekly limit reached/i,
    auth: /not logged in|please run \/login|invalid api key|oauth token has expired|oauth session expired|authentication_error|\b401\b.*unauthori[sz]ed|unauthori[sz]ed.*\b401\b/i,
    window: (line) =>
      /session limit/i.test(line)
        ? 'five_hour'
        : /weekly limit|limit for this week|this week/i.test(line)
          ? 'weekly'
          : null,
  },
}

/**
 * What a harness's exit (or live output) says about quota, auth, and model
 * rejection. One parser per harness; anything it does not recognise is `none`,
 * and the generic patterns in `end-reason.ts` remain the last resort.
 */
export function parseHarnessEnd(input: QuotaParseInput): QuotaParse {
  const alive = input.alive === true
  const failed = !alive && (input.exitCode !== 0 || input.signal !== null)
  const failedExit =
    !alive &&
    ((input.exitCode !== null && input.exitCode !== 0) || input.signal !== null)
  const terminal = extractTerminalFailure(input.tail, failed, {
    alive,
    sawEvent: input.sawEvent,
  })
  if (!terminal) return NONE

  // Structured model error codes (e.g. model_not_found, Anthropic not_found_error)
  // win even if the text mentions a plan/limit, but only on a failed exit.
  if (failedExit && isStructuredModelError(terminal.raw, terminal)) {
    const clean = cleanModelErrorMessage(terminal.raw) || terminal.message
    return {
      class: 'model',
      evidence: sanitizeActivityText(clean, EVIDENCE_MAX) ?? '',
    }
  }

  const lines = terminal.lines.filter((line) => !isEight76RefusalLine(line))
  const notCovered = lines.find((line) => TOKEN_PASS_NOT_COVERED.test(line))
  if (notCovered)
    return {
      class: 'model',
      evidence: sanitizeActivityText(cleanModelErrorMessage(notCovered), EVIDENCE_MAX) ?? '',
    }
  const matcher = MATCHERS[input.launch.harness]
  if (matcher) {
    const authLine = lines.find((line) => matcher.auth.test(line))
    const quotaLine = lines.find((line) =>
      matcher.quota.test(line) ||
      matcher.quotaFallback?.test(line) === true ||
      /\b(?:HTTP(?: status)?\s+429|code\s+429|429\s+too many requests|RESOURCE_EXHAUSTED)\b/i.test(line))
    if (quotaLine) {
      const now = input.now ?? Math.floor(Date.now() / 1000)
      const buckets = input.buckets ?? createBucketMap()
      // A launch on one model can hit another bucket's limit (an agy session
      // on a Gemini model that calls a Claude model); when the error names the
      // model that ran out, that model's bucket is the one that is spent.
      const named = /quota reached for (?!this model|model\b)([^.…]+?)\s*\./i.exec(
        quotaLine
      )?.[1]
      const namedBucket = named
        ? buckets.bucketOf(
            input.launch.harness,
            named.trim().toLowerCase().replace(/\s+/g, '-')
          )
        : null
      const bucket =
        namedBucket && namedBucket !== input.launch.harness
          ? namedBucket
          : buckets.bucketOf(input.launch.harness, input.launch.model)
      // The reset may sit on the quota line or on a line after it.
      const context = lines.slice(lines.indexOf(quotaLine)).join(' ')
      const resetsAt =
        parseQuotaReset(quotaLine, now, { timeZone: input.timeZone }) ??
        parseQuotaReset(context, now, { timeZone: input.timeZone })
      const namedWindow = matcher.window?.(quotaLine) ?? null
      const inferred =
        namedWindow === null && resetsAt !== null
          ? inferWindowKind(
              buckets.windowsOf(input.launch.harness, bucket),
              resetsAt - now
            )
          : null
      return {
        class: 'quota',
        bucket,
        ...(resetsAt !== null ? { resetsAt } : {}),
        ...(namedWindow
          ? { windowKind: namedWindow }
          : inferred
            ? { windowKind: inferred.kind, windowInferred: inferred.inferred }
            : {}),
        evidence: sanitizeHarnessRefusal(quotaLine),
      }
    }
    if (authLine)
      return {
        class: 'auth',
        evidence: sanitizeHarnessRefusal(authLine),
      }
  }

  // Only classify a non-structured model rejection from the harness's own
  // terminal failure message on a failed exit, and never over a clear quota/auth stop.
  if (failedExit && !isQuotaOrAuthMessage(terminal.message)) {
    const modelLine = findModelRejectionLine(terminal)
    if (modelLine) {
      return {
        class: 'model',
        evidence:
          sanitizeActivityText(
            cleanModelErrorMessage(modelLine),
            EVIDENCE_MAX
          ) ?? '',
      }
    }
  }

  return NONE
}
