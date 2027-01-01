import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  classifyDocsProject,
  docsInitInputSchema,
  docsInitResultSchema,
  type DocsInitInput,
} from '@876/projects/contracts'
import { collectOpenApi, readCollectorEntry } from './docs-collectors.js'
import { discoverAndPostContracts } from './discovery/post.js'
import { docsManifestFiles } from './docs-unit-tools.js'
import { DOCS_TOOL_TEXT } from './docs-tool-text.js'
import { requireWriteCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'

const MAX_PRISMA_FILES = 50
const MAX_FILE_BYTES = 256 * 1024
const MAX_NAMES = 300
const MAX_ENTRIES = 5000
const MAX_DEPTH = 4
const skip = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'vendor',
  'target',
  '.next',
])
const OPENAPI_FILE = /^openapi[^/]*\.(?:json|ya?ml)$/i

/** Prisma `model X {` declarations only; field lines and bodies are never kept. */
export function prismaModelNames(text: string): string[] {
  const names: string[] = []
  for (const line of text.split('\n')) {
    const match = /^\s*model\s+([A-Za-z_]\w*)\s*\{/.exec(line)
    if (match) names.push(match[1]!)
  }
  return names
}

async function containerFiles(directory: string, container: string) {
  const prisma: string[] = []
  let openapi: string | null = null
  let entries = 0
  async function walk(path: string, depth: number) {
    const dir = await readdir(join(directory, path), { withFileTypes: true })
    // In name order, so that each machine reaches the limits with the same files.
    for (const entry of dir.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (++entries > MAX_ENTRIES) return
      const relative = path ? `${path}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH && !skip.has(entry.name))
          await walk(relative, depth + 1)
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.prisma') && prisma.length < MAX_PRISMA_FILES)
          prisma.push(relative)
        else if (!openapi && OPENAPI_FILE.test(entry.name)) openapi = relative
      }
    }
  }
  await walk(container === '.' ? '' : container, 0)
  return { prisma, openapi }
}

/** Names only: models from Prisma schemas and path keys from an OpenAPI file. */
export async function collectDocsNames(
  directory: string,
  profile: ReturnType<typeof classifyDocsProject>,
  manifests: { path: string }[]
): Promise<NonNullable<DocsInitInput['names']>> {
  const hasNested = profile.containers.some((c) => c.path !== '.')
  const out: NonNullable<DocsInitInput['names']> = []
  for (const container of profile.containers) {
    if (container.path === '.' && hasNested) continue
    const manifestDir = (path: string) =>
      path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
    const own = manifests.filter((m) => manifestDir(m.path) === container.path)
    const manifest = (
      own.find((m) => m.path.endsWith('package.json')) ?? own[0]
    )?.path
    const found = await containerFiles(directory, container.path).catch(() => ({
      prisma: [] as string[],
      openapi: null as string | null,
    }))
    const models = new Set<string>()
    for (const path of found.prisma) {
      try {
        for (const name of prismaModelNames(
          await readCollectorEntry(directory, path, MAX_FILE_BYTES)
        ))
          if (models.size < MAX_NAMES) models.add(name.slice(0, 200))
      } catch {
        /* Oversized or unreadable schemas contribute no names. */
      }
    }
    let routes: string[] = []
    if (found.openapi) {
      try {
        const snapshot = collectOpenApi(
          await readCollectorEntry(directory, found.openapi, MAX_FILE_BYTES),
          !found.openapi.endsWith('.json')
        )
        routes = [...new Set(snapshot.operations.map((o) => o.path))]
          .slice(0, MAX_NAMES)
          .map((path) => path.slice(0, 200))
      } catch {
        /* A malformed document contributes no routes. */
      }
    }
    out.push({
      container: container.path,
      ...(manifest ? { manifest } : {}),
      ...(models.size ? { models: [...models] } : {}),
      ...(routes.length ? { routes } : {}),
    })
  }
  return out
}

export function registerDocsInitTool(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'docs.init',
    {
      outputSchema: docsInitResultSchema,
      description: DOCS_TOOL_TEXT.docsInit.description,
      inputSchema: lenientSchema(
        z.strictObject({
          project: z
            .string()
            .min(1)
            .optional()
            .describe('Project ID or key; defaults to PROJECTS_PROJECT_ID.'),
          dryRun: z
            .boolean()
            .optional()
            .describe(DOCS_TOOL_TEXT.docsInit.dryRun),
          names: z
            .array(
              z.strictObject({
                container:
                  docsInitInputSchema.shape.names.unwrap().element.shape
                    .container,
                modules: docsInitInputSchema.shape.names
                  .unwrap()
                  .element.shape.modules.describe(
                    DOCS_TOOL_TEXT.docsInit.modules
                  ),
              })
            )
            .max(200)
            .optional()
            .describe(
              'Optional product module catalogs by container path, merged with names collected from the repository.'
            ),
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const directory = process.env.INIT_CWD ?? process.cwd()
      let input: DocsInitInput
      try {
        const manifests = await docsManifestFiles(directory)
        const profile = classifyDocsProject(manifests, new Date().toISOString())
        const names = await collectDocsNames(directory, profile, manifests)
        for (const entry of args.names ?? []) {
          const found = names.find((name) => name.container === entry.container)
          if (found) found.modules = entry.modules
          else names.push(entry)
        }
        input = {
          profile,
          names,
          dryRun: args.dryRun === true,
        }
      } catch (error) {
        return toolError(
          'projects/invalid-request',
          `cannot map workspace in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
      const result = await client.docs.init(config.organizationId, ref, input)
      if (result.error) return toolError(result.error)
      const data = result.data
      const made = data.entities.filter((e) => e.created).length
      const contracts = data.dryRun
        ? null
        : await discoverAndPostContracts(client, config, ref, directory)
      return toolSuccess(
        [
          `the docs.init workflow${data.dryRun ? ' (dry run)' : ''}: ${data.entities.length} entities (${made} new), ${data.stubs.filter((s) => s.created).length}/${data.stubs.length} stub pages new, ${data.skipped.length} skipped`,
          ...(contracts ? [contracts] : []),
          ...data.entities
            .slice(0, 10)
            .map((e) => `${e.entityKey} ${e.kind}/${e.profile} ${e.container}`),
          ...data.skipped
            .slice(0, 5)
            .map((s) => `skipped ${s.container}: ${s.reason}`),
        ].join('\n'),
        data
      )
    })
  )
}
