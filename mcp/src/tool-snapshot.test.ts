import { describe, expect, it, vi } from 'vitest'

import { createClient, config } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'
import { collectMcpToolSnapshot } from './tool-snapshot.js'

describe('collectMcpToolSnapshot', () => {
  it('maps registered tools to the registry snapshot', async () => {
    vi.restoreAllMocks()
    const { client: operatorClient } = createClient()
    const server = buildProjectsMcpServer(config, operatorClient)
    const snapshot = await collectMcpToolSnapshot(server)
    expect(snapshot.tools.length).toBeGreaterThan(100)
    const names = snapshot.tools.map((tool) => tool.name)
    expect(names).toContain('docs_check')
    expect(names).toContain('docs_write')
    expect(new Set(names).size).toBe(names.length)
    const docsContext = snapshot.tools.find(
      (tool) => tool.name === 'docs_check'
    )!
    expect(docsContext.inputSchema).toMatchObject({ type: 'object' })
  })
})
