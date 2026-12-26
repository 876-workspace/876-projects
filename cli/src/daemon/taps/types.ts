import type { HarnessKey } from '@876/projects/agent-lineage'
import type { TapEvent } from '@876/projects/runtime/tap'
import type { HookEvent } from '../../integration/hook-normalize.js'
import type { UsageRecord } from '../usage-session.js'

export type ParsedTapEvent = Omit<TapEvent, 'sourceKey' | 'provenance'>

/** Usage that a tool printed for one turn, or for the whole run. */
export type OutputUsage = Pick<
  UsageRecord,
  | 'grain'
  | 'rawModel'
  | 'inputTokens'
  | 'cachedInputTokens'
  | 'outputTokens'
  | 'reasoningTokens'
  | 'observedAt'
> & {
  harness: HarnessKey
  /** Stable in the run; a later line with the same id replaces the earlier one. */
  id: string
}

export interface ParsedLine {
  taps: ParsedTapEvent[]
  /** Fed to the existing hook handler (session, sub-agent, activity, plan bookkeeping). */
  hooks: HookEvent[]
  /** Set once the parser learns the native session id. */
  nativeSessionId?: string
  /** The raw line when it is the harness's terminal event for end classification. */
  terminal?: string
  /** The tool's own token total of the run so far; a later line replaces it. */
  harnessTotalTokens?: number
  /** Usage of a tool that keeps no readable file of it. */
  usage?: OutputUsage
  /** True when the line was valid JSON with a type this parser does not know. */
  unknown?: boolean
}

export interface StreamParser {
  push(line: string): ParsedLine
}

export interface StreamParserOptions {
  /** Absolute working directory; paths under it become relative, others become basenames. */
  cwd: string
  /** Known before launch for Claude (`--session-id`). */
  nativeSessionId?: string
  now?: () => number
}
