import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { McpRegistrySnapshot } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { registerAgentSessionTools } from '../agent-session-tools.js'
import type { Config } from '../config.js'
import { registerDelegateTools } from '../delegate-tools.js'
import { registerProjectTools } from '../tool-definitions.js'

function toJsonSchema(
  schema: unknown,
  io: 'input' | 'output'
): Record<string, unknown> | null {
  if (!(schema instanceof z.ZodType)) return null
  return z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
  }) as Record<string, unknown>
}

export function exportToolRegistry(): McpRegistrySnapshot {
  const tools: McpRegistrySnapshot['tools'] = []
  const server = {
    registerTool(
      name: string,
      definition: {
        description?: string
        inputSchema?: unknown
        outputSchema?: unknown
      }
    ) {
      tools.push({
        name,
        description: definition.description ?? null,
        inputSchema: toJsonSchema(definition.inputSchema, 'input'),
        outputSchema: toJsonSchema(definition.outputSchema, 'output'),
      })
    },
  } as unknown as McpServer
  const client = {} as ProjectsOperatorClient
  const config: Config = {
    apiUrl: 'https://projects.example',
    secretKey: 'placeholder',
    organizationId: 'org_export',
  }
  registerProjectTools(server, client, config)
  registerAgentSessionTools(server, client, config, () => undefined)
  registerDelegateTools(server, client, config)
  tools.sort((a, b) => a.name.localeCompare(b.name))
  return { tools }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const output = `${JSON.stringify(exportToolRegistry(), null, 2)}\n`
  const target = process.argv[2]
  if (target) {
    writeFileSync(target, output)
  } else {
    process.stdout.write(output)
  }
}
