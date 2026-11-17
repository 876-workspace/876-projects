import { describe, expect, it, vi } from 'vitest'

import { createClient, config } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'
import { collectMcpToolSnapshot } from './tool-snapshot.js'

describe('collectMcpToolSnapshot', () => {
  it('maps the six gateway tools to the registry snapshot', async () => {
    vi.restoreAllMocks()
    const { client: operatorClient } = createClient()
    const server = buildProjectsMcpServer(config, operatorClient)
    const snapshot = await collectMcpToolSnapshot(server)
    const names = snapshot.tools.map((tool) => tool.name)
    expect(names.sort()).toEqual([
      'projects_context',
      'projects_describe',
      'projects_read',
      'projects_session',
      'projects_workflow',
      'projects_write',
    ])
    const workflow = snapshot.tools.find(
      (tool) => tool.name === 'projects_workflow'
    )!
    expect(workflow.inputSchema).toMatchObject({ type: 'object' })
    expect(workflow.outputSchema).toBeNull()
  })
})
