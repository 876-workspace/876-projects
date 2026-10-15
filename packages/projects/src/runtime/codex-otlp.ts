import {
  firstStringAttribute,
  type OtlpScopeRecords,
} from './otlp-records.js'
import {
  cappedString,
  classifySpanOutcome,
  emptyMapperResult,
  modelNameFrom,
  quotaExhaustedEvent,
  spanBoundaries,
  tokenCountsFrom,
  toolNameFrom,
  type OtlpMapperContext,
  type OtlpMapperResult,
} from './otlp-shared.js'

/**
 * Codex OTLP mapper. Vocabulary verified against codex-cli 0.162.1
 * static telemetry strings (codex.tool.call, codex.api_request,
 * codex.approval.requested, codex.exec, turn/thread/conversation
 * correlation ids). Only 0.162.x is mapped; anything else fails
 * closed. Headless/exec mode brackets the session through
 * codex.exec because interactive turn signals may be absent.
 */
export const CODEX_HARNESS_KEY = 'codex-cli'
export const CODEX_SERVICE_NAMES: Record<string, string> = {
  'codex-cli': CODEX_HARNESS_KEY,
  codex: CODEX_HARNESS_KEY,
}
export const CODEX_SUPPORTED_VERSION = '0.162'

export function isSupportedCodexVersion(version: string | null): boolean {
  if (version === null) return false
  return version.trim().startsWith(`${CODEX_SUPPORTED_VERSION}.`)
}

export function mapCodexScope(
  context: OtlpMapperContext,
  scope: OtlpScopeRecords
): OtlpMapperResult {
  const result = emptyMapperResult()
  if (!isSupportedCodexVersion(context.harnessVersion)) {
    result.warnings.push({
      code: 'unsupported-harness-version',
      detail: `codex-cli ${context.harnessVersion ?? 'unknown'} is not mapped`,
    })
    result.malformed += scope.spans.length + scope.logs.length
    return result
  }

  for (const span of scope.spans) {
    const turnId = firstStringAttribute(span.attributes, [
      'turn.id',
      'call_id',
    ])
    switch (span.name) {
      case 'codex.tool.call': {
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
                'tool.name',
                'codex.tool.name',
                'gen_ai.tool.name',
              ])
              if (toolName !== null) attributes.toolName = toolName
              return attributes
            },
            turnId
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      case 'codex.api_request': {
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
            const model = modelNameFrom(current.attributes)
            if (model !== null) attributes.model = model
            Object.assign(attributes, tokenCountsFrom(current.attributes))
            return attributes
          },
          turnId
        )
        const outcome = classifySpanOutcome(span)
        if (!outcome.ok && outcome.quota)
          events.push(quotaExhaustedEvent(context, span, span.traceId))
        result.events.push(...events)
        result.recognizedClasses.push(span.name)
        break
      }
      case 'codex.approval.requested': {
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
                  'approval.decision',
                  'decision',
                ])
              )
              if (decision !== null) attributes.decision = decision
              return attributes
            },
            turnId
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      case 'codex.exec': {
        result.events.push(
          ...spanBoundaries(
            context,
            span,
            {
              start: 'session.started',
              complete: 'session.ended',
              failed: 'session.ended',
            },
            () => ({}),
            turnId
          )
        )
        result.recognizedClasses.push(span.name)
        break
      }
      default: {
        if (span.name.startsWith('codex.')) {
          result.warnings.push({
            code: 'unmapped-codex-span',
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

  for (const log of scope.logs) {
    result.unrecognizedClasses.push(log.eventName ?? 'log-record')
  }
  if (scope.logs.length > 0)
    result.warnings.push({
      code: 'unmapped-codex-logs',
      detail: `${scope.logs.length} log record(s) counted, none mapped`,
    })

  return result
}
