import { describe, expect, it } from 'vitest'

import { recordCheckAnswer } from './record-check-hook.js'

const good = { input: { title: 'T', summary: 's' } }
const bad = { input: { title: 'T' } }
const write = (items: unknown[], extra: object = {}) => ({
  resource: 'issue',
  action: 'create',
  items,
  ...extra,
})
const claude = (tool_input: unknown, tool_name = 'mcp__876-projects__projects_write') =>
  JSON.stringify({ tool_name, tool_input })
const problem = 'Issue needs a plain-language summary (summary).'

describe('recordCheckAnswer', () => {
  it('names every wrong item by its number in one refusal', () => {
    const items = Array.from({ length: 13 }, (_, index) =>
      index === 1 || index === 12 ? bad : good
    )
    expect(JSON.parse(recordCheckAnswer(claude(write(items)))!)).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `876 record standard not met.\nItem 2: ${problem}\nItem 13: ${problem}`,
      },
    })
  })

  // Regression: a call in camel case passed unchecked.
  it('reads a call in camel case', () => {
    const payload = {
      toolName: 'mcp__876-projects__projects_write',
      toolInput: write([bad]),
    }
    expect(JSON.parse(recordCheckAnswer(JSON.stringify(payload))!)).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `876 record standard not met.\n${problem}`,
      },
    })
  })

  it.each([
    ['Gemini CLI', { tool_name: 'mcp_876-projects_projects_write', tool_input: write([bad]) }],
    [
      'agy',
      {
        toolCall: {
          name: 'call_mcp_tool',
          args: { ServerName: '876-projects', ToolName: 'projects_write', Arguments: write([bad]) },
        },
      },
    ],
    ['agy with an eager server', { toolCall: { name: 'mcp_876-projects_projects_write', args: write([bad]) } }],
  ])('refuses in the form of %s', (_name, payload) => {
    expect(JSON.parse(recordCheckAnswer(JSON.stringify(payload))!)).toEqual({
      decision: 'deny',
      reason: `876 record standard not met.\n${problem}`,
    })
  })

  it.each([
    ['a valid write', claude(write([good]))],
    ['broken JSON', '{"tool_name": "mcp__876'],
    ['no input', ''],
    ['another tool', claude(write([bad]), 'mcp__876-projects__projects_read')],
    ['another server', claude(write([bad]), 'mcp__other__projects_write')],
    ['items that are not a list', claude(write('x' as never))],
    ['an update of another field', claude(write([{ ref: 'A-1', input: { priority: 'high' } }], { action: 'update' }))],
  ])('lets %s through', (_name, stdin) => {
    expect(recordCheckAnswer(stdin)).toBeNull()
  })
})
