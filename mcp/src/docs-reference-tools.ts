import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  DOCS_CONTRACT_COVERAGE_STATES,
  docsContractCoverageCountsSchema,
  findReferencePublication,
  formatContractCoverage,
  formatEntityReference,
  formatErrorEntry,
  formatErrorIndex,
  formatReferenceIndex,
  formatSearchResults,
  referenceIndexEntries,
} from '@876/projects/contracts'
import { requireReadCapability } from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'

export const DOCS_REFERENCE_TOOL_TEXT = {
  list: "List the pages of a Project's API or SDK reference as titles, page keys and entity keys only. Read one with docs_reference.get. Works for any Project you can read, not only your own.",
  get: 'Read one endpoint, SDK method, SDK resource, type or error code by entity key: its coverage state, its page text (cut at 6000 characters) and its links to related pages. Works for any Project you can read.',
  errorList:
    "List a Project's error codes as code, HTTP status and coverage state only. Read one with docs_error.get.",
  errorGet:
    'Read one error code: message, status, meaning, recovery, and the endpoints and SDK methods that raise it, with their page keys.',
  search:
    "Search a Project's documentation pages; returns page titles and keys only.",
  coverage:
    "A Project's contract coverage: counts by state and by publication, without the entries.",
  project: 'Project ID or key; defaults to PROJECTS_PROJECT_ID.',
  kind: 'api for the API reference, sdk for the SDK reference.',
  entity:
    'Entity key from docs_reference.list, such as sdk-method:sdk/src/index.ts#subscriptions.create.',
  code: 'Error code, such as storage/object-not-found.',
  query: 'Words to search for.',
}

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

const indexOutput = z.object({
  publication: z
    .object({ slug: z.string(), kind: z.string(), title: z.string() })
    .nullable(),
  entries: z.array(
    z.object({
      title: z.string(),
      pageKey: z.string(),
      entityKey: z.string().nullable(),
      depth: z.number(),
    })
  ),
})
const referenceOutput = z.object({
  entityKey: z.string(),
  name: z.string(),
  kind: z.string(),
  publication: z.string(),
  state: z.string(),
  pageKey: z.string().nullable(),
  page: z
    .object({
      key: z.string(),
      title: z.string(),
      summary: z.string().nullable(),
    })
    .nullable(),
  text: z.string(),
})
const errorIndexOutput = z.object({
  errors: z.array(
    z.object({
      code: z.string(),
      status: z.number().nullable(),
      state: z.enum(DOCS_CONTRACT_COVERAGE_STATES),
    })
  ),
})
const searchOutput = z.object({
  matches: z.array(
    z.object({
      pageKey: z.string(),
      pageTitle: z.string(),
      sectionTitle: z.string().nullable(),
    })
  ),
})
const coverageOutput = z.object({
  totals: docsContractCoverageCountsSchema,
  byPublication: z.array(
    z.object({
      publication: z.string(),
      counts: docsContractCoverageCountsSchema,
    })
  ),
})

/**
 * Bounded reference reads (Phase 13): a list returns titles and keys only,
 * and a read returns one contract with its links. The Projects API decides
 * which Projects the caller may read (documentation.read on the target and
 * the launching person's access), so these tools bind no Project themselves.
 */
export function registerDocsReferenceTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const project = z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(DOCS_REFERENCE_TOOL_TEXT.project)
  const projectRef = (value: string | undefined) =>
    value ?? process.env.PROJECTS_PROJECT_ID ?? null
  const start = (value: string | undefined) => {
    const ref = projectRef(value)
    if (!ref)
      return {
        ref: null,
        denial: toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        ),
      }
    return {
      ref,
      denial: requireReadCapability(config, 'documentation.read'),
    }
  }

  server.registerTool(
    'docs_reference.list',
    {
      outputSchema: indexOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.list,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          kind: z.enum(['api', 'sdk']).describe(DOCS_REFERENCE_TOOL_TEXT.kind),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const list = await client.docs.publications.list(
        config.organizationId,
        ref
      )
      if (list.error) return toolError(list.error)
      const publication = findReferencePublication(list.data, args.kind)
      if (!publication)
        return toolSuccess(
          `No ${args.kind.toUpperCase()} reference in this Project yet.`,
          { publication: null, entries: [] }
        )
      const detail = await client.docs.publications.retrieve(
        config.organizationId,
        ref,
        publication.slug
      )
      if (detail.error) return toolError(detail.error)
      return toolSuccess(formatReferenceIndex(detail.data), {
        publication: {
          slug: detail.data.slug,
          kind: detail.data.kind,
          title: detail.data.title,
        },
        entries: referenceIndexEntries(detail.data),
      })
    })
  )

  server.registerTool(
    'docs_reference.get',
    {
      outputSchema: referenceOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.get,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          entity: z
            .string()
            .trim()
            .min(1)
            .max(500)
            .describe(DOCS_REFERENCE_TOOL_TEXT.entity),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const result = await client.docs.entities.retrieve(
        config.organizationId,
        ref,
        args.entity
      )
      if (result.error) return toolError(result.error)
      const reference = result.data
      const text = formatEntityReference(reference)
      return toolSuccess(text, {
        entityKey: reference.entityKey,
        name: reference.name,
        kind: reference.kind,
        publication: reference.publication,
        state: reference.state,
        pageKey: reference.pageKey,
        page: reference.page
          ? {
              key: reference.page.page.key,
              title: reference.page.page.title,
              summary: reference.page.page.summary,
            }
          : null,
        text,
      })
    })
  )

  server.registerTool(
    'docs_error.list',
    {
      outputSchema: errorIndexOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.errorList,
      inputSchema: lenientSchema(z.strictObject({ project })),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const result = await client.docs.errors.list(config.organizationId, ref)
      if (result.error) return toolError(result.error)
      return toolSuccess(formatErrorIndex(result.data.data), {
        errors: result.data.data.map((entry) => ({
          code: entry.code,
          status: entry.status,
          state: entry.state,
        })),
      })
    })
  )

  server.registerTool(
    'docs_error.get',
    {
      description: DOCS_REFERENCE_TOOL_TEXT.errorGet,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          code: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .describe(DOCS_REFERENCE_TOOL_TEXT.code),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const result = await client.docs.errors.retrieve(
        config.organizationId,
        ref,
        args.code
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatErrorEntry(result.data), result.data)
    })
  )

  server.registerTool(
    'docs_page.search',
    {
      outputSchema: searchOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.search,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          query: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .describe(DOCS_REFERENCE_TOOL_TEXT.query),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const result = await client.docs.search(
        config.organizationId,
        ref,
        args.query
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatSearchResults(result.data), {
        matches: result.data.items.map((item) => ({
          pageKey: item.pageKey,
          pageTitle: item.pageTitle,
          sectionTitle: item.sectionTitle,
        })),
      })
    })
  )

  server.registerTool(
    'docs_coverage.get',
    {
      outputSchema: coverageOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.coverage,
      inputSchema: lenientSchema(z.strictObject({ project })),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const { ref, denial } = start(args.project)
      if (denial || !ref) return denial!
      const result = await client.docs.contractCoverage(
        config.organizationId,
        ref
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(formatContractCoverage(result.data), {
        totals: result.data.totals,
        byPublication: result.data.byPublication,
      })
    })
  )
}
