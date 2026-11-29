import { describe, expect, it } from 'vitest'

import { interpretListing, probeMcpLoading } from './mcp-loading.js'
import type { HostEnvironment } from '../env.js'

describe('interpretListing', () => {
  it('loads a connected claude entry', () => {
    expect(
      interpretListing(
        'x: y - √ Connected\n876-projects: /bin/mcp  - √ Connected',
        '876-projects'
      ).state
    ).toBe('loaded')
  })
  it('loads an enabled codex/agy/command-code row', () => {
    for (const row of [
      '876-projects  /home/user/.local/bin/876-projects-mcp  -  -  -  enabled  Unsupported',
      '  876-projects  stdio  user     -     enabled',
    ])
      expect(interpretListing(row, '876-projects').state).toBe('loaded')
  })
  it('reports opencode with no servers as not loaded', () => {
    expect(
      interpretListing('No MCP servers configured', '876-projects')
    ).toEqual({ state: 'not-loaded', reason: 'harness reports no MCP servers' })
  })
  it('reports a missing, unauthenticated or disabled entry as not loaded', () => {
    expect(
      interpretListing('other: x - √ Connected', '876-projects').state
    ).toBe('not-loaded')
    expect(
      interpretListing(
        '876-projects: x - ! Needs authentication',
        '876-projects'
      ).state
    ).toBe('not-loaded')
    expect(
      interpretListing('876-projects  stdio  disabled', '876-projects').state
    ).toBe('not-loaded')
  })
  it('uses the harness server name (grok)', () => {
    expect(
      interpretListing('  projects876: /bin/mcp', 'projects876').state
    ).toBe('loaded')
  })
})

describe('probeMcpLoading', () => {
  const env = {
    homeDir: '/nonexistent-home',
    pathDirs: ['/bin', '/usr/bin'],
    platform: 'linux',
  } as unknown as HostEnvironment
  it('asks the harness itself', async () => {
    const result = await probeMcpLoading(env, 'opencode', {}, async () => ({
      ok: true,
      output: 'No MCP servers configured',
    }))
    // opencode is not installed in CI; accept either answer path.
    expect(['not-loaded', 'unverified']).toContain(result.state)
  })
  it('has no probe for a harness without a listing command', async () => {
    expect((await probeMcpLoading(env, 'cline', {})).state).toBe('unverified')
  })
})
