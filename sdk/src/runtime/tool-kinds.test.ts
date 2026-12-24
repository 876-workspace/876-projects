import { describe, expect, it } from 'vitest'
import { refineToolKind } from './tool-kinds.js'

describe('refineToolKind', () => {

  it('treats MCP namespaced tools as MCP calls on any harness', () => {
    expect(refineToolKind('muse-code', 'mcp__876_projects__issue_get')).toBe(
      'mcp_call'
    )
    expect(refineToolKind('claude-code', 'mcp__x__y')).toBe('mcp_call')
  })

  it('leaves everything else a plain tool call', () => {
    expect(refineToolKind('muse-code', 'read_file')).toBe('tool_call')
    expect(refineToolKind('opencode', 'read')).toBe('tool_call')
    expect(refineToolKind('cline', 'read_files')).toBe('tool_call')
    expect(refineToolKind('claude-code', 'Bash')).toBe('tool_call')
    expect(refineToolKind('codex-cli', 'exec')).toBe('tool_call')
    expect(refineToolKind('muse-code', null)).toBe('tool_call')
    expect(refineToolKind('muse-code', '')).toBe('tool_call')
  })
})
