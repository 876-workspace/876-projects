import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type {
  DocsNavPage,
  DocsEntityReference,
  DocsErrorReferenceEntry,
  DocsPageDetail,
  DocsPublication,
  DocsPublicationDetail,
  DocsSection,
} from '@876/projects/contracts'
import { registerDocsReferenceTools } from './docs-reference-tools.js'
import { connectedGateway, textOf } from './gateway/test-support.js'
import { config, createClient } from './handlers.test-fixtures.js'

type Handler = (args: Record<string, unknown>) => Promise<{
  isError?: boolean
  content: { text: string }[]
  structuredContent?: unknown
}>

function registry() {
  const tools = new Map<
    string,
    {
      definition: { annotations?: { readOnlyHint?: boolean } }
      handler: Handler
    }
  >()
  const server = {
    registerTool: (name: string, definition: never, handler: Handler) =>
      tools.set(name, { definition, handler }),
  } as unknown as McpServer
  return { server, tools }
}

const publication: DocsPublication = {
  object: 'projects.docs-publication',
  id: 'dpbk_sdk',
  projectId: 'prj_billing',
  kind: 'sdk-reference',
  title: 'Billing SDK reference',
  slug: 'sdk-reference',
  description: null,
  subjectEntityId: null,
  visibility: 'internal',
  profile: 'stripe',
  position: 5,
  pageCount: 2,
  createdAt: 1,
  updatedAt: 1,
}

const methodKey = 'sdk-method:sdk/src/index.ts#subscriptions.create'

const error: DocsErrorReferenceEntry = {
  code: 'billing/card-declined',
  domain: 'billing',
  service: 'apps/api',
  status: 402,
  category: null,
  retryable: false,
  message: 'The card was declined.',
  sdkName: null,
  annotation: null,
  state: 'partial',
  endpoints: [],
  sdkMethods: [],
}

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  for (const close of closers.splice(0)) await close()
})

async function gateway() {
  const g = await connectedGateway()
  closers.push(g.close)
  return g
}

function navPage(
  overrides: Partial<DocsNavPage> & Pick<DocsNavPage, 'id' | 'key' | 'title'>
): DocsNavPage {
  return {
    summary: null,
    mode: 'overview',
    lifecycle: 'active',
    entityId: null,
    parentPageId: null,
    navigationOrder: 0,
    ...overrides,
  }
}

function pageSection(
  key: string,
  title: string,
  order: number,
  bodyMarkdown: string | null
): DocsSection {
  return {
    object: 'projects.docs-section',
    id: `dsc_${key}`,
    tenantId: 'tnt_123',
    projectId: 'prj_billing',
    pageId: 'dpg_1',
    key,
    title,
    order,
    owner: 'authored',
    bodyMarkdown,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
  }
}

function pageDetail(
  options: {
    page?: Partial<DocsPageDetail['page']>
    sections?: DocsSection[]
    parents?: DocsPageDetail['parents']
    approval?: Partial<DocsPageDetail['approval']>
  } = {}
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
      ...options.approval,
    },
    placement: null,
    page: {
      object: 'projects.docs-page',
      id: 'dpg_1',
      tenantId: 'tnt_123',
      projectId: 'prj_billing',
      key: 'guides/subscriptions',
      title: 'Subscriptions',
      summary: 'How subscriptions work.',
      entityId: null,
      unitKind: 'concept',
      unitKey: 'concept:guides/subscriptions',
      unitStatus: 'verified',
      mode: 'overview',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: 0,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      createdAt: 1,
      updatedAt: 1,
      ...options.page,
    },
    sections: options.sections ?? [
      pageSection('overview', 'Overview', 0, 'Introduces subscriptions.'),
      pageSection('example', 'Example', 1, 'Shows an example.'),
    ],
    parents: options.parents ?? [],
  }
}

it("lists another project's SDK reference as titles and keys only", async () => {
  const { client } = createClient()
  vi.spyOn(client.docs.publications, 'list').mockResolvedValue({
    data: { object: 'list', data: [publication], missing: [] },
    error: null,
  })
  const retrieve = vi
    .spyOn(client.docs.publications, 'retrieve')
    .mockResolvedValue({
      data: {
        ...publication,
        pages: [
          {
            id: 'dpg_1',
            key: 'sdk-reference/subscriptions',
            title: 'Subscriptions',
            unitKind: 'sdk-resource',
            unitKey: null,
            children: [
              {
                id: 'dpg_2',
                key: 'sdk-reference/subscriptions/create',
                title: 'Create a subscription',
                unitKind: 'sdk-method',
                unitKey: methodKey,
                children: [],
              },
            ],
          },
        ],
      } as unknown as DocsPublicationDetail,
      error: null,
    })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_reference.list')!.handler({
    project: 'BILLING',
    kind: 'sdk',
  })
  expect(retrieve).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'BILLING',
    'sdk-reference'
  )
  expect(response.isError).not.toBe(true)
  expect(response.structuredContent).toEqual({
    publication: {
      slug: 'sdk-reference',
      kind: 'sdk-reference',
      title: 'Billing SDK reference',
    },
    entries: [
      {
        title: 'Subscriptions',
        pageKey: 'sdk-reference/subscriptions',
        entityKey: null,
        depth: 0,
      },
      {
        title: 'Create a subscription',
        pageKey: 'sdk-reference/subscriptions/create',
        entityKey: methodKey,
        depth: 1,
      },
    ],
  })
})

it('says when the project has no reference of that kind', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs.publications, 'list').mockResolvedValue({
    data: { object: 'list', data: [publication], missing: [] },
    error: null,
  })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_reference.list')!.handler({
    project: 'BILLING',
    kind: 'api',
  })
  expect(response.content[0]!.text).toBe(
    'No API reference in this Project yet.'
  )
})

it('reads one method with a bounded page and no section bodies in the structure', async () => {
  const { client } = createClient()
  const reference = {
    object: 'projects.docs-entity-reference',
    entityKey: methodKey,
    name: 'subscriptions.create',
    kind: 'sdk-method',
    publication: 'sdk-reference',
    resource: 'subscriptions',
    state: 'current',
    pageKey: 'sdk-reference/subscriptions/create',
    page: {
      page: {
        key: 'sdk-reference/subscriptions/create',
        title: 'Create a subscription',
        summary: 'Starts a subscription.',
      },
      sections: [{ title: 'Example', bodyMarkdown: 'y'.repeat(9000) }],
      sdk: null,
      contract: null,
    },
    error: null,
  } as unknown as DocsEntityReference
  const retrieve = vi
    .spyOn(client.docs.entities, 'retrieve')
    .mockResolvedValue({ data: reference, error: null })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_reference.get')!.handler({
    project: 'BILLING',
    entity: methodKey,
  })
  expect(retrieve).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'BILLING',
    methodKey
  )
  const text = response.content[0]!.text
  expect(text).toContain('[cut at 6000 characters]')
  expect(text.length).toBeLessThan(6500)
  expect(response.structuredContent).toMatchObject({
    page: {
      key: 'sdk-reference/subscriptions/create',
      title: 'Create a subscription',
      summary: 'Starts a subscription.',
    },
  })
  expect(JSON.stringify(response.structuredContent)).not.toContain('sections')
})

it('lists error codes without their details and reads one by code', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs.errors, 'list').mockResolvedValue({
    data: { object: 'list', data: [error] },
    error: null,
  })
  vi.spyOn(client.docs.errors, 'retrieve').mockResolvedValue({
    data: { object: 'projects.docs-error-reference', ...error },
    error: null,
  })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const list = await tools.get('docs_error.list')!.handler({
    project: 'BILLING',
  })
  expect(list.structuredContent).toEqual({
    errors: [{ code: 'billing/card-declined', status: 402, state: 'partial' }],
  })
  const one = await tools.get('docs_error.get')!.handler({
    project: 'BILLING',
    code: 'billing/card-declined',
  })
  expect(one.content[0]!.text).toContain('Message: The card was declined.')
})

it('passes a refused cross-project read back as an error', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs.entities, 'retrieve').mockResolvedValue({
    data: null,
    error: {
      code: 'projects/docs-page-not-found',
      message: 'Not found.',
    },
  } as never)
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_reference.get')!.handler({
    project: 'SECRET',
    entity: methodKey,
  })
  expect(response.isError).toBe(true)
})

it('asks for a project when none is given or configured', async () => {
  vi.stubEnv('PROJECTS_PROJECT_ID', '')
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_coverage.get')!.handler({})
  expect(response.isError).toBe(true)
})

const markdownOf = (sections: DocsSection[]) =>
  sections
    .map((entry) => `## ${entry.title}\n\n${entry.bodyMarkdown}`)
    .join('\n\n')

it('returns a 30,000-character page in detail as three parts that join to the whole text', async () => {
  const g = await gateway()
  const titles = ['Part 1', 'Part 2', 'Part 3']
  const headings = titles.map((title) => `## ${title}\n\n`).join('\n\n').length
  const sizes = [9_988, 9_988, 30_000 - headings - 9_988 - 9_988]
  const sections = titles.map((title, index) =>
    pageSection(`part-${index + 1}`, title, index, 'x'.repeat(sizes[index]!))
  )
  const whole = markdownOf(sections)
  expect(whole.length).toBe(30_000)
  vi.spyOn(g.operator.docs, 'page').mockResolvedValue({
    data: pageDetail({ sections }),
    error: null,
  })
  let joined = ''
  let cursor: string | undefined
  let calls = 0
  do {
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'docs_page',
        refs: ['BILLING/guides/subscriptions'],
        view: 'detail',
        ...(cursor ? { cursor } : {}),
      },
    })
    expect(result.isError).not.toBe(true)
    const data = result.structuredContent as {
      markdown: string
      nextCursor?: string
      textLength: number
    }
    expect(data.markdown.length).toBeLessThanOrEqual(12_000)
    expect(data.markdown.startsWith('## ')).toBe(true)
    expect(data.textLength).toBe(30_000)
    joined += data.markdown
    cursor = data.nextCursor
    calls++
  } while (cursor && calls < 5)
  expect(calls).toBe(3)
  expect(joined).toBe(whole)
})

it('summarizes a page with its headings and text length and no body text', async () => {
  const g = await gateway()
  const sections = [
    pageSection('overview', 'Overview', 0, 'FIRST_BODY_MARKER'),
    pageSection('example', 'Example', 1, 'SECOND_BODY_MARKER'),
  ]
  const whole = markdownOf(sections)
  vi.spyOn(g.operator.docs, 'page').mockResolvedValue({
    data: pageDetail({
      sections,
      parents: [navPage({ id: 'dpg_root', key: 'guides', title: 'Guides' })],
    }),
    error: null,
  })
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
    },
  })
  expect(result.isError).not.toBe(true)
  expect(result.structuredContent).toEqual({
    key: 'guides/subscriptions',
    title: 'Subscriptions',
    kind: 'concept',
    path: 'Guides / Subscriptions',
    status: 'verified',
    updatedAt: 1,
    draft: false,
    headings: [
      { key: 'overview', title: 'Overview' },
      { key: 'example', title: 'Example' },
    ],
    textLength: whole.length,
  })
  const text = textOf(result)
  expect(text).toContain('- overview — Overview')
  expect(text).toContain(`textLength: ${whole.length}`)
  expect(text).not.toContain('FIRST_BODY_MARKER')
  expect(JSON.stringify(result.structuredContent)).not.toContain(
    'FIRST_BODY_MARKER'
  )
})

it('returns only the requested section by filter or by sections.<key> field', async () => {
  const g = await gateway()
  const sections = [
    pageSection('overview', 'Overview', 0, 'FIRST_BODY_MARKER'),
    pageSection('example', 'Example', 1, 'SECOND_BODY_MARKER'),
  ]
  vi.spyOn(g.operator.docs, 'page').mockResolvedValue({
    data: pageDetail({ sections }),
    error: null,
  })
  const filtered = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
      filter: { section: 'example' },
    },
  })
  expect(filtered.isError).not.toBe(true)
  expect(textOf(filtered)).toContain('## Example\n\nSECOND_BODY_MARKER')
  expect(textOf(filtered)).not.toContain('FIRST_BODY_MARKER')
  const filteredData = filtered.structuredContent as {
    section?: { key: string; title: string }
    sections?: Record<string, unknown>
    markdown?: string
  }
  expect(filteredData.section).toEqual({ key: 'example', title: 'Example' })
  expect(Object.keys(filteredData.sections ?? {})).toEqual(['example'])
  expect(filteredData.markdown).toBe('## Example\n\nSECOND_BODY_MARKER')

  const byField = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
      fields: ['sections.overview'],
    },
  })
  expect(byField.isError).not.toBe(true)
  expect(byField.structuredContent).toEqual({
    sections: {
      overview: {
        key: 'overview',
        title: 'Overview',
        markdown: '## Overview\n\nFIRST_BODY_MARKER',
        textLength: '## Overview\n\nFIRST_BODY_MARKER'.length,
      },
    },
  })
  expect(textOf(byField)).toContain('FIRST_BODY_MARKER')
  expect(textOf(byField)).not.toContain('SECOND_BODY_MARKER')
})

it('pages a long section and says how to continue, by filter and by field', async () => {
  const g = await gateway()
  const sections = [pageSection('long', 'Long', 0, 'z'.repeat(20_000))]
  vi.spyOn(g.operator.docs, 'page').mockResolvedValue({
    data: pageDetail({ sections }),
    error: null,
  })
  const read = (args: Record<string, unknown>) =>
    g.client.callTool({
      name: 'projects_read',
      arguments: {
        resource: 'docs_page',
        refs: ['BILLING/guides/subscriptions'],
        ...args,
      },
    })
  for (const select of [
    { filter: { section: 'long' } },
    { fields: ['sections.long'] },
    { fields: ['sections.long'], view: 'detail' },
  ]) {
    const parts: string[] = []
    let cursor: string | undefined
    do {
      const result = await read({ ...select, ...(cursor ? { cursor } : {}) })
      const data = result.structuredContent as {
        sections: { long: { markdown: string } }
        nextCursor?: string
      }
      parts.push(data.sections.long.markdown)
      cursor = data.nextCursor
      if (cursor)
        expect(textOf(result)).toContain(`call again with cursor "${cursor}"`)
    } while (cursor)
    expect(parts.map((part) => part.length)).toEqual([12_000, 8_009])
    expect(parts.join('')).toBe(markdownOf(sections))
  }
})

it('reads the page with the key docs_page.search returns', async () => {
  const g = await gateway()
  vi.spyOn(g.operator.docs, 'search').mockResolvedValue({
    data: {
      object: 'projects.docs-search-results',
      items: [
        {
          pageId: 'dpg_1',
          pageKey: 'guides/subscriptions',
          pageTitle: 'Subscriptions',
          pageSummary: 'How subscriptions work.',
          sectionId: null,
          sectionKey: null,
          sectionTitle: null,
          match: 'title',
        },
      ],
    },
    error: null,
  } as never)
  const page = vi.spyOn(g.operator.docs, 'page').mockResolvedValue({
    data: pageDetail(),
    error: null,
  })
  const search = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      action: 'search',
      filter: { project: 'BILLING', query: 'subscriptions' },
    },
  })
  expect(search.isError).not.toBe(true)
  expect(textOf(search).split('\n')[0]).toBe('docs_page.search: 1 record(s)')
  const matches = (
    search.structuredContent as {
      matches: {
        pageKey: string
        pageTitle: string
        sectionTitle: string | null
      }[]
    }
  ).matches
  expect(matches).toEqual([
    {
      pageKey: 'BILLING/guides/subscriptions',
      pageTitle: 'Subscriptions',
      sectionTitle: null,
    },
  ])
  expect(textOf(search)).toContain('(BILLING/guides/subscriptions)')
  const read = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: [matches[0]!.pageKey],
      view: 'detail',
    },
  })
  expect(read.isError).not.toBe(true)
  expect(page).toHaveBeenCalledWith(
    'org_test_123',
    'BILLING',
    'guides/subscriptions',
    { includePending: true }
  )
  expect(textOf(read)).toContain('## Overview')
})

it('answers an unknown page and a page the caller may not read with the same not-found words', async () => {
  const g = await gateway()
  const page = vi.spyOn(g.operator.docs, 'page')
  page.mockResolvedValueOnce({
    data: null,
    error: {
      code: 'projects/docs-page-not-found',
      message: 'The Docs page could not be found.',
    },
  } as never)
  const missing = await g.client.callTool({
    name: 'projects_read',
    arguments: { resource: 'docs_page', refs: ['BILLING/guides/secret'] },
  })
  page.mockResolvedValueOnce({
    data: null,
    error: {
      code: 'projects/project-not-found',
      message: 'Project not found.',
    },
  } as never)
  const unreadable = await g.client.callTool({
    name: 'projects_read',
    arguments: { resource: 'docs_page', refs: ['BILLING/guides/secret'] },
  })
  expect(missing.isError).toBe(true)
  expect(unreadable.isError).toBe(true)
  expect(textOf(missing)).toBe(textOf(unreadable))
  expect(textOf(missing)).toContain('not found')
  expect(missing.structuredContent).toEqual(unreadable.structuredContent)
})

it('hides a pending draft without permission and shows it with draft: true when allowed', async () => {
  const g = await gateway()
  const draft = pageDetail({
    approval: { awaiting: true, since: 2 },
    sections: [pageSection('overview', 'Overview', 0, 'DRAFT_BODY_MARKER')],
  })
  const page = vi.spyOn(g.operator.docs, 'page')
  page.mockImplementation(async (_org, _project, _ref, options) =>
    options?.includePending
      ? ({
          data: null,
          error: {
            code: 'projects/docs-approval-forbidden',
            message: 'Not permitted to read pending drafts.',
          },
        } as never)
      : ({
          data: null,
          error: {
            code: 'projects/docs-page-not-found',
            message: 'The Docs page could not be found.',
          },
        } as never)
  )
  const hidden = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
      view: 'detail',
    },
  })
  expect(hidden.isError).toBe(true)
  expect(textOf(hidden)).toContain('not found')
  expect(textOf(hidden)).not.toContain('DRAFT_BODY_MARKER')

  page.mockResolvedValue({ data: draft, error: null })
  const visible = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
      view: 'detail',
    },
  })
  expect(visible.isError).not.toBe(true)
  expect(textOf(visible)).toContain('DRAFT_BODY_MARKER')
  expect(visible.structuredContent).toMatchObject({ draft: true })
})

it('falls back to the published page when pending drafts are refused', async () => {
  const g = await gateway()
  const page = vi.spyOn(g.operator.docs, 'page')
  page.mockImplementation(async (_org, _project, _ref, options) =>
    options?.includePending
      ? ({
          data: null,
          error: {
            code: 'projects/docs-approval-forbidden',
            message: 'Not permitted to read pending drafts.',
          },
        } as never)
      : { data: pageDetail(), error: null }
  )
  const result = await g.client.callTool({
    name: 'projects_read',
    arguments: {
      resource: 'docs_page',
      refs: ['BILLING/guides/subscriptions'],
    },
  })
  expect(result.isError).not.toBe(true)
  expect(page).toHaveBeenCalledTimes(2)
  expect(result.structuredContent).toMatchObject({ draft: false })
  expect(textOf(result)).not.toContain('Introduces subscriptions.')
})

it('reads a page by id with a project or PROJECTS_PROJECT_ID', async () => {
  const { client } = createClient()
  const page = vi.spyOn(client.docs, 'page').mockResolvedValue({
    data: pageDetail(),
    error: null,
  })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const byProject = await tools.get('docs_page.get')!.handler({
    project: 'BILLING',
    ref: 'dpg_1',
  })
  expect(byProject.isError).not.toBe(true)
  expect(page).toHaveBeenLastCalledWith('org_test_123', 'BILLING', 'dpg_1', {
    includePending: true,
  })
  vi.stubEnv('PROJECTS_PROJECT_ID', 'BILLING')
  const byEnv = await tools.get('docs_page.get')!.handler({ ref: 'dpg_1' })
  expect(byEnv.isError).not.toBe(true)
  expect(page).toHaveBeenLastCalledWith('org_test_123', 'BILLING', 'dpg_1', {
    includePending: true,
  })
})

it('answers an unreadable page as not found with the same words as a missing page', async () => {
  const { client } = createClient()
  const page = vi.spyOn(client.docs, 'page')
  page.mockResolvedValueOnce({
    data: null,
    error: {
      code: 'projects/docs-page-not-found',
      message: 'The Docs page could not be found.',
    },
  } as never)
  page.mockResolvedValueOnce({
    data: null,
    error: { code: 'projects/forbidden', message: 'Forbidden.' },
  } as never)
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const missing = await tools.get('docs_page.get')!.handler({
    project: 'SECRET',
    ref: 'guides/a',
  })
  const unreadable = await tools.get('docs_page.get')!.handler({
    project: 'SECRET',
    ref: 'guides/a',
  })
  expect(missing.isError).toBe(true)
  expect(unreadable.isError).toBe(true)
  expect(missing.content[0]!.text).toContain(
    'The Docs page could not be found.'
  )
  expect(unreadable.content[0]!.text).toBe(missing.content[0]!.text)
  expect(unreadable.structuredContent).toEqual(missing.structuredContent)
  expect(missing.structuredContent).toMatchObject({
    error: { code: 'projects/docs-page-not-found' },
  })
})

it('lists the section keys when the requested section is unknown', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs, 'page').mockResolvedValue({
    data: pageDetail(),
    error: null,
  })
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  const response = await tools.get('docs_page.get')!.handler({
    project: 'BILLING',
    ref: 'guides/subscriptions',
    section: 'missing',
  })
  expect(response.isError).toBe(true)
  expect(response.content[0]!.text).toContain('overview')
  expect(response.content[0]!.text).toContain('example')
})
