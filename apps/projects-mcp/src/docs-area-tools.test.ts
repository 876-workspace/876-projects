import { beforeEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { z } from 'zod'
import {
  docsApplyPatchInputSchema,
  projectSourceSchema,
} from '@876/projects/contracts'
import { registerDocsAreaTools } from './docs-area-tools'
import { registerDocsCollectorTools } from './docs-collector-tools'
import { config, createClient } from './handlers.test-fixtures'

const local = vi.hoisted(() => vi.fn())
vi.mock('./project-source-observation', () => ({
  observeLocalProjectSource: local,
}))
const observation = {
  key: 'workspace',
  kind: 'workspace' as const,
  rootPath: '',
  vcs: null,
  worktree: { clean: false, scope: null },
  packageIdentity: null,
  manifests: [],
  trust: 'client-observed' as const,
  observedAt: 1,
}
const source = projectSourceSchema.parse({
  ...observation,
  object: 'projects.project-source',
  id: 'source',
  projectId: 'project',
  providerConnectionId: null,
})
const context = {
  object: 'projects.docs-area-context' as const,
  topic: 'Late Fees',
  entities: [],
  pages: [],
  warnings: [],
}
const session = {
  id: 'area-session',
  sourceId: 'source',
  source: observation,
  fingerprint: 'prepared',
  topic: 'Late Fees',
  scopeHints: [],
  orientation: false,
  createdAt: 1,
}
type Definition = { inputSchema: z.ZodType }
function registry() {
  const tools = new Map<
    string,
    { definition: Definition; handler: (input: unknown) => Promise<unknown> }
  >()
  const server = {
    registerTool: (
      name: string,
      definition: Definition,
      handler: (input: unknown) => Promise<unknown>
    ) => tools.set(name, { definition, handler }),
  } as unknown as McpServer
  return { server, tools }
}
beforeEach(() => {
  vi.restoreAllMocks()
  local.mockResolvedValue({ observation, committed: false })
})

it('prepare returns the server-issued examination session', async () => {
  const { client } = createClient(),
    { server, tools } = registry()
  vi.spyOn(client.software, 'observeSource').mockResolvedValue({
    data: source,
    error: null,
  })
  const prepare = vi
    .spyOn(client.docs, 'areaPrepare')
    .mockResolvedValue({ data: { context, session }, error: null })
  registerDocsAreaTools(server, client, config)
  const tool = tools.get('docs_document_area')!
  const result = await tool.handler(
    tool.definition.inputSchema.parse({
      projectId: 'project',
      topic: 'Late Fees',
    })
  )
  expect(prepare).toHaveBeenCalledWith(
    config.organizationId,
    'project',
    expect.objectContaining({ sourceId: 'source', topic: 'Late Fees' })
  )
  expect(result).toMatchObject({
    structuredContent: { session: { id: 'area-session' } },
  })
})
it('complete sends one batch instead of applying and publishing individual pages', async () => {
  const { client } = createClient(),
    { server, tools } = registry()
  const apply = vi.spyOn(client.docs, 'apply'),
    publish = vi.spyOn(client.docs, 'publish')
  const batch = vi
    .spyOn(client.docs, 'areaPublish')
    .mockResolvedValue({
      data: {
        batchId: 'batch',
        areaSessionId: 'area-session',
        published: ['guides/late-fees'],
        revisions: ['revision'],
        boundary: 'workspace-observation',
        evidence: { boundary: 'workspace-observation' },
      },
      error: null,
    })
  registerDocsAreaTools(server, client, config)
  const tool = tools.get('docs_document_area')!
  const patch = docsApplyPatchInputSchema.parse({
    operation: 'patch',
    createPage: {
      key: 'guides/late-fees',
      title: 'Late Fees',
      summary: 'Rules and conditions.',
      mode: 'explanation',
      audience: 'developer',
    },
    sections: [
      {
        key: 'purpose',
        title: 'Purpose',
        order: 0,
        owner: 'authored',
        bodyMarkdown:
          'Late fees apply according to configured eligibility rules.',
      },
    ],
    draftedBy: { kind: 'execution', id: 'agent' },
  })
  await tool.handler(
    tool.definition.inputSchema.parse({
      projectId: 'project',
      topic: 'Late Fees',
      stage: 'complete',
      areaSessionId: 'area-session',
      batchId: 'batch',
      patches: [patch],
    })
  )
  expect(batch).toHaveBeenCalledOnce()
  expect(apply).not.toHaveBeenCalled()
  expect(publish).not.toHaveBeenCalled()
})
it('collection excludes annotation batches from its public tool schema', () => {
  const { client } = createClient(),
    { server, tools } = registry()
  registerDocsCollectorTools(server, client, config)
  const input = {
    projectId: 'project',
    path: 'errors.ts',
    collector: '876-error-registry',
    annotations: [],
  }
  expect(
    tools.get('docs_collect_reference')!.definition.inputSchema.safeParse(input)
      .success
  ).toBe(false)
})
