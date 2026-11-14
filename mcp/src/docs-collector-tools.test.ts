import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { registerDocsCollectorTools } from './docs-collector-tools.js'
import { DOCS_TOOL_TEXT } from './docs-tool-text.js'
import { config, createClient } from './handlers.test-fixtures.js'

const mocks = vi.hoisted(() => ({ observe: vi.fn() }))
vi.mock('./project-source-observation.js', () => ({
  observeLocalProjectSource: mocks.observe,
}))
const directories: string[] = []
beforeEach(() => {
  vi.clearAllMocks()
  mocks.observe.mockResolvedValue({
    committed: false,
    observation: {
      key: 'repository',
      kind: 'workspace',
      rootPath: null,
      vcs: null,
      worktree: null,
      packageIdentity: null,
      manifests: [],
      trust: 'client-observed',
      observedAt: 1,
    },
  })
})
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true }))
  )
})

function register() {
  const tools = new Map<
    string,
    {
      definition: { inputSchema: z.ZodObject }
      handler: (args: unknown) => Promise<unknown>
    }
  >()
  const server = {
    registerTool: (
      name: string,
      definition: { inputSchema: z.ZodObject },
      handler: (args: unknown) => Promise<unknown>
    ) => {
      tools.set(name, { definition, handler })
    },
  } as unknown as McpServer
  const { client } = createClient()
  registerDocsCollectorTools(server, client, config)
  return { client, tool: tools.get('docs_collect_reference')! }
}

it('exposes statistics with the supplied collector description and retains existing collector values', () => {
  const { tool } = register()
  expect(tool.definition.inputSchema.shape.collector.description).toBe(
    DOCS_TOOL_TEXT.docsCollectReference.statistics
  )
  for (const collector of ['statistics', 'openapi', '876-error-registry'])
    expect(
      tool.definition.inputSchema.parse({
        projectId: 'project',
        path: 'statistics.json',
        collector,
      })
    ).toEqual({
      projectId: 'project',
      path: 'statistics.json',
      collector,
    })
})

it('collects a statistics JSON export through the exposed tool and forwards its structured snapshot', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'statistics-collector-'))
  directories.push(directory)
  const payload = {
    metrics: [
      {
        key: 'paid',
        owner: 'billing',
        category: 'revenue',
        unit: 'count',
        dataScope: 'organization',
        definition: 'Paid invoices.',
        source: 'src/metrics/sales.ts',
      },
    ],
    reports: [],
  }
  await writeFile(join(directory, 'statistics.json'), JSON.stringify(payload))
  const { client, tool } = register()
  const observe = vi.spyOn(client.software, 'observeSource').mockResolvedValue({
    data: {
      object: 'projects.project-source',
      id: 'source',
      projectId: 'project',
      key: 'repository',
      kind: 'workspace',
      providerConnectionId: null,
      rootPath: null,
      vcs: null,
      packageIdentity: null,
      manifests: [],
      trust: 'client-observed',
      observedAt: 1,
    },
    error: null,
  })
  const fingerprint = fingerprintJsonContract(
    'collector-snapshot',
    payload
  ).fingerprint
  const resultData = {
    object: 'projects.docs-collection' as const,
    pageKey: 'metric-paid',
    sectionId: 'fields',
    refreshed: true,
    fingerprint,
    warnings: [],
    pagesCreated: 1,
  }
  const collect = vi
    .spyOn(client.docs, 'collect')
    .mockResolvedValue({ data: resultData, error: null })
  const result = await tool.handler(
    tool.definition.inputSchema.parse({
      projectId: 'project',
      path: 'statistics.json',
      collector: 'statistics',
      directory,
    })
  )
  expect(observe).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'project',
    expect.objectContaining({ key: 'repository' })
  )
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'project',
    {
      entityId: undefined,
      acceptedLocalCommit: undefined,
      snapshot: expect.objectContaining({
        collectorKey: 'statistics',
        sourceId: 'source',
        sourcePath: 'statistics.json',
        payload,
        fingerprint,
        sourceEvidence: expect.objectContaining({
          key: 'repository',
          worktree: { clean: false, scope: null },
        }),
      }),
    }
  )
  expect(result).toMatchObject({ structuredContent: resultData })
})
