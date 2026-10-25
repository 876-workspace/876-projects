import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, type McpServer } from '@modelcontextprotocol/server'
import type { McpRegistrySnapshot } from '@876/projects/contracts'

/**
 * M17 MCP snapshot collector. Lists the server's own registered tools over
 * an in-memory transport and maps them to the tool-registry snapshot the
 * reference generator consumes. Merge-time refresh (M18) feeds this
 * snapshot to the API refresh service; nothing here writes Docs.
 */
export async function collectMcpToolSnapshot(
  server: McpServer
): Promise<McpRegistrySnapshot> {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'docs-snapshot', version: '1.0.0' })
  await client.connect(clientTransport)
  try {
    const listed = await client.listTools()
    return {
      tools: listed.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? null,
        inputSchema: tool.inputSchema ?? null,
        outputSchema: (tool as { outputSchema?: unknown }).outputSchema ?? null,
      })),
    }
  } finally {
    await client.close()
    await server.close()
  }
}
