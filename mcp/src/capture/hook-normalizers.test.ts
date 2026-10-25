import { describe, expect, it } from 'vitest'

import {
  normalizeClaudeCodeHook,
  normalizeCodexHook,
  normalizeCursorHook,
} from './hook-normalizers.js'

describe('harness hook normalization', () => {
  it('normalizes Claude sub-agent completion without retaining payload fields', () => {
    const event = normalizeClaudeCodeHook({
      hook_event_name: 'SubagentStop',
      session_id: 'native-session',
      agent_id: 'worker-2',
      agent_type: 'reviewer',
      agent_transcript_path: '/tmp/worker.jsonl',
      tool_output: 'sensitive transcript fragment',
      timestamp: 1_800_000_000,
    })
    expect(event).toMatchObject({
      harness: 'claude-code',
      event: 'subagent-stop',
      nativeSessionId: 'native-session',
      nativeAgentId: 'worker-2',
      agentTranscriptPath: '/tmp/worker.jsonl',
      metadata: { agentType: 'reviewer' },
    })
    expect(JSON.stringify(event)).not.toContain('sensitive transcript fragment')
  })

  it('normalizes Codex turns and Cursor sub-agent transcript paths', () => {
    expect(
      normalizeCodexHook({ event: 'turn_stop', session_id: 'codex-1' })?.event
    ).toBe('stop')
    expect(
      normalizeCursorHook({
        hook: 'subagentStop',
        conversation_id: 'cursor-1',
        subagent_id: 'cursor-child',
        agent_transcript_path: '/tmp/child.jsonl',
      })
    ).toMatchObject({
      harness: 'cursor',
      nativeSessionId: 'cursor-1',
      nativeAgentId: 'cursor-child',
      agentTranscriptPath: '/tmp/child.jsonl',
    })
  })

  it('bounds native identifiers while preserving a stable correlation suffix', () => {
    const nativeId = 'session-'.repeat(100)
    const normalized = normalizeClaudeCodeHook({
      event: 'SessionStart',
      session_id: nativeId,
    })
    const repeated = normalizeClaudeCodeHook({
      event: 'SessionStart',
      session_id: nativeId,
    })

    expect(normalized?.nativeSessionId).toHaveLength(111)
    expect(normalized?.nativeSessionId).toBe(repeated?.nativeSessionId)
  })
})
