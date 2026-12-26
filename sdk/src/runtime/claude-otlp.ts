import { claudeEventName, claudeUsageEvent } from './claude-usage-event.js'
import { firstStringAttribute, type OtlpScopeRecords } from './otlp-records.js'
import {
  cappedString,
  classifySpanOutcome,
  emptyMapperResult,
  modelIdentityFrom,
  quotaExhaustedEvent,
  spanBoundaries,
  tokenCountsFrom,
  toolNameFrom,
  type OtlpMapperContext,
  type OtlpMapperResult,
} from './otlp-shared.js'

/**
 * Claude Code OTLP mapper. Span inventory verified against the
 * claude-code 2.1.296 binary (startSpan call sites); attribute keys
 * from adjacent string evidence. Only 2.1.x is mapped — anything
 * else fails closed so silent drift can never fabricate telemetry.
 *
 * Verified spans: claude_code.interaction, claude_code.llm_request,
 * claude_code.tool, claude_code.tool.execution,
 * claude_code.tool.blocked_on_user, claude_code.hook,
 * claude_code.subagent.spawn.
 */
export const CLAUDE_HARNESS_KEY = 'claude-code'
export const CLAUDE_SERVICE_NAMES: Record<string, string> = {
  'claude-code': CLAUDE_HARNESS_KEY,
}
export const CLAUDE_SUPPORTED_MAJOR = 2
export const CLAUDE_SUPPORTED_MINOR = 1

export function isSupportedClaudeVersion(version: string | null): boolean {
  if (version === null) return false
  const match = /^(\d+)\.(\d+)/.exec(version.trim())
  if (!match) return false
  return (
    Number(match[1]) === CLAUDE_SUPPORTED_MAJOR &&
    Number(match[2]) === CLAUDE_SUPPORTED_MINOR
  )
}

const COUNTED_WITHOUT_EVENTS = new Set([
  'claude_code.tool.execution',
  'claude_code.hook',
])

export function mapClaudeScope(
  context: OtlpMapperContext,
  scope: OtlpScopeRecords
): OtlpMapperResult {
  const result = emptyMapperResult()
  if (!isSupportedClaudeVersion(context.harnessVersion)) {
    result.warnings.push({
      code: 'unsupported-harness-version',
      detail: `claude-code ${context.harnessVersion ?? 'unknown'} is not mapped`,
    })
    result.malformed += scope.spans.length + scope.logs.length
    return result
  }

  for (const span of scope.spans) {
    switch (span.name) {
      case 'claude_code.interaction': {
        // The turn bracket: an open interaction keeps the execution
        // working through long generations with no inner events.
        const events = spanBoundaries(
          context,
          span,
          {
            start: 'turn.started',
            complete: 'turn.completed',
            failed: 'turn.failed',
          },
          () => ({}),
          span.spanId
        )
        result.events.push(...events)
        result.recognizedClasses.push(span.name)
        break
      }
      case 'claude_code.llm_request': {
        const events = spanBoundaries(
          context,
          span,
          {
            start: 'model.started',
            complete: 'model.completed',
            failed: 'model.failed',
          },
          (current) => {
            const attributes: Record<string, unknown> = {}
            Object.assign(attributes, modelIdentityFrom(current.attributes))
            Object.assign(attributes, tokenCountsFrom(current.attributes))
            return attributes
          }
        )
        const outcome = classifySpanOutcome(span)
        if (!outcome.ok && outcome.quota)
          events.push(quotaExhaustedEvent(context, span, span.traceId))
        result.events.push(...events)
        result.recognizedClasses.push(span.name)
        break
      }
      case 'claude_code.tool': {
        result.events.push(
          ...spanBoundaries(
            context,
            span,
            {
              start: 'tool.started',
              complete: 'tool.completed',
              failed: 'tool.failed',
            },
            (current) => {
              const attributes: Record<string, unknown> = {}
              const toolName = toolNameFrom(current.attributes, [
                'tool_name_safe',
                'tool_name',
              ])
              if (toolName !== null) attributes.toolName = toolName
              return attributes
            }
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      case 'claude_code.tool.blocked_on_user': {
        result.events.push(
          ...spanBoundaries(
            context,
            span,
            {
              start: 'approval.requested',
              complete: 'approval.decided',
              failed: 'approval.decided',
            },
            (current) => {
              const attributes: Record<string, unknown> = {}
              const decision = cappedString(
                firstStringAttribute(current.attributes, [
                  'decision',
                  'tool.decision',
                ])
              )
              if (decision !== null) attributes.decision = decision
              return attributes
            }
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      case 'claude_code.subagent.spawn': {
        result.events.push(
          ...spanBoundaries(
            context,
            span,
            {
              start: 'subagent.started',
              complete: 'subagent.completed',
              failed: 'subagent.completed',
            },
            () => ({})
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      default: {
        if (COUNTED_WITHOUT_EVENTS.has(span.name)) {
          result.recognizedClasses.push(span.name)
        } else if (span.name.startsWith('claude_code.')) {
          result.warnings.push({
            code: 'unmapped-claude-span',
            detail: span.name,
          })
          result.unrecognizedClasses.push(span.name)
        } else {
          result.unrecognizedClasses.push(span.name)
        }
        break
      }
    }
  }

  // Every other log record is counted and not mapped.
  let unmapped = 0
  for (const log of scope.logs) {
    const name = claudeEventName(log)
    if (name !== 'api_request') {
      unmapped += 1
      result.unrecognizedClasses.push(name ?? 'log-record')
      continue
    }
    result.recognizedClasses.push('claude_code.api_request')
    const event = claudeUsageEvent(log)
    if ('usage' in event) {
      result.usage.push(event.usage)
      continue
    }
    result.malformed += 1
    result.warnings.push({
      code: 'skipped-claude-request',
      detail: event.skipped,
    })
  }
  if (unmapped > 0)
    result.warnings.push({
      code: 'unmapped-claude-logs',
      detail: `${unmapped} log record(s) counted, none mapped`,
    })

  return result
}
