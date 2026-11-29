import { Client } from '@modelcontextprotocol/client'
import {
  InMemoryTransport,
  type CallToolResult,
  type McpServer,
  type ServerContext,
} from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from '../config.js'
import type { OperationRegistry } from '../operations/index.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'

const noContext = {} as ServerContext

/**
 * Call an operation through its fully wrapped handler, the way the gateway
 * tools do. `id` is an operation id such as `issue.update`.
 */
export function callOperation(
  registry: OperationRegistry,
  id: string,
  args: unknown = {},
  extra: ServerContext = noContext
): Promise<CallToolResult> {
  return registry.dispatch(id, args, extra)
}

/**
 * Run the handler of an operator-only (route `cli`) operation. The registry
 * refuses these for agents, so a test of what the handler returns calls it
 * directly.
 */
export function callOperatorHandler(
  registry: OperationRegistry,
  id: string,
  args: unknown = {},
  extra: ServerContext = noContext
): Promise<CallToolResult> {
  const operation = registry.get(id)
  if (!operation) throw new Error(`No operation ${id}`)
  return operation.handler(args, extra)
}

/**
 * A server with every operation registered and a client connected to it over
 * an in-memory transport. The client sees only the six gateway tools; use
 * `callOperation(registry, id, args)` for an operation.
 */
export async function buildTestServer(
  config: Config,
  operator?: ProjectsOperatorClient
): Promise<{
  server: McpServer
  registry: OperationRegistry
  client: Client
  close: () => Promise<void>
}> {
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    config,
    operator,
    undefined,
    { getDaemonClient: async () => null }
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'operations-test', version: '1.0.0' })
  await client.connect(clientTransport)
  return {
    server,
    registry,
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

/**
 * What a client would list for each registered operation: its name,
 * description, JSON input schema and annotations. The server itself lists only
 * the six gateway tools; this is for tests of an operation's own definition.
 */
export function listOperationTools(registry: OperationRegistry) {
  return {
    tools: registry.list().map((op) => ({
      name: op.registeredName,
      description: op.description,
      inputSchema: (
        op.inputSchema['~standard'] as unknown as {
          jsonSchema: { input(options: unknown): unknown }
        }
      ).jsonSchema.input({ target: 'draft-2020-12' }) as {
        type: string
        properties?: Record<string, unknown>
        required?: string[]
      },
      annotations: op.annotations,
    })),
  }
}
