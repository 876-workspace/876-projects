import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  DOCS_CONTRACT_COVERAGE_STATES,
  type DocsPageDetail,
  type DocsSection,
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
  pageGet:
    'Read one documentation page as Markdown. Pass a page ID or <project>/<page key> as docs_page.search returns it. The summary gives the headings and text length; view detail gives the text in parts of at most 12000 characters, cut at a heading where possible.',
  pageRef: 'Page ID, or <project>/<page key> from docs_page.search.',
  section: 'Section key from the page headings; returns only that section.',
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
const docsPageOutput = z.object({
  key: z.string(),
  title: z.string(),
  kind: z.string(),
  path: z.string(),
  status: z.string(),
  updatedAt: z.number(),
  draft: z.boolean(),
  headings: z
    .array(
      z.object({
        key: z.string(),
        title: z.string(),
      })
    )
    .optional(),
  textLength: z.number().int().nonnegative(),
  markdown: z.string(),
  section: z.object({ key: z.string(), title: z.string() }).optional(),
  sections: z
    .record(
      z.string(),
      z.object({
        key: z.string(),
        title: z.string(),
        markdown: z.string(),
        textLength: z.number().int().nonnegative(),
      })
    )
    .optional(),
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

const DOCS_PAGE_NOT_FOUND_CODE = 'projects/docs-page-not-found'
const DOCS_PAGE_NOT_FOUND_MESSAGE = 'The Docs page could not be found.'
const DOCS_PAGE_NOT_FOUND_CODES = new Set([
  DOCS_PAGE_NOT_FOUND_CODE,
  'projects/project-not-found',
  'projects/tenant-not-found',
  'projects/forbidden',
  'projects/unauthorized',
])

function docsPageError(error: { code: string; message: string }) {
  return DOCS_PAGE_NOT_FOUND_CODES.has(error.code)
    ? toolError(DOCS_PAGE_NOT_FOUND_CODE, DOCS_PAGE_NOT_FOUND_MESSAGE)
    : toolError(error)
}

type DocsPageRead = {
  data: DocsPageDetail | null
  error: { code: string; message: string } | null
  draft: boolean
}

/** Read a page with pending drafts when allowed, else the published view. */
async function readDocsPageDetail(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectRef: string,
  pageRef: string
): Promise<DocsPageRead> {
  const withPending = await client.docs.page(
    organizationId,
    projectRef,
    pageRef,
    { includePending: true }
  )
  if (!withPending.error)
    return {
      data: withPending.data,
      error: null,
      draft: withPending.data.approval.awaiting === true,
    }
  if (withPending.error.code !== 'projects/docs-approval-forbidden')
    return { data: null, error: withPending.error, draft: false }
  const published = await client.docs.page(organizationId, projectRef, pageRef)
  return {
    data: published.data,
    error: published.error,
    draft: false,
  }
}

function docsPagePath(detail: DocsPageDetail): string {
  return [...detail.parents.map((parent) => parent.title), detail.page.title]
    .filter(Boolean)
    .join(' / ')
}

function docsSectionMarkdown(section: DocsSection): string {
  const body = section.bodyMarkdown?.trim()
  return body ? `## ${section.title}\n\n${body}` : ''
}

function docsPageMarkdown(sections: readonly DocsSection[]): string {
  return sections.map(docsSectionMarkdown).filter(Boolean).join('\n\n')
}

function docsSectionOrder(sections: readonly DocsSection[]): DocsSection[] {
  return [...sections].sort(
    (a, b) => a.order - b.order || a.key.localeCompare(b.key)
  )
}

type DocsReadSnapshot = {
  projectId: string
  projectRef: string
  unitKey: string
  pageId: string
  pageKey: string
  draft: boolean
  signature: string
}

const docsReadSnapshots = new WeakMap<
  ProjectsOperatorClient,
  Map<string, DocsReadSnapshot[]>
>()

function docsPageSignature(detail: DocsPageDetail, draft: boolean): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        draft,
        page: {
          id: detail.page.id,
          key: detail.page.key,
          title: detail.page.title,
          summary: detail.page.summary,
          unitKey: detail.page.unitKey ?? null,
          unitKind: detail.page.unitKind ?? null,
          unitStatus: detail.page.unitStatus ?? null,
          lifecycle: detail.page.lifecycle,
          publishedRevisionId: detail.page.publishedRevisionId,
          structureVersion: detail.page.structureVersion,
          updatedAt: detail.page.updatedAt,
        },
        sections: docsSectionOrder(detail.sections).map((section) => ({
          key: section.key,
          title: section.title,
          order: section.order,
          version: section.version,
          updatedAt: section.updatedAt,
          bodyMarkdown: section.bodyMarkdown,
        })),
      })
    )
    .digest('hex')
}

function recordDocsPageRead(
  client: ProjectsOperatorClient,
  projectRef: string,
  detail: DocsPageDetail,
  draft: boolean
): void {
  const unitKey = detail.page.unitKey
  if (!unitKey) return
  let byUnit = docsReadSnapshots.get(client)
  if (!byUnit) {
    byUnit = new Map()
    docsReadSnapshots.set(client, byUnit)
  }
  const snapshot: DocsReadSnapshot = {
    projectId: detail.page.projectId,
    projectRef,
    unitKey,
    pageId: detail.page.id,
    pageKey: detail.page.key,
    draft,
    signature: docsPageSignature(detail, draft),
  }
  const existing = byUnit.get(unitKey) ?? []
  byUnit.set(unitKey, [
    ...existing.filter((entry) => entry.projectId !== snapshot.projectId),
    snapshot,
  ])
}

/** Warn in a docs.write answer when a page changed after the caller read it. */
export async function staleDocsReadWarnings(
  client: ProjectsOperatorClient,
  options: {
    organizationId: string
    projectRef: string
    unitKeys: readonly string[]
  }
): Promise<string[]> {
  const byUnit = docsReadSnapshots.get(client)
  if (!byUnit) return []
  const warnings: string[] = []
  for (const unitKey of new Set(options.unitKeys)) {
    const snapshots = byUnit.get(unitKey) ?? []
    let snapshot: DocsReadSnapshot | undefined
    for (let index = snapshots.length - 1; index >= 0; index--) {
      const entry = snapshots[index]!
      if (
        entry.projectRef === options.projectRef ||
        entry.projectId === options.projectRef
      ) {
        snapshot = entry
        break
      }
    }
    if (!snapshot) continue
    try {
      const current = snapshot.draft
        ? await client.docs.page(
            options.organizationId,
            snapshot.projectRef,
            snapshot.pageId,
            { includePending: true }
          )
        : await client.docs.page(
            options.organizationId,
            snapshot.projectRef,
            snapshot.pageId
          )
      if (current.error || !current.data) continue
      const draft = snapshot.draft
        ? current.data.approval.awaiting === true
        : false
      if (docsPageSignature(current.data, draft) !== snapshot.signature)
        warnings.push(
          `Warning: Docs page ${snapshot.projectRef}/${snapshot.pageKey} changed since you last read it. Read it again with docs_page.get before relying on its text.`
        )
    } catch {
      // The warning is advisory; a failed check must not refuse the write.
    }
  }
  return warnings
}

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
      const items = result.data.items.map((item) => ({
        ...item,
        pageKey: `${ref}/${item.pageKey}`,
      }))
      return toolSuccess(formatSearchResults({ ...result.data, items }), {
        matches: items.map((item) => ({
          pageKey: item.pageKey,
          pageTitle: item.pageTitle,
          sectionTitle: item.sectionTitle,
        })),
      })
    })
  )

  server.registerTool(
    'docs_page.get',
    {
      outputSchema: docsPageOutput,
      description: DOCS_REFERENCE_TOOL_TEXT.pageGet,
      inputSchema: lenientSchema(
        z.strictObject({
          project,
          ref: z
            .string()
            .trim()
            .min(1)
            .max(500)
            .describe(DOCS_REFERENCE_TOOL_TEXT.pageRef),
          section: z
            .string()
            .trim()
            .min(1)
            .max(200)
            .optional()
            .describe(DOCS_REFERENCE_TOOL_TEXT.section),
        })
      ),
      annotations: READ_ONLY,
    },
    withToolErrorBoundary(async (args) => {
      const denial = requireReadCapability(config, 'documentation.read')
      if (denial) return denial
      const explicit = args.project?.trim()
      const rawRef = args.ref.trim()
      let target = explicit ?? null
      let pageRef = rawRef
      if (explicit) {
        if (rawRef.startsWith(`${explicit}/`))
          pageRef = rawRef.slice(explicit.length + 1)
      } else {
        const slash = rawRef.indexOf('/')
        if (slash > 0) {
          target = rawRef.slice(0, slash)
          pageRef = rawRef.slice(slash + 1)
        } else {
          target = process.env.PROJECTS_PROJECT_ID?.trim() || null
        }
      }
      if (!target || !pageRef)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const result = await readDocsPageDetail(
        client,
        config.organizationId,
        target,
        pageRef
      )
      if (result.error || !result.data) return docsPageError(result.error!)
      const detail = result.data
      const sections = docsSectionOrder(detail.sections)
      const headings = sections.map((entry) => ({
        key: entry.key,
        title: entry.title,
      }))
      const meta = {
        key: detail.page.key,
        title: detail.page.title,
        kind: detail.page.unitKind ?? detail.page.mode,
        path: docsPagePath(detail),
        status: detail.page.unitStatus ?? detail.page.lifecycle,
        updatedAt: detail.page.updatedAt,
        draft: result.draft,
      }
      if (args.section) {
        const key = args.section.trim()
        const section = sections.find((entry) => entry.key === key)
        if (!section)
          return toolError(
            'projects/invalid-request',
            `The Docs page has no section '${key}'. Sections: ${sections.map((entry) => entry.key).join(', ') || 'none'}.`
          )
        recordDocsPageRead(client, target, detail, result.draft)
        const markdown = docsSectionMarkdown(section)
        const textLength = markdown.length
        return toolSuccess(markdown, {
          ...meta,
          headings,
          textLength,
          markdown,
          section: { key: section.key, title: section.title },
          sections: {
            [section.key]: {
              key: section.key,
              title: section.title,
              markdown,
              textLength,
            },
          },
        })
      }
      recordDocsPageRead(client, target, detail, result.draft)
      const markdown =
        docsPageMarkdown(sections) || detail.page.summary?.trim() || ''
      return toolSuccess(markdown, {
        ...meta,
        headings,
        textLength: markdown.length,
        markdown,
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
