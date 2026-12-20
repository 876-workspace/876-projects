import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type {
  DocsPublication,
  DocsPublicationDetail,
} from '@876/projects/contracts'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { registerDocsPublicationTools } from './docs-publication-tools.js'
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
  id: 'dpbk_1',
  projectId: 'prj_1',
  kind: 'api-reference',
  title: '876 Projects API reference',
  slug: 'api-reference',
  description: null,
  subjectEntityId: null,
  visibility: 'internal',
  profile: 'stripe',
  position: 4,
  pageCount: 2,
  createdAt: 1,
  updatedAt: 1,
}

afterEach(() => vi.unstubAllEnvs())

it('registers read-only publication tools behind documentation.read', () => {
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsPublicationTools(server, client, config)
  expect([...tools.keys()]).toEqual([
    'docs_publication.list',
    'docs_publication.get',
  ])
  for (const name of tools.keys()) {
    expect(tools.get(name)!.definition.annotations?.readOnlyHint).toBe(true)
    expect(MCP_TOOL_POLICY[name]).toEqual({
      access: 'read',
      capability: 'documentation.read',
    })
  }
})

it('lists the publications of a project', async () => {
  const { client } = createClient()
  const list = vi.spyOn(client.docs.publications, 'list').mockResolvedValue({
    data: { object: 'list', data: [publication], missing: [] },
    error: null,
  })
  const { server, tools } = registry()
  registerDocsPublicationTools(server, client, config)
  const response = await tools.get('docs_publication.list')!.handler({
    project: 'PROJ',
  })
  expect(list).toHaveBeenCalledExactlyOnceWith(config.organizationId, 'PROJ')
  expect(response.isError).not.toBe(true)
  expect(response.content[0]!.text).toBe(
    '1 publications:\napi-reference (api-reference): 876 Projects API reference, 2 pages'
  )
})

it('reads one publication with its page tree', async () => {
  const { client } = createClient()
  const detail: DocsPublicationDetail = {
    ...publication,
    pages: [
      {
        id: 'dpg_1',
        key: 'api',
        title: 'API Reference',
        unitKind: null,
        unitKey: null,
        navigationOrder: 0,
        children: [
          {
            id: 'dpg_2',
            key: 'api/users',
            title: 'Users',
            unitKind: 'endpoint',
            unitKey: 'endpoint:apps/api/users',
            navigationOrder: null,
            children: [],
          },
        ],
      },
    ],
  }
  const retrieve = vi
    .spyOn(client.docs.publications, 'retrieve')
    .mockResolvedValue({ data: detail, error: null })
  const { server, tools } = registry()
  registerDocsPublicationTools(server, client, config)
  vi.stubEnv('PROJECTS_PROJECT_ID', 'prj_1')
  const response = await tools.get('docs_publication.get')!.handler({
    publication: 'api-reference',
  })
  expect(retrieve).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'prj_1',
    'api-reference'
  )
  expect(response.content[0]!.text).toBe(
    [
      '876 Projects API reference (api-reference, slug api-reference): 2 pages.',
      '- API Reference (api)',
      '  - Users (endpoint:apps/api/users)',
    ].join('\n')
  )
})

it('refuses a worker without documentation.read', async () => {
  const { client } = createClient()
  const list = vi.spyOn(client.docs.publications, 'list')
  const { server, tools } = registry()
  registerDocsPublicationTools(server, client, {
    ...config,
    principal: {
      role: 'worker',
      grant: { projectId: 'prj_1', executionId: 'exec_1' },
      capabilities: ['issue.read'],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  })
  const response = await tools.get('docs_publication.list')!.handler({
    project: 'prj_1',
  })
  expect(response.isError).toBe(true)
  expect(list).not.toHaveBeenCalled()
})
