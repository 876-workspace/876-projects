import { describe, expect, it } from 'vitest'
import { classifyTool } from './classify'

describe('classifyTool', () => {
  it('passes 876 control-plane tools on every harness', () => {
    for (const harness of [
      'claude-code',
      'codex',
      'muse-code',
      'gemini-cli',
      'cursor',
      'copilot-cli',
    ] as const) {
      expect(classifyTool(harness, '876_status')).toBe('control-plane')
      expect(classifyTool(harness, '876_repair')).toBe('control-plane')
      expect(
        classifyTool(harness, 'mcp__876_projects__execution_runtime_guidance')
      ).toBe('control-plane')
    }
  })

  it('allows only exact safe Projects operations across transport name variants', () => {
    const prefixes = [
      'mcp__876_projects__',
      'mcp__876-projects__',
      '876-mcp__876_projects__',
      '876-mcp__876-projects__',
      'mcp_876_projects_',
    ]
    for (const prefix of prefixes) {
      expect(
        classifyTool('codex', `${prefix}execution_runtime_state_get`)
      ).toBe('control-plane')
      for (const operation of [
        'execution_update',
        'run_tasks_sync',
        'development_session_start',
        'unknown_future_mutation',
        'execution_runtime_state_get_extra',
      ])
        expect(classifyTool('codex', `${prefix}${operation}`)).toBe('mutating')
    }
    expect(
      classifyTool('codex', 'mcp__876-other__execution_runtime_state_get')
    ).toBe('mutating')
    expect(classifyTool('codex', '876_status_extra')).toBe('mutating')
  })

  it('allows read-only and todo-plane tools', () => {
    expect(classifyTool('claude-code', 'Read')).toBe('read-only')
    expect(classifyTool('claude-code', 'Grep')).toBe('read-only')
    expect(classifyTool('claude-code', 'WebFetch')).toBe('read-only')
    expect(classifyTool('claude-code', 'LSP')).toBe('read-only')
    expect(classifyTool('claude-code', 'TodoWrite')).toBe('read-only')
    expect(classifyTool('claude-code', 'TaskCreate')).toBe('read-only')
    expect(classifyTool('claude-code', 'TaskGet')).toBe('read-only')
    expect(classifyTool('claude-code', 'TaskList')).toBe('read-only')
    expect(classifyTool('codex', 'update_plan')).toBe('read-only')
    expect(classifyTool('muse-code', 'write_todos')).toBe('read-only')
    expect(classifyTool('gemini-cli', 'write_todos')).toBe('read-only')
    expect(classifyTool('cursor', 'Read')).toBe('read-only')
    expect(classifyTool('cursor', 'Grep')).toBe('read-only')
    expect(classifyTool('copilot-cli', 'Read')).toBe('read-only')
    expect(classifyTool('copilot-cli', 'TodoWrite')).toBe('read-only')
  })

  it('flags subagent spawns', () => {
    expect(classifyTool('claude-code', 'Agent')).toBe('spawn')
    expect(classifyTool('claude-code', 'Workflow')).toBe('spawn')
    // No Task tool exists; unknown names stay mutating, never spawn.
    expect(classifyTool('claude-code', 'Task')).toBe('mutating')
    expect(classifyTool('cursor', 'Task')).toBe('spawn')
    expect(classifyTool('copilot-cli', 'Agent')).toBe('spawn')
  })

  it('treats edits, shell, notebooks, and MCP mutations as mutating', () => {
    expect(classifyTool('claude-code', 'Bash')).toBe('mutating')
    expect(classifyTool('claude-code', 'Edit')).toBe('mutating')
    expect(classifyTool('claude-code', 'Write')).toBe('mutating')
    expect(classifyTool('claude-code', 'NotebookEdit')).toBe('mutating')
    expect(classifyTool('claude-code', 'Skill')).toBe('mutating')
    expect(classifyTool('claude-code', 'Monitor')).toBe('mutating')
    expect(classifyTool('codex', 'Bash')).toBe('mutating')
    expect(classifyTool('codex', 'apply_patch')).toBe('mutating')
    expect(classifyTool('codex', 'mcp__fs__write')).toBe('mutating')
    expect(classifyTool('codex', 'mcp__fs__read')).toBe('mutating')
    expect(classifyTool('muse-code', 'edit_file')).toBe('mutating')
    expect(classifyTool('gemini-cli', 'edit')).toBe('mutating')
    expect(classifyTool('cursor', 'Shell')).toBe('mutating')
    expect(classifyTool('cursor', 'Write')).toBe('mutating')
    expect(classifyTool('cursor', 'Delete')).toBe('mutating')
    expect(classifyTool('cursor', 'MCP:fs_write')).toBe('mutating')
    expect(classifyTool('copilot-cli', 'Bash')).toBe('mutating')
    expect(classifyTool('copilot-cli', 'Edit')).toBe('mutating')
  })

  it('fails safe on unknown and missing tool names', () => {
    expect(classifyTool('claude-code', 'BrandNewTool')).toBe('mutating')
    expect(classifyTool('codex', 'WhateverNext')).toBe('mutating')
    expect(classifyTool('muse-code', 'whatever_next')).toBe('mutating')
    expect(classifyTool('claude-code', null)).toBe('mutating')
    expect(classifyTool('claude-code', '')).toBe('mutating')
  })
})
