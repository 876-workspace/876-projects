import { expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { DocsEffectivePolicy } from '@876/projects/contracts'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { registerDocsPolicyTool } from './docs-policy-tool.js'
import { config, createClient } from './handlers.test-fixtures.js'

type Handler = (args: Record<string, unknown>) => Promise<{
  isError?: boolean
  content: { text: string }[]
}>

const policy: DocsEffectivePolicy = {
  object: 'projects.docs-effective-policy',
  projectId: 'prj_1',
  enforcement: 'required',
  scope: 'contracts',
  profile: 'stripe',
  depth: 'standard',
  discovery: {
    adapters: {},
    sourceRoots: [],
    excludedPaths: [],
    openapiFiles: [],
    errorPrefixes: [],
    sdkOverrides: {},
  },
  agentRights: { draft: true, publish: false },
  publishing: { requireReview: false },
  defaultVisibility: 'internal',
  floor: { enforcement: 'advisory', scope: 'contracts', allowDisabled: false },
  gate: 'contracts',
  sources: {
    enforcement: 'built-in',
    scope: 'project',
    profile: 'built-in',
    depth: 'organization',
    discovery: 'built-in',
    agentRights: 'built-in',
    publishing: 'built-in',
    defaultVisibility: 'built-in',
  },
}

it('reads the effective documentation policy behind documentation.read', async () => {
  const { client } = createClient()
  const effective = vi
    .spyOn(client.docs.policy, 'effective')
    .mockResolvedValue({ data: policy, error: null })
  const tools = new Map<string, Handler>()
  const server = {
    registerTool: (name: string, _definition: unknown, handler: Handler) =>
      tools.set(name, handler),
  } as unknown as McpServer
  registerDocsPolicyTool(server, client, config)
  expect(MCP_TOOL_POLICY['docs_policy.get']).toEqual({
    access: 'read',
    capability: 'documentation.read',
  })
  const response = await tools.get('docs_policy.get')!({ project: 'PROJ' })
  expect(effective).toHaveBeenCalledWith(config.organizationId, 'PROJ')
  expect(response.content[0]!.text).toBe(
    [
      'Enforcement: required (built-in). Scope: contracts (project). Run gate: contracts.',
      'Profile: stripe. Depth: standard. Review before publishing: off.',
      'Agents may draft: yes; publish: no.',
      'Organization floor: advisory, contracts.',
    ].join('\n')
  )
})
