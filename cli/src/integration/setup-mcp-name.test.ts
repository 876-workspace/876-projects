import { describe, expect, it } from 'vitest'
import { applyMcpEntry, hasMcpEntry } from './setup.js'

const launch = { command: '/home/dev/.local/bin/876-projects-mcp', args: [] }

describe('MCP server name per harness', () => {
  it('writes projects876 for Grok, which rejects names that start with a digit', () => {
    const text = applyMcpEntry('grok', '', launch)
    expect(text).toContain('[mcp_servers."projects876"]')
    expect(text).not.toContain('876-projects"]')
  })

  it('finds a hand-written Grok entry and does not add a second one', () => {
    const existing = '[mcp_servers.projects876]\ncommand = "x"\nargs = []\n'
    expect(hasMcpEntry('grok', existing)).toBe(true)
    expect(applyMcpEntry('grok', existing, launch)).toBe(existing)
  })

  it('keeps 876-projects for Codex', () => {
    expect(applyMcpEntry('codex', '', launch)).toContain(
      '[mcp_servers."876-projects"]'
    )
  })
})
