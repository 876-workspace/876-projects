import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type {
  DocsEntityReference,
  DocsErrorReferenceEntry,
  DocsPublication,
  DocsPublicationDetail,
} from '@876/projects/contracts'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { registerDocsReferenceTools } from './docs-reference-tools.js'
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

afterEach(() => vi.unstubAllEnvs())

it('registers read-only reference tools behind documentation.read', () => {
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsReferenceTools(server, client, config)
  expect([...tools.keys()]).toEqual([
    'docs_reference.list',
    'docs_reference.get',
    'docs_error.list',
    'docs_error.get',
    'docs_page.search',
    'docs_coverage.get',
  ])
  for (const name of tools.keys()) {
    expect(tools.get(name)!.definition.annotations?.readOnlyHint).toBe(true)
    expect(MCP_TOOL_POLICY[name]).toEqual({
      access: 'read',
      capability: 'documentation.read',
    })
  }
})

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
