import { afterEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { buildProjectsMcpServer } from './server.js'
import { createClient, config } from './handlers.test-fixtures.js'

afterEach(() => vi.restoreAllMocks())

async function connect(profile: 'full' | 'worker' = 'full') {
  const { client: operator } = createClient()
  const server = buildProjectsMcpServer({ ...config, profile }, operator)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'workflow-test', version: '1' })
  await client.connect(clientTransport)
  return { operator, server, client }
}

describe('research workflow MCP adapters', () => {
  it('forwards template application to the owning Run service', async () => {
    const { operator, server, client } = await connect()
    const apply = vi.spyOn(operator.delivery.runs, 'applyWorkflow').mockResolvedValue({ data: [], error: null })
    const result = await client.callTool({ name: 'run_workflow_apply', arguments: { run: 'run', template: 'research-only' } })
    expect(apply).toHaveBeenCalledWith(config.organizationId, 'run', 'research-only')
    expect(result.structuredContent).toEqual({ briefs: [] })
    await client.close()
    await server.close()
  })
  it('forwards promotion errors without inventing a draft', async () => {
    const { operator, server, client } = await connect()
    const promote = vi.spyOn(operator.delivery.reports, 'promote').mockResolvedValue({ data: null, error: { code: 'projects/invalid-request', message: 'Only final research or design reports can be promoted.' } })
    const result = await client.callTool({ name: 'execution_report_promote', arguments: { report: 'report' } })
    expect(promote).toHaveBeenCalledWith(config.organizationId, 'report')
    expect(result.isError).toBe(true)
    expect(result.structuredContent).not.toHaveProperty('draft')
    await client.close()
    await server.close()
  })
  it('keeps workflow and promotion tools off the worker surface', async () => {
    const { server, client } = await connect('worker')
    const tools = await client.listTools()
    const names = tools.tools.map((tool) => tool.name)
    expect(names).not.toContain('run_workflow_apply')
    expect(names).not.toContain('execution_report_promote')
    await client.close()
    await server.close()
  })
})
