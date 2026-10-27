import { createHash } from 'node:crypto'
import { opendir, open, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  classifyDocsProject,
  isDocsManifest,
  docsUnitInputSchema,
  docsCheckUnitsResultSchema,
  docsWriteUnitsResultSchema,
  normalizeRepositoryPath,
} from '@876/projects/contracts'
import { readCollectorEntry } from './docs-collectors.js'
import { requireWriteCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'

export function docsContentHash(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}
/** Hash only: environment/config values and source bodies never leave the process. */
export async function docsPathHash(
  directory: string,
  path: string
): Promise<string> {
  normalizeRepositoryPath(path)
  const root = await realpath(directory)
  const target = await realpath(resolve(root, path))
  const scoped = relative(root, target)
  if (scoped.startsWith('..') || scoped.startsWith('/'))
    throw new Error('Docs path must remain inside the workspace.')
  const file = await open(
    resolve(root, path),
    constants.O_RDONLY | constants.O_NOFOLLOW
  )
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > 1048576)
      throw new Error('Docs hash input must be a regular file under 1 MB.')
    const buffer = Buffer.alloc(1048577)
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
    if (bytesRead > 1048576) throw new Error('Docs hash input exceeds 1 MB.')
    return createHash('sha256')
      .update(buffer.subarray(0, bytesRead))
      .digest('hex')
      .slice(0, 16)
  } finally {
    await file.close()
  }
}
/** Canonical object ordering makes the idempotency key independent of JSON key order. */
export function docsUnitsBatchId(value: unknown): string {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, item]) => [k, canonical(item)])
          )
        : v
  return `units-${createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex')}`
}
const skip = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'vendor',
  'target',
])
export async function docsManifestFiles(
  directory: string
): Promise<{ path: string; content: string }[]> {
  const files: { path: string; content: string }[] = []
  let entries = 0
  async function walk(path: string, depth: number) {
    const dir = await opendir(join(directory, path))
    for await (const entry of dir) {
      if (++entries > 10000)
        throw new Error('Manifest discovery exceeds 10000 entries.')
      const relative = path ? `${path}/${entry.name}` : entry.name
      if (entry.isDirectory() && depth < 3 && !skip.has(entry.name))
        await walk(relative, depth + 1)
      else if (entry.isFile() && isDocsManifest(relative)) {
        if (files.length >= 200)
          throw new Error('Manifest discovery exceeds 200 manifests.')
        files.push({
          path: relative,
          content: await readCollectorEntry(directory, relative, 65536),
        })
      }
    }
  }
  await walk('', 0)
  return files.sort((a, b) => a.path.localeCompare(b.path))
}
export function registerDocsUnitTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const knownProfiles = new Set<string>()
  const project = z
    .string()
    .min(1)
    .optional()
    .describe('Project ID or key; defaults to PROJECTS_PROJECT_ID.')
  server.registerTool(
    'docs_check',
    {
      outputSchema: docsCheckUnitsResultSchema,
      description:
        'Check documentation coverage and freshness for local paths. Returns missing unit templates; classifies manifests once.',
      inputSchema: lenientSchema(
        z.strictObject({
          paths: z
            .array(z.string().min(1).max(1024))
            .max(200)
            .describe(
              'Workspace-relative paths to check; only local hashes leave the host.'
            ),
          project,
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
      const denial = requireWriteCapability(config, 'documentation.read', {
        projectId: ref,
      })
      if (denial) return denial
      const directory = process.env.INIT_CWD ?? process.cwd()
      let paths: { path: string; hash: string }[]
      try {
        paths = await Promise.all(
          args.paths.map(async (path) => ({
            path,
            hash: await docsPathHash(directory, path),
          }))
        )
      } catch (error) {
        return toolError(
          'projects/invalid-request',
          `paths: cannot read workspace files in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
      let result = await client.docs.checkUnits(config.organizationId, ref, {
        paths,
      })
      if (result.error) return toolError(result.error)
      if (!result.data.profile && !knownProfiles.has(ref)) {
        let profile: ReturnType<typeof classifyDocsProject>
        try {
          profile = classifyDocsProject(
            await docsManifestFiles(directory),
            new Date().toISOString()
          )
        } catch (error) {
          return toolError(
            'projects/invalid-request',
            `paths: cannot classify workspace in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
          )
        }
        result = await client.docs.checkUnits(config.organizationId, ref, {
          paths,
          profile,
        })
        if (result.error) return toolError(result.error)
      }
      if (result.data.profile) knownProfiles.add(ref)
      const data = result.data
      return toolSuccess(
        [
          `docs: ${data.covered.reduce((n, p) => n + p.units.length, 0)} units cover these paths, ${data.missing.length} missing; repoWrites=${data.repoWrites}`,
          ...data.covered.flatMap((p) =>
            p.units.map((u) => `${u.unitKey} ${u.stale ? 'stale' : u.status}`)
          ),
          ...data.missing.map(
            (m) => `missing ${m.path} → ${m.suggestedUnitKey}`
          ),
          ...Object.values(data.templates),
        ].join('\n'),
        data
      )
    })
  )
  server.registerTool(
    'docs_write',
    {
      outputSchema: docsWriteUnitsResultSchema,
      description:
        'Atomically publish up to eight documentation units with source anchors. Identical payloads replay safely.',
      inputSchema: lenientSchema(
        z.strictObject({
          units: z
            .array(docsUnitInputSchema)
            .min(1)
            .max(8)
            .describe(
              'Documentation units with structured fields, sections and source anchors.'
            ),
          project,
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
      let units: typeof args.units
      try {
        units = await Promise.all(
          args.units.map(async (unit) => ({
            ...unit,
            sources: await Promise.all(
              unit.sources.map(async (source) => ({
                ...source,
                hash: await docsPathHash(directory, source.path),
              }))
            ),
          }))
        )
      } catch (error) {
        return toolError(
          'projects/invalid-request',
          `sources: cannot read workspace files in ${directory}: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
      const result = await client.docs.writeUnits(config.organizationId, ref, {
        batchId: docsUnitsBatchId(units),
        units,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `${result.data.replayed ? 'Replayed' : 'Published'} ${result.data.published.length} units.\n${result.data.published.map((u) => `${u.unitKey} ${u.status}`).join('\n')}`,
        result.data
      )
    })
  )
}
