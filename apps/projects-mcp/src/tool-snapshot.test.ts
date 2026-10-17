import { describe, expect, it, vi } from 'vitest'

import { createClient, config } from './handlers.test-fixtures'
import { buildProjectsMcpServer } from './server'
import { collectMcpToolSnapshot } from './tool-snapshot'

describe('collectMcpToolSnapshot', () => {
  it('maps registered tools to the registry snapshot', async () => {
    vi.restoreAllMocks()
    const { client: operatorClient } = createClient()
    const server = buildProjectsMcpServer(config, operatorClient)
    const snapshot = await collectMcpToolSnapshot(server)
    expect(snapshot.tools.length).toBeGreaterThan(100)
    const names = snapshot.tools.map((tool) => tool.name)
    expect(names).toContain('docs_context')
    expect(names).toContain('docs_apply')
    expect(names).toContain('development_reconcile')
    expect(new Set(names).size).toBe(names.length)
    const docsContext = snapshot.tools.find(
      (tool) => tool.name === 'docs_context'
    )!
    expect(docsContext.description).toContain('bounded Docs read')
    expect(docsContext.inputSchema).toMatchObject({ type: 'object' })
  })
})
