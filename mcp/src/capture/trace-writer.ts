import type { AgentTraceEvent, CaptureHookEvent } from './types.js'

const EVENT_MAP: Record<CaptureHookEvent['event'], AgentTraceEvent['event']> = {
  'session-start': 'session.start',
  'session-end': 'session.end',
  stop: 'turn.stop',
  'pre-compact': 'compact.start',
  'post-compact': 'compact.finish',
  'tool-start': 'tool.start',
  'tool-finish': 'tool.finish',
  'tool-failure': 'tool.failure',
  'subagent-start': 'subagent.start',
  'subagent-stop': 'subagent.stop',
}

export type TraceProjectsLineage = {
  harnessSessionId?: string
  runId?: string
  executionId?: string
  stepId?: string
}

export function toTraceEvent(
  event: CaptureHookEvent,
  projects: TraceProjectsLineage = {}
): AgentTraceEvent {
  const metadata: AgentTraceEvent['metadata'] = {}
  for (const [key, value] of Object.entries(event.metadata)) {
    if (
      /payload|input|output|body|content|env|header|secret|token|password/i.test(
        key
      )
    )
      continue
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    )
      metadata[key] = typeof value === 'string' ? value.slice(0, 200) : value
  }

  const toolName = event.metadata.toolName
  const durationMs = event.metadata.durationMs
  const success = event.metadata.success

  return {
    version: 1,
    at: event.timestamp,
    harness: event.harness,
    nativeSessionId: event.nativeSessionId,
    ...(event.nativeAgentId ? { nativeAgentId: event.nativeAgentId } : {}),
    projects,
    event: EVENT_MAP[event.event],
    ...(event.event.startsWith('tool-') && typeof toolName === 'string'
      ? {
          tool: {
            name: toolName,
            ...(typeof durationMs === 'number' ? { durationMs } : {}),
            ...(typeof success === 'boolean' ? { success } : {}),
          },
        }
      : {}),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  }
}

export function serializeTraceEvent(event: AgentTraceEvent): string {
  return `${JSON.stringify(event)}\n`
}
