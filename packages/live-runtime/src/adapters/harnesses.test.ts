import { describe, expect, it } from 'vitest'
import {
  adapterFor,
  claudeCodeAdapter,
  codexAdapter,
  copilotCliAdapter,
  cursorAdapter,
  geminiCliAdapter,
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

describe('gemini-cli adapter', () => {
  // Shape per the first-party hooks reference (BeforeTool).
  const payload = {
    session_id: 'gem_1',
    transcript_path: '/home/user/.muse/tmp/turn.json',
    cwd: '/home/user/proj',
    hook_event_name: 'BeforeTool',
    tool_name: 'edit',
    tool_input: { file: 'a.ts' },
    timestamp: '2026-10-16T00:00:00Z',
  }

  it('parses a BeforeTool payload and normalizes the event', () => {
    expect(geminiCliAdapter.parse(payload)).toEqual({
      harness: 'gemini-cli',
      event: 'PreToolUse',
      sessionId: 'gem_1',
      agentId: null,
      toolName: 'edit',
      toolInput: { file: 'a.ts' },
      toolUseId: null,
      cwd: '/home/user/proj',
      transcriptPath: '/home/user/.muse/tmp/turn.json',
    })
    expect(
      geminiCliAdapter.parse({
        ...payload,
        hook_event_name: 'AfterTool',
        tool_name: 'write_todos',
      })?.event
    ).toBe('PostToolUse')
  })

  it('rejects payloads without session or tool identity', () => {
    expect(geminiCliAdapter.parse({ ...payload, session_id: '' })).toBeNull()
    expect(
      geminiCliAdapter.parse({ ...payload, tool_name: undefined })
    ).toBeNull()
  })
})

describe('cursor adapter', () => {
  // Shape per the first-party native hooks reference (preToolUse).
  const payload = {
    conversation_id: 'conv_1',
    generation_id: 'gen_1',
    hook_event_name: 'preToolUse',
    cursor_version: '2.0.0',
    workspace_roots: ['/home/user/proj'],
    transcript_path: '/tmp/transcript',
    tool_name: 'Shell',
    tool_input: { command: 'ls' },
    tool_use_id: 'call_cur_1',
  }

  it('binds the stable conversation id and normalizes the event', () => {
    expect(cursorAdapter.parse(payload)).toEqual({
      harness: 'cursor',
      event: 'PreToolUse',
      sessionId: 'conv_1',
      agentId: null,
      toolName: 'Shell',
      toolInput: { command: 'ls' },
      toolUseId: 'call_cur_1',
      cwd: '/home/user/proj',
      transcriptPath: '/tmp/transcript',
    })
    expect(
      cursorAdapter.parse({
        ...payload,
        hook_event_name: 'sessionStart',
        tool_name: undefined,
        tool_input: undefined,
        tool_use_id: undefined,
      })?.event
    ).toBe('SessionStart')
  })

  it('rejects payloads without conversation or tool identity', () => {
    expect(
      cursorAdapter.parse({ ...payload, conversation_id: '  ' })
    ).toBeNull()
    expect(cursorAdapter.parse({ ...payload, tool_name: '' })).toBeNull()
  })
})

describe('copilot-cli adapter', () => {
  // PascalCase surface reuses the Claude field shape (first-party docs).
  const payload = {
    session_id: 'cop_1',
    hook_event_name: 'PreToolUse',
    cwd: '/home/user/proj',
    tool_name: 'Edit',
    tool_input: { file: 'a.ts' },
  }

  it('parses a PascalCase PreToolUse payload exactly', () => {
    expect(copilotCliAdapter.parse(payload)).toEqual({
      harness: 'copilot-cli',
      event: 'PreToolUse',
      sessionId: 'cop_1',
      agentId: null,
      toolName: 'Edit',
      toolInput: { file: 'a.ts' },
      toolUseId: null,
      cwd: '/home/user/proj',
      transcriptPath: null,
    })
  })

  it('rejects payloads without session or tool identity', () => {
    expect(copilotCliAdapter.parse({ ...payload, session_id: '' })).toBeNull()
    expect(copilotCliAdapter.parse({ ...payload, tool_name: '' })).toBeNull()
  })
})

describe('adapterFor', () => {
  it('resolves the six guarded harnesses and nothing else', () => {
    expect(adapterFor('claude-code')).toBe(claudeCodeAdapter)
    expect(adapterFor('codex')).toBe(codexAdapter)
    expect(adapterFor('muse-code')).toBe(museCodeAdapter)
    expect(adapterFor('gemini-cli')).toBe(geminiCliAdapter)
    expect(adapterFor('cursor')).toBe(cursorAdapter)
    expect(adapterFor('copilot-cli')).toBe(copilotCliAdapter)
    expect(adapterFor('opencode')).toBeNull()
    expect(adapterFor('cline')).toBeNull()
    expect(adapterFor('')).toBeNull()
  })
})
