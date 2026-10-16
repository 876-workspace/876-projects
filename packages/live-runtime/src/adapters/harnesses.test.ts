import { describe, expect, it } from 'vitest'
import {
  adapterFor,
  claudeCodeAdapter,
  codexAdapter,
  museCodeAdapter,
} from './harnesses'

describe('claude-code adapter', () => {
  // Shape per the first-party hooks reference PreToolUse example.
  const payload = {
    session_id: 'abc123',
    prompt_id: '550e8400-e29b-41d4-a716-446655440000',
    transcript_path: '/home/user/.claude/projects/x/transcript.jsonl',
    cwd: '/home/user/my-project',
    permission_mode: 'default',
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: { command: 'npm test', description: 'Run test suite' },
    tool_use_id: 'toolu_01ABC123',
  }

  it('parses a PreToolUse payload exactly', () => {
    expect(claudeCodeAdapter.parse(payload)).toEqual({
      harness: 'claude-code',
      event: 'PreToolUse',
      sessionId: 'abc123',
      agentId: null,
      toolName: 'Bash',
      toolInput: { command: 'npm test', description: 'Run test suite' },
      toolUseId: 'toolu_01ABC123',
      cwd: '/home/user/my-project',
      transcriptPath: '/home/user/.claude/projects/x/transcript.jsonl',
    })
  })

  it('keeps the subagent identity separate from the session', () => {
    const parsed = claudeCodeAdapter.parse({
      ...payload,
      agent_id: 'agent_9',
      agent_type: 'Explore',
    })
    expect(parsed?.sessionId).toBe('abc123')
    expect(parsed?.agentId).toBe('agent_9')
  })

  it('rejects payloads without session or tool identity', () => {
    expect(claudeCodeAdapter.parse({ ...payload, session_id: '' })).toBeNull()
    expect(
      claudeCodeAdapter.parse({ ...payload, tool_name: undefined })
    ).toBeNull()
    expect(claudeCodeAdapter.parse(null)).toBeNull()
    expect(claudeCodeAdapter.parse('not-json')).toBeNull()
  })
})

describe('codex adapter', () => {
  // Shape per the first-party hooks reference (common + PreToolUse fields).
  const payload = {
    session_id: 'thr_123',
    turn_id: 'turn_1',
    transcript_path: '/home/user/.codex/rollout.jsonl',
    cwd: '/home/user/my-project',
    hook_event_name: 'PreToolUse',
    permission_mode: 'default',
    model: 'gpt-6-sol',
    tool_name: 'apply_patch',
    tool_input: { command: '*** Begin Patch\n*** End Patch' },
    tool_use_id: 'call_456',
  }

  it('parses a PreToolUse payload exactly', () => {
    expect(codexAdapter.parse(payload)).toEqual({
      harness: 'codex',
      event: 'PreToolUse',
      sessionId: 'thr_123',
      agentId: null,
      toolName: 'apply_patch',
      toolInput: { command: '*** Begin Patch\n*** End Patch' },
      toolUseId: 'call_456',
      cwd: '/home/user/my-project',
      transcriptPath: '/home/user/.codex/rollout.jsonl',
    })
  })

  it('tolerates a null transcript path', () => {
    const parsed = codexAdapter.parse({ ...payload, transcript_path: null })
    expect(parsed?.transcriptPath).toBeNull()
  })

  it('rejects payloads without session or tool identity', () => {
    expect(codexAdapter.parse({ ...payload, session_id: null })).toBeNull()
    expect(codexAdapter.parse({ ...payload, tool_name: '' })).toBeNull()
    expect(codexAdapter.parse([])).toBeNull()
  })
})

describe('muse-code adapter', () => {
  // Shape per the first-party hook-events reference.
  const payload = {
    session_id: 'test-session',
    hook_event_name: 'PreToolUse',
    tool_name: 'read_file',
    tool_input: { path: '/tmp/notes.txt' },
    tool_use_id: 'muse_call_1',
  }

  it('parses a PreToolUse payload exactly', () => {
    expect(museCodeAdapter.parse(payload)).toEqual({
      harness: 'muse-code',
      event: 'PreToolUse',
      sessionId: 'test-session',
      agentId: null,
      toolName: 'read_file',
      toolInput: { path: '/tmp/notes.txt' },
      toolUseId: 'muse_call_1',
      cwd: null,
      transcriptPath: null,
    })
  })

  it('reads subagent identity from subagent events', () => {
    const parsed = museCodeAdapter.parse({
      session_id: 'test-session',
      hook_event_name: 'SubagentStart',
      subagent_id: 'sub_1',
      child_session_id: 'child_1',
    })
    expect(parsed?.event).toBe('SubagentStart')
    expect(parsed?.agentId).toBe('sub_1')
  })

  it('rejects payloads without session or tool identity', () => {
    expect(museCodeAdapter.parse({ ...payload, session_id: '  ' })).toBeNull()
    expect(museCodeAdapter.parse(42)).toBeNull()
  })
})

describe('adapterFor', () => {
  it('resolves the three Phase 1 harnesses and nothing else', () => {
    expect(adapterFor('claude-code')).toBe(claudeCodeAdapter)
    expect(adapterFor('codex')).toBe(codexAdapter)
    expect(adapterFor('muse-code')).toBe(museCodeAdapter)
    expect(adapterFor('cursor')).toBeNull()
    expect(adapterFor('')).toBeNull()
  })
})
