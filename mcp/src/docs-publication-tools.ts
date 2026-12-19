import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsPublicationDetailSchema,
  docsPublicationListSchema,
  type DocsPublicationDetail,
  type DocsPublicationList,
  type DocsPublicationPageNode,
} from '@876/projects/contracts'
import { requireReadCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'

export const DOCS_PUBLICATION_TOOL_TEXT = {
  list: 'List the documentation publications of a Project: each typed book of pages (API reference, SDK reference, error reference, guides and the other kinds) with its kind, title, slug, subject entity and page count. Read-only.',
  get: 'Read one documentation publication by id or slug, with its page tree: each page key, title, unit kind and unit key, children nested under their parent. Read-only; read a page itself with the page tools.',
  project: 'Project ID or key; defaults to PROJECTS_PROJECT_ID.',
  publication: 'Publication ID or slug, such as api-reference.',
}

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

export function formatPublicationList(data: DocsPublicationList): string {
  if (data.data.length === 0) return 'No documentation publications yet.'
  return [
    `${data.data.length} publications:`,
    ...data.data.map(
      (publication) =>
        `${publication.slug} (${publication.kind}): ${publication.title}, ${publication.pageCount} pages`
    ),
  ].join('\n')
}

function pageLines(
  nodes: readonly DocsPublicationPageNode[],
  depth: number
): string[] {
  return nodes.flatMap((node) => [
    `${'  '.repeat(depth)}- ${node.title} (${node.unitKey ?? node.key})`,
    ...pageLines(node.children, depth + 1),
  ])
}

export function formatPublicationDetail(data: DocsPublicationDetail): string {
  return [
    `${data.title} (${data.kind}, slug ${data.slug}): ${data.pageCount} pages.`,
    ...pageLines(data.pages, 0),
  ].join('\n')
}

export function registerDocsPublicationTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const project = z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(DOCS_PUBLICATION_TOOL_TEXT.project)
  const projectRef = (value: string | undefined) =>
    value ?? process.env.PROJECTS_PROJECT_ID ?? null

  server.registerTool(
    'docs_publication.list',
    {
      outputSchema: docsPublicationListSchema,
      description: DOCS_PUBLICATION_TOOL_TEXT.list,
      inputSchema: lenientSchema(z.strictObject({ project })),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const ref = projectRef(args.project)
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireReadCapability(config, 'documentation.read', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.publications.list(
        config.organizationId,
        ref
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatPublicationList(result.data), result.data)
    })
  )

  server.registerTool(
    'docs_publication.get',
    {
      outputSchema: docsPublicationDetailSchema,
      description: DOCS_PUBLICATION_TOOL_TEXT.get,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          publication: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .describe(DOCS_PUBLICATION_TOOL_TEXT.publication),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const ref = projectRef(args.project)
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireReadCapability(config, 'documentation.read', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.publications.retrieve(
        config.organizationId,
        ref,
        args.publication
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatPublicationDetail(result.data), result.data)
    })
  )
}
