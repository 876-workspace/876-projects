import { describe, expect, it } from 'vitest'
import { extractTodos, toSyncStatus } from './extract'

describe('extractTodos', () => {
  it('extracts a Muse write_todos list', () => {
    expect(
      extractTodos(
        'muse-code',
        'PostToolUse',
        'write_todos',
        {
          todos: [
            { text: 'Map tool events', status: 'in_progress' },
            { text: 'Write tests', status: 'pending' },
          ],
        },
        {}
      )
    ).toEqual({
      kind: 'full-list',
      items: [
        { text: 'Map tool events', status: 'in_progress' },
        { text: 'Write tests', status: 'pending' },
      ],
    })
  })

  it('accepts stringified Muse input (raw hook form)', () => {
    expect(
      extractTodos(
        'muse-code',
        'PostToolUse',
        'write_todos',
        JSON.stringify({ todos: [{ text: 'A', status: 'completed' }] }),
        {}
      )
    ).toEqual({
      kind: 'full-list',
      items: [{ text: 'A', status: 'completed' }],
    })
  })

  it('extracts a Codex update_plan with plan/step fields', () => {
    expect(
      extractTodos(
        'codex',
        'PostToolUse',
        'update_plan',
        {
          explanation: 'Working through it',
          plan: [
            { step: 'Reproduce failure', status: 'completed' },
            { step: 'Fix root cause', status: 'in_progress' },
          ],
        },
        {}
      )
    ).toEqual({
      kind: 'full-list',
      items: [
        { text: 'Reproduce failure', status: 'completed' },
        { text: 'Fix root cause', status: 'in_progress' },
      ],
    })
  })

  it('accepts the alternate Codex steps field', () => {
    expect(
      extractTodos(
        'codex',
        'PostToolUse',
        'update_plan',
        { steps: [{ step: 'A', status: 'pending' }] },
        {}
      )
    ).toEqual({
      kind: 'full-list',
      items: [{ text: 'A', status: 'pending' }],
    })
  })

  it('extracts a Claude TodoWrite list with active forms', () => {
    expect(
      extractTodos(
        'claude-code',
        'PostToolUse',
        'TodoWrite',
        {
          todos: [
            {
              content: 'Run tests',
              status: 'in_progress',
              activeForm: 'Running tests',
            },
          ],
        },
        {}
      )
    ).toEqual({
      kind: 'full-list',
      items: [
        {
          text: 'Run tests',
          status: 'in_progress',
          activeForm: 'Running tests',
        },
      ],
    })
  })

  it('extracts Gemini write_todos and Copilot TodoWrite lists', () => {
    const input = {
      todos: [
        { content: 'Write code', status: 'pending' },
        { content: 'Ship it', status: 'completed' },
      ],
    }
    for (const [harness, tool] of [
      ['gemini-cli', 'write_todos'],
      ['copilot-cli', 'TodoWrite'],
    ] as const) {
      expect(extractTodos(harness, 'PostToolUse', tool, input, {})).toEqual({
        kind: 'full-list',
        items: [
          { text: 'Write code', status: 'pending' },
          { text: 'Ship it', status: 'completed' },
        ],
      })
    }
    // Cursor has no native todo tool: the mirror stays quiet and the
    // Projects fallback owns task state.
    expect(extractTodos('cursor', 'PostToolUse', 'Task', input, {})).toBeNull()
  })

  it('extracts Claude TaskCreated and TaskCompleted deltas', () => {
    expect(
      extractTodos('claude-code', 'TaskCreated', null, null, {
        task_id: 'task-001',
        task_subject: 'Implement auth',
        task_description: 'Login endpoints',
      })
    ).toEqual({
      kind: 'task-created',
      taskId: 'task-001',
      subject: 'Implement auth',
      description: 'Login endpoints',
    })
    expect(
      extractTodos('claude-code', 'TaskCompleted', null, null, {
        task_id: 'task-001',
        task_subject: 'Implement auth',
      })
    ).toEqual({
      kind: 'task-completed',
      taskId: 'task-001',
      subject: 'Implement auth',
    })
  })

  it('extracts defensive Claude TaskUpdate deltas', () => {
    expect(
      extractTodos(
        'claude-code',
        'PostToolUse',
        'TaskUpdate',
        {
          taskId: 'task-001',
          status: 'in_progress',
        },
        {}
      )
    ).toEqual({
      kind: 'task-updated',
      taskId: 'task-001',
      status: 'in_progress',
    })
  })

  it('skips unrecognized shapes instead of syncing garbage', () => {
    // Wrong tool.
    expect(
      extractTodos('codex', 'PostToolUse', 'Bash', { command: 'ls' }, {})
    ).toBeNull()
    // Wrong event.
    expect(
      extractTodos('muse-code', 'PreToolUse', 'write_todos', { todos: [] }, {})
    ).toBeNull()
    // No list field.
    expect(
      extractTodos('codex', 'PostToolUse', 'update_plan', { foo: 1 }, {})
    ).toBeNull()
    // Unknown status.
    expect(
      extractTodos(
        'muse-code',
        'PostToolUse',
        'write_todos',
        {
          todos: [{ text: 'A', status: 'exploding' }],
        },
        {}
      )
    ).toBeNull()
    // Missing text.
    expect(
      extractTodos(
        'muse-code',
        'PostToolUse',
        'write_todos',
        {
          todos: [{ status: 'pending' }],
        },
        {}
      )
    ).toBeNull()
    // Oversized list.
    expect(
      extractTodos(
        'muse-code',
        'PostToolUse',
        'write_todos',
        {
          todos: Array.from({ length: 101 }, (_, i) => ({
            text: `t${i}`,
            status: 'pending',
          })),
        },
        {}
      )
    ).toBeNull()
    // Malformed JSON string.
    expect(
      extractTodos('muse-code', 'PostToolUse', 'write_todos', '{nope', {})
    ).toBeNull()
  })

  it('maps an empty recognized list to an empty snapshot (explicit clear)', () => {
    expect(
      extractTodos('muse-code', 'PostToolUse', 'write_todos', { todos: [] }, {})
    ).toEqual({ kind: 'full-list', items: [] })
  })
})

describe('toSyncStatus', () => {
  it('maps native statuses to sync statuses', () => {
    expect(toSyncStatus('pending')).toBe('pending')
    expect(toSyncStatus('in_progress')).toBe('in-progress')
    expect(toSyncStatus('completed')).toBe('completed')
    expect(toSyncStatus('cancelled')).toBe('canceled')
  })
})
