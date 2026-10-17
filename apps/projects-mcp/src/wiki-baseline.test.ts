import type { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'

import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config'
import { registerProjectTools } from './tool-definitions'

function testConfig(): Config {
  return {
    apiUrl: 'https://projects.example',
    secretKey: 'test-secret',
    organizationId: 'org_test',
  }
}

function captureRegistrations(): Map<string, unknown> {
  const recorded = new Map<string, unknown>()
  const stub = {
    registerTool: (
      name: string,
      definition: { annotations?: { readOnlyHint?: boolean } }
    ) => {
      recorded.set(name, definition.annotations?.readOnlyHint)
    },
  }
  registerProjectTools(
    stub as unknown as McpServer,
    {} as ProjectsOperatorClient,
    testConfig()
  )
  return recorded
}

// M0 baseline: the Wiki MCP surface is frozen. Removal happens in M5;
// no new Wiki tool may be added after M0.
describe('wiki M0 baseline MCP surface', () => {
  it('exposes exactly the four frozen wiki tools', () => {
    const tools = captureRegistrations()
    const wikiTools = [...tools.keys()].filter((name) =>
      name.startsWith('wiki_')
    )
    expect(wikiTools.sort()).toEqual([
      'wiki_page_create',
      'wiki_page_get',
      'wiki_page_update',
      'wiki_pages_list',
    ])
  })

  it('keeps read-only hints on wiki reads only', () => {
    const tools = captureRegistrations()
    expect(tools.get('wiki_pages_list')).toBe(true)
    expect(tools.get('wiki_page_get')).toBe(true)
    expect(tools.get('wiki_page_create')).not.toBe(true)
    expect(tools.get('wiki_page_update')).not.toBe(true)
  })
})
