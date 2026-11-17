import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { McpRegistrySnapshot } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from '../config.js'
import { operationSummary } from '../gateway/summaries.js'
import { compactInputSchema } from '../operations/registry.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'
import { collectMcpToolSnapshot } from '../tool-snapshot.js'

/** One row of the operation catalog behind the six tools. */
export type OperationCatalogEntry = {
  id: string
  resource: string
  action: string
  route: string
  effect: string
  summary: string
  /** Compact JSON Schema of the operation's input. */
  inputSchema: Record<string, unknown>
  /** For route `cli`: the `eight76` command. */
  cli?: string
}

export type ToolRegistryExport = {
  /** The tools the server lists: the reference snapshot the docs generator reads. */
  snapshot: McpRegistrySnapshot
  /** Every operation the six tools dispatch to, sorted by id. */
  operations: OperationCatalogEntry[]
}

export async function exportToolRegistry(): Promise<ToolRegistryExport> {
  const config: Config = {
    apiUrl: 'https://projects.example',
    secretKey: 'placeholder',
    organizationId: 'org_export',
  }
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    config,
    {} as ProjectsOperatorClient
  )
  const operations = registry.list()
  const toolNames = operations.map((op) => op.registeredName)
  const catalog = operations
    .map((op) => {
      const entry: OperationCatalogEntry = {
        id: op.id,
        resource: op.resource,
        action: op.action,
        route: op.route,
        effect: op.effect,
        summary: operationSummary(op, toolNames),
        inputSchema: JSON.parse(compactInputSchema(op)) as Record<
          string,
          unknown
        >,
      }
      if (op.cli) entry.cli = op.cli
      return entry
    })
    .sort((a, b) => a.id.localeCompare(b.id))
  const snapshot = await collectMcpToolSnapshot(server)
  snapshot.tools.sort((a, b) => a.name.localeCompare(b.name))
  return { snapshot: { ...snapshot, operations: catalog }, operations: catalog }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const exported = await exportToolRegistry()
  // `--operations` prints the catalog; otherwise the tool snapshot.
  const operations = process.argv.includes('--operations')
  const target = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
  const output = `${JSON.stringify(operations ? exported.operations : exported.snapshot, null, 2)}\n`
  if (target) {
    writeFileSync(target, output)
  } else {
    process.stdout.write(output)
  }
}
