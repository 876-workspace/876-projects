import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { z } from 'zod'
import {
  type DocsGapsResponse,
  type DocsPageDetail,
} from '@876/projects/contracts'
import { DOCS_TOOL_TEXT } from './docs-tool-text.js'
import { registerDocsReferenceTools } from './docs-reference-tools.js'
import { policyPreview } from './tool-authorization.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import {
  docsContentHash,
  docsPathHash,
  docsManifestFiles,
  docsUnitsBatchId,
  formatDocsCheck,
  formatDocsWrite,
  registerDocsUnitTools,
} from './docs-unit-tools.js'
import { config, createClient } from './handlers.test-fixtures.js'
const dirs: string[] = []
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(
    dirs.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  )
})
async function directory() {
  const dir = await mkdtemp(join(tmpdir(), 'docs-units-'))
  dirs.push(dir)
  return dir
}
function registry() {
  type Handler = (args: {
    project?: string
    projectId?: string
    entity?: string
    limit?: number
    startingAfter?: string
    paths?: string[]
    units?: unknown[]
    pageIds?: string[]
    confirm?: boolean
    ref?: string
    section?: string
  }) => Promise<{
    isError?: boolean
    content: { text: string }[]
    structuredContent?: unknown
  }>
  const tools = new Map<
    string,
    {
      definition: {
        inputSchema: z.ZodType
        description: string
        annotations?: {
          readOnlyHint?: boolean
          destructiveHint?: boolean
          idempotentHint?: boolean
          openWorldHint?: boolean
        }
      }
      handler: Handler
    }
  >()
  const server = {
    registerTool: (
      name: string,
      definition: {
        inputSchema: z.ZodType
        description: string
        annotations?: {
          readOnlyHint?: boolean
          destructiveHint?: boolean
          idempotentHint?: boolean
          openWorldHint?: boolean
        }
      },
      handler: Handler
    ) => tools.set(name, { definition, handler }),
  } as unknown as McpServer
  return { server, tools }
}

const gapsData: DocsGapsResponse = {
  depth: 'standard',
  totals: { missing: 1, stub: 0, stale: 0, incomplete: 1, ok: 4 },
  gaps: [
    {
      entityId: 'entity',
      entityKey: 'api',
      entityName: 'Projects API',
      kind: 'module',
      unitKey: null,
      suggestedUnitKey: 'module:api/server',
      state: 'missing',
      reason: 'Publish a module page covering this code.',
      missingFields: [],
      paths: ['api/server.ts', 'api/index.ts'],
      rule: 'module',
    },
    {
      entityId: 'entity',
      entityKey: 'api',
      entityName: 'Projects API',
      kind: 'endpoint',
      unitKey: 'endpoint:api/users',
      suggestedUnitKey: 'endpoint:api/users',
      state: 'incomplete',
      reason: 'Missing required fields: auth, permissions.',
      missingFields: ['auth', 'permissions'],
      paths: ['api/users.routes.ts'],
      rule: 'endpoint',
    },
  ],
  unbound: [{ entityId: 'unbound', entityKey: 'unbound-api' }],
  templates: { module: 'MODULE TEMPLATE', endpoint: 'ENDPOINT TEMPLATE' },
  hasMore: true,
  nextCursor: 'cursor',
}

it('registers docs_gap.list with the exact guidance, read policy and bounded input', () => {
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)
  const definition = tools.get('docs_gap.list')!.definition
  expect(definition.description).toBe(DOCS_TOOL_TEXT.docsGaps.description)
  expect(definition.description).toBe(
    "List the documentation that is missing for one Software Entity and what is under it, or for a whole Project, at the organization's depth. For each page: its kind, its state (missing, stub, stale or incomplete), the fields still required, the compact template and the source paths it is bound to. Also returns totals by state. Read-only. Use it to plan a documentation Run and to report coverage."
  )
  const input = definition.inputSchema as z.ZodObject
  expect(
    Object.fromEntries(
      Object.entries(input.shape).map(([key, value]) => [
        key,
        (value as z.ZodType).description,
      ])
    )
  ).toEqual({
    projectId: 'Project ID or key.',
    entity: 'Entity ID or key. Omit for the whole Project.',
    limit: 'Page size, up to 50.',
    startingAfter: 'Pagination cursor from a previous page.',
  })
  expect(definition.annotations?.readOnlyHint).toBe(true)
  expect(MCP_TOOL_POLICY['docs_gap.list']).toEqual({
    access: 'read',
    capability: 'documentation.read',
  })
  expect(input.safeParse({ projectId: 'project', limit: 50 }).success).toBe(
    true
  )
  for (const args of [
    { projectId: 'project', limit: 51 },
    { projectId: 'project', limit: 0 },
    { projectId: 'project', limit: 1.5 },
    {},
  ])
    expect(input.safeParse(args).success).toBe(false)
})

it('reads gaps without write scope and formats gaps, missing fields, unbound entities and pagination exactly', async () => {
  const { client } = createClient()
  const gaps = vi
    .spyOn(client.docs, 'gaps')
    .mockResolvedValue({ data: gapsData, error: null })
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, {
    ...config,
    scopes: ['projects:read'],
  })
  const response = await tools.get('docs_gap.list')!.handler({
    projectId: 'project',
    entity: 'api',
    limit: 2,
    startingAfter: 'before',
  })
  expect(gaps).toHaveBeenCalledExactlyOnceWith(
    config.organizationId,
    'project',
    { entity: 'api', limit: 2, startingAfter: 'before' }
  )
  expect(response.isError).not.toBe(true)
  expect(response.content[0].text).toBe(
    [
      'Depth: standard. 1 missing, 0 stubs, 0 stale, 1 incomplete, 4 complete.',
      'missing module module:api/server — api (Projects API) — Publish a module page covering this code. [api/server.ts, api/index.ts]',
      'incomplete endpoint endpoint:api/users — api (Projects API) — Missing required fields: auth, permissions. [api/users.routes.ts]',
      '  missing fields: auth, permissions',
      'Not bound to source: unbound-api',
      'Templates:',
      'module: MODULE TEMPLATE',
      'endpoint: ENDPOINT TEMPLATE',
      'More: call again with startingAfter "cursor".',
    ].join('\n')
  )
  expect(response).toMatchObject({ structuredContent: gapsData })
})

it('returns just the totals for a complete project without templates or pagination', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs, 'gaps').mockResolvedValue({
    data: {
      ...gapsData,
      totals: { missing: 0, stub: 0, stale: 0, incomplete: 0, ok: 7 },
      gaps: [],
      unbound: [],
      templates: {},
      hasMore: false,
      nextCursor: null,
    },
    error: null,
  })
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)
  const response = await tools
    .get('docs_gap.list')!
    .handler({ projectId: 'project' })
  expect(response.content[0].text).toBe(
    'Depth: standard. 0 missing, 0 stubs, 0 stale, 0 incomplete, 7 complete.'
  )
})

it('returns API errors without formatting them as gaps', async () => {
  const { client } = createClient()
  vi.spyOn(client.docs, 'gaps').mockResolvedValue({
    data: null,
    error: { code: 'projects/project-not-found', message: 'fixture failure' },
  })
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)
  const response = await tools
    .get('docs_gap.list')!
    .handler({ projectId: 'missing' })
  expect(response.isError).toBe(true)
  expect(response.content[0].text).toContain('projects/project-not-found')
})

it('prevents a worker from reading gaps outside its project grant', async () => {
  const { client } = createClient()
  const gaps = vi.spyOn(client.docs, 'gaps')
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, {
    ...config,
    principal: {
      role: 'worker',
      grant: { projectId: 'assigned-project', executionId: 'exec_own' },
      capabilities: null,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
    scopes: ['projects:read'],
  })
  const response = await tools
    .get('docs_gap.list')!
    .handler({ projectId: 'other-project' })
  expect(response.isError).toBe(true)
  expect(gaps).not.toHaveBeenCalled()
})
it('hashes local content and canonicalizes batch payloads', () => {
  expect(docsContentHash('hello')).toBe('2cf24dba5fb0a30e')
  expect(docsUnitsBatchId({ a: 1, b: 2 })).toBe(
    docsUnitsBatchId({ b: 2, a: 1 })
  )
  expect(docsUnitsBatchId({ a: 1 })).not.toBe(docsUnitsBatchId({ a: 2 }))
})
it('reads only manifest names, skips generated directories and symlinks, and stops after depth three', async () => {
  const dir = await directory()
  for (const path of [
    'apps/web',
    'node_modules/dep',
    '.git',
    'dist',
    'build',
    'vendor',
    'target',
    'a/b/c/d',
  ])
    await mkdir(join(dir, path), { recursive: true })
  for (const path of [
    'package.json',
    'apps/web/package.json',
    'node_modules/dep/package.json',
    '.git/package.json',
    'dist/package.json',
    'build/package.json',
    'vendor/package.json',
    'target/package.json',
    'a/b/c/package.json',
    'a/b/c/d/package.json',
  ])
    await writeFile(join(dir, path), '{}')
  await writeFile(
    join(dir, 'apps/web/source.ts'),
    'throw new Error("source bodies are not manifests")'
  )
  await symlink(join(dir, 'apps'), join(dir, 'linked'))
  expect((await docsManifestFiles(dir)).map((f) => f.path)).toEqual([
    'a/b/c/package.json',
    'apps/web/package.json',
    'package.json',
  ])
})
it('checks hashes, classifies only when server profile is absent, and emits compact output', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'package.json'), '{"dependencies":{"next":"1"}}')
  await writeFile(join(dir, 'file.ts'), 'hello')
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  const profile = {
    containers: [],
    classifiedAt: '2026-10-24T00:00:00Z',
    detectorVersion: '2',
  }
  const state = {
    depth: 'standard' as const,
    gate: 'off' as const,
    profile: null,
    repoWrites: false,
    covered: [],
    missing: [],
    templates: {},
    owners: [],
    requirements: [],
    rejected: [],
    decisions: [],
    staleFromDecisions: [],
    releaseNotices: [],
    affectedEntities: [],
    requiredChanges: [],
    unrelatedGaps: { count: 0, items: [] },
    completionBlocked: false,
  }
  const check = vi
    .spyOn(client.docs, 'checkUnits')
    .mockResolvedValueOnce({ data: state, error: null })
    .mockResolvedValue({ data: { ...state, profile }, error: null })
  registerDocsUnitTools(server, client, config)
  const handler = tools.get('docs.check')!.handler
  const result = await handler({ project: 'prj_1', paths: ['file.ts'] })
  expect(check.mock.calls[0]?.[2]).toEqual({
    paths: [{ path: 'file.ts', hash: '2cf24dba5fb0a30e' }],
  })
  expect(check.mock.calls[1]?.[2].profile?.containers[0]?.type).toBe('web-app')
  expect(result.content[0].text.split('\n')[0]).toBe(
    'Depth: standard. Gate: off.'
  )
  expect(result.content[0].text).toContain('repoWrites=false')
  expect(result.content[0].text).toContain('contract 0 open')
  await handler({ project: 'prj_1', paths: ['file.ts'] })
  expect(check).toHaveBeenCalledTimes(3)
})
it('publishes stable batches and rejects more than eight units at the tool boundary', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'thing.ts'), 'worker checkout')
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  const write = vi.spyOn(client.docs, 'writeUnits').mockResolvedValue({
    data: { published: [], errors: [], replayed: true },
    error: null,
  })
  registerDocsUnitTools(server, client, config)
  const unit = {
    unitKey: 'module:./thing',
    kind: 'module',
    title: 'Thing',
    summary: 'A thing',
    fields: {},
    sections: [{ heading: 'Purpose', markdown: 'Does a thing.' }],
    sources: [{ path: 'thing.ts' }],
    confidence: 'observed',
  }
  const tool = tools.get('docs.write')!
  expect(
    tool.definition.inputSchema.safeParse({
      project: 'prj_1',
      units: Array(9).fill(unit),
    }).success
  ).toBe(false)
  const published = await tool.handler({ project: 'prj_1', units: [unit] })
  expect(published.content[0].text).toContain('Published 0 pages.')
  await tool.handler({ project: 'prj_1', units: [unit] })
  expect(write.mock.calls[0]?.[2].units[0]?.sources[0]?.hash).toBe(
    docsContentHash('worker checkout')
  )
  expect(write.mock.calls[0]?.[2].batchId).toBe(
    write.mock.calls[1]?.[2].batchId
  )
  write.mockResolvedValueOnce({
    data: {
      published: [
        {
          unitKey: unit.unitKey,
          pageId: 'page',
          revisionId: 'rev_pending',
          status: 'awaiting-approval',
          missingFields: [],
          findings: [],
        },
      ],
      errors: [],
      replayed: false,
    },
    error: null,
  })
  const pending = await tool.handler({ project: 'prj_1', units: [unit] })
  expect(pending.content[0].text).toContain(
    'Saved 1 pages for approval. Readers see them after someone who maintains Docs approves them in Maintain.'
  )
  expect(pending.content[0].text).toContain(
    'awaiting-approval (page page, revision rev_pending)'
  )
  write.mockResolvedValueOnce({
    data: { published: [], errors: [], replayed: false, approvalEnabled: true },
    error: null,
  })
  const empty = await tool.handler({ project: 'prj_1', units: [unit] })
  expect(empty.content[0].text).toContain('Saved 0 pages for approval.')
})
it('hashes env examples locally and rejects workspace escapes', async () => {
  const dir = await directory()
  await writeFile(join(dir, '.env.example'), 'TOKEN=placeholder')
  expect(await docsPathHash(dir, '.env.example')).toBe(
    docsContentHash('TOKEN=placeholder')
  )
  await expect(docsPathHash(dir, '../escape')).rejects.toThrow()
})
it('returns a typed, actionable error for an unreadable workspace path', async () => {
  const dir = await directory()
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)
  const result = await tools
    .get('docs.check')!
    .handler({ project: 'prj_1', paths: ['missing.ts'] })
  expect(result.isError).toBe(true)
  expect(result.content[0].text).toContain('projects/invalid-request')
  expect(result.content[0].text).toContain('missing.ts')
})

it('passes noImpact and the explicit run, and renders open requirements compactly', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'file.ts'), 'hello')
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  const profile = {
    containers: [],
    classifiedAt: '2026-10-24T00:00:00Z',
    detectorVersion: '2',
  }
  const req = (id: string, status: string, tier: string) => ({
    id,
    rule: 'r',
    tier,
    kind: 'endpoint',
    label: `Label ${id}`,
    requires: `Requires ${id}`,
    paths: ['file.ts'],
    suggestedUnitKey: 'endpoint:api/thing',
    entityKey: null,
    status,
  })
  const check = vi.spyOn(client.docs, 'checkUnits').mockResolvedValue({
    data: {
      profile,
      repoWrites: false,
      covered: [],
      missing: [],
      templates: { endpoint: 'TEMPLATE-ENDPOINT', module: 'TEMPLATE-MODULE' },
      owners: [],
      requirements: [
        req('a', 'open', 'contract'),
        req('b', 'satisfied', 'behaviour'),
        req('c', 'no-impact', 'informational'),
      ],
      rejected: [{ path: 'x.ts', message: 'Reason too generic' }],
      decisions: [],
      staleFromDecisions: [],
    },
    error: null,
  } as never)
  registerDocsUnitTools(server, client, config)
  const result = await tools.get('docs.check')!.handler({
    project: 'prj_1',
    paths: ['file.ts'],
    noImpact: [{ path: 'file.ts', reason: 'Internal rename only' }],
    run: 'run_9',
  } as never)
  expect(check.mock.calls[0]?.[2].runId).toBe('run_9')
  expect(check.mock.calls[0]?.[2].noImpact).toHaveLength(1)
  const text = result.content[0].text
  expect(text).toContain('contract 1 open')
  expect(text).toContain('1 satisfied, 1 no-impact')
  expect(text).toContain('[contract] Label a → endpoint:api/thing (file.ts)')
  expect(text).toContain('Requires a')
  expect(text).not.toContain('Label b')
  expect(text).toContain('rejected x.ts: Reason too generic')
  expect(text).toContain('TEMPLATE-ENDPOINT')
  expect(text).not.toContain('TEMPLATE-MODULE')
})

it('formats governing decisions and stale pages according to §13', () => {
  const profile = {
    containers: [],
    classifiedAt: '2026-10-24T00:00:00Z',
    detectorVersion: '2',
  }
  const data = {
    profile,
    repoWrites: false,
    covered: [],
    missing: [],
    templates: {},
    owners: [],
    requirements: [],
    rejected: [],
    decisions: [
      {
        path: 'src/server.ts',
        decisions: [
          {
            id: 'dec_1',
            displayId: 'D03',
            planKey: 'P01',
            title: 'Use TypeScript strict mode',
            status: 'accepted',
          },
        ],
      },
    ],
    staleFromDecisions: [
      {
        pageId: 'page_456',
        title: 'Coding Guidelines',
        decisionIds: ['dec_1'],
        labels: ['P01/D03 Use TypeScript strict mode [superseded]'],
      },
    ],
  }
  const text = formatDocsCheck({
    ...data,
    depth: 'extensive',
    gate: 'contracts',
  })
  expect(text.split('\n')[0]).toBe('Depth: extensive. Gate: contracts.')
  expect(text).toContain(
    'Decisions for src/server.ts: P01/D03 Use TypeScript strict mode [accepted]'
  )
  expect(text).toContain(
    'Possibly stale because a Decision changed: Coding Guidelines (page_456). Review it against P01/D03 Use TypeScript strict mode [superseded].'
  )
  const publication = formatDocsCheck({
    ...data,
    covered: [
      {
        path: 'src/server.ts',
        units: [
          {
            unitKey: 'module:./server',
            kind: 'module',
            title: 'Server',
            status: 'draft',
            stale: false,
            pageId: 'page_1',
            publishedRevisionId: 'rev_1',
            pendingRevisionId: 'rev_2',
          },
        ],
      },
    ],
  })
  expect(publication).toContain(
    'awaiting approval (revision rev_2; someone who maintains Docs approves in Maintain)'
  )
})

const finding = (
  unitKey: string,
  ruleId: 'DW-03' | 'DW-04' | 'DW-05' | 'DW-06e' | 'DW-10',
  severity: 'error' | 'warning',
  section: string
) => ({
  unitKey,
  ruleId,
  section,
  severity,
  match: section,
  message: `${ruleId} message.`,
  fixHint: `${ruleId} fix.`,
})

it('formats findings under each unit, errors first, with the escalation line, and incomplete requirements in docs.check', () => {
  const writeText = formatDocsWrite({
    depth: 'standard',
    replayed: false,
    errors: [
      {
        unitKey: 'endpoint:apps/api/fleet',
        code: 'projects/invalid-request',
        message: 'The page failed the documentation checks and was not stored.',
        httpStatus: 400,
        findings: [
          finding('endpoint:apps/api/fleet', 'DW-05', 'warning', 'Returns'),
          finding('endpoint:apps/api/fleet', 'DW-06e', 'error', 'title'),
        ],
        escalation:
          'This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.',
      },
    ],
    published: [
      {
        unitKey: 'endpoint:apps/api/users',
        pageId: 'page_1',
        revisionId: 'rev_1',
        status: 'published',
        missingFields: ['auth', 'permissions'],
        findings: [
          finding('endpoint:apps/api/users', 'DW-03', 'warning', 'fields'),
          finding('endpoint:apps/api/users', 'DW-04', 'warning', 'Parameters'),
        ],
      },
      {
        unitKey: 'quickstart:apps/api/getting-started',
        pageId: 'page_2',
        revisionId: 'rev_2',
        status: 'published',
        missingFields: [],
        findings: [],
      },
    ],
  })
  expect(writeText.split('\n')).toEqual([
    'Published 2 pages.',
    'endpoint:apps/api/users published (page page_1, revision rev_1)',
    'quickstart:apps/api/getting-started published (page page_2, revision rev_2)',
    'endpoint:apps/api/fleet: projects/invalid-request — The page failed the documentation checks and was not stored.',
    '  error DW-06e title: DW-06e message. Fix: DW-06e fix.',
    '  warning DW-05 Returns: DW-05 message. Fix: DW-05 fix.',
    'This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.',
    'endpoint:apps/api/users: missing fields required at depth standard: auth, permissions. The requirement stays open until they are filled.',
    'endpoint:apps/api/users:',
    '  warning DW-04 Parameters: DW-04 message. Fix: DW-04 fix.',
  ])

  const checkText = formatDocsCheck({
    depth: 'standard',
    gate: 'off',
    profile: null,
    repoWrites: false,
    covered: [],
    missing: [],
    templates: {},
    owners: [],
    requirements: [
      {
        id: 'feature-issue:feature:apps/api/checkout',
        rule: 'feature-issue',
        tier: 'behaviour',
        kind: 'feature',
        label: 'Feature delivered',
        requires: 'Publish or update the feature page.',
        paths: ['apps/api/src/checkout.ts'],
        suggestedUnitKey: 'feature:apps/api/checkout',
        entityKey: 'checkout',
        status: 'open',
        state: 'incomplete',
        missingFields: ['behaviour', 'limits'],
      },
    ],
    rejected: [],
    decisions: [],
    staleFromDecisions: [],
    releaseNotices: [],
  })
  expect(checkText).toContain(
    '[behaviour] Feature delivered (incomplete: missing behaviour, limits) → feature:apps/api/checkout (apps/api/src/checkout.ts)'
  )
})

const requirementLine =
  'Docs: 1 pages required at depth standard. Next: docs.check with your changed paths.'
function runContext(reason: string | undefined) {
  return {
    data: {
      trackingHealth: {
        requirements: [
          {
            kind: 'documentation',
            state: reason ? 'missing' : 'not-required',
            ...(reason ? { reason } : {}),
          },
        ],
      },
    },
    error: null,
  } as never
}
const checkState = {
  depth: 'standard',
  gate: 'off',
  profile: null,
  repoWrites: false,
  covered: [],
  missing: [],
  templates: {},
  owners: [],
  requirements: [],
  rejected: [],
  decisions: [],
  staleFromDecisions: [],
}
it('ends docs.check with the Documentation requirement line when the Run has one, and with nothing when the module is off', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'file.ts'), 'hello')
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  vi.spyOn(client.docs, 'checkUnits').mockResolvedValue({
    data: { ...checkState, profile: { containers: [] } } as never,
    error: null,
  })
  const context = vi
    .spyOn(client.delivery.runs, 'context')
    .mockResolvedValueOnce(runContext(requirementLine))
    .mockResolvedValueOnce(runContext(undefined))
  registerDocsUnitTools(server, client, config)
  const handler = tools.get('docs.check')!.handler as (
    args: unknown
  ) => Promise<{ content: { text: string }[] }>
  const open = await handler({
    project: 'prj_1',
    paths: ['file.ts'],
    run: 'run_1',
  })
  expect(context).toHaveBeenCalledWith(config.organizationId, 'run_1')
  expect(open.content[0].text.endsWith(`\n${requirementLine}`)).toBe(true)
  const off = await handler({
    project: 'prj_1',
    paths: ['file.ts'],
    run: 'run_1',
  })
  expect(off.content[0].text).not.toContain('Docs:')
})
it('records the Execution on docs.write and ends with the requirement line', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'thing.ts'), 'worker checkout')
  vi.stubEnv('INIT_CWD', dir)
  vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_1')
  vi.stubEnv('PROJECTS_RUN_ID', 'run_1')
  const { client } = createClient()
  const { server, tools } = registry()
  const write = vi.spyOn(client.docs, 'writeUnits').mockResolvedValue({
    data: { published: [], errors: [], replayed: false },
    error: null,
  })
  vi.spyOn(client.delivery.runs, 'context').mockResolvedValue(
    runContext(requirementLine)
  )
  registerDocsUnitTools(server, client, config)
  const result = await tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [
      {
        unitKey: 'module:./thing',
        kind: 'module',
        title: 'Thing',
        summary: 'A thing',
        fields: {},
        sections: [{ heading: 'Purpose', markdown: 'Does a thing.' }],
        sources: [{ path: 'thing.ts' }],
        confidence: 'observed',
      },
    ],
  })
  expect(write.mock.calls[0]?.[2].executionId).toBe('agex_1')
  expect(result.content[0].text.endsWith(`\n${requirementLine}`)).toBe(true)
})

function docsPageDetail(bodyMarkdown: string): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    placement: null,
    page: {
      object: 'projects.docs-page',
      id: 'dpg_1',
      tenantId: 'tnt_123',
      projectId: 'prj_1',
      key: 'guides/subscriptions',
      title: 'Subscriptions',
      summary: null,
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
    },
    sections: [
      {
        object: 'projects.docs-section',
        id: 'dsc_overview',
        tenantId: 'tnt_123',
        projectId: 'prj_1',
        pageId: 'dpg_1',
        key: 'overview',
        title: 'Overview',
        order: 0,
        owner: 'authored',
        bodyMarkdown,
        sourceFingerprint: null,
        verifiedRevision: null,
        verifiedAt: null,
        visibility: 'internal',
        version: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    parents: [],
  }
}

it('warns in docs.write when a page changed after the caller read it, without refusing the write', async () => {
  const dir = await directory()
  await writeFile(join(dir, 'thing.ts'), 'worker checkout')
  vi.stubEnv('INIT_CWD', dir)
  vi.stubEnv('PROJECTS_RUN_ID', 'run_1')
  const { client } = createClient()
  const { server, tools } = registry()
  const page = vi.spyOn(client.docs, 'page').mockResolvedValue({
    data: docsPageDetail('Before.'),
    error: null,
  })
  const write = vi.spyOn(client.docs, 'writeUnits').mockResolvedValue({
    data: { published: [], errors: [], replayed: false },
    error: null,
  })
  vi.spyOn(client.delivery.runs, 'context').mockResolvedValue(
    runContext(requirementLine)
  )
  registerDocsReferenceTools(server, client, config)
  registerDocsUnitTools(server, client, config)

  const read = await tools.get('docs_page.get')!.handler({
    project: 'prj_1',
    ref: 'guides/subscriptions',
  })
  expect(read.isError).not.toBe(true)

  page.mockResolvedValue({ data: docsPageDetail('After.'), error: null })
  const args = {
    project: 'prj_1',
    units: [
      {
        unitKey: 'concept:guides/subscriptions',
        kind: 'concept',
        title: 'Subscriptions',
        summary: 'How subscriptions work.',
        fields: {},
        sections: [{ heading: 'Overview', markdown: 'After.' }],
        sources: [{ path: 'thing.ts' }],
        confidence: 'observed',
      },
    ],
  }
  const warned = await tools.get('docs.write')!.handler(args)
  expect(warned.isError).not.toBe(true)
  expect(warned.content[0]!.text).toContain(
    'Warning: Docs page prj_1/guides/subscriptions changed since you last read it. Read it again with docs_page.get before relying on its text.'
  )
  expect(warned.content[0]!.text.endsWith(`\n${requirementLine}`)).toBe(true)
  expect(write).toHaveBeenCalledTimes(1)

  const reread = await tools.get('docs_page.get')!.handler({
    project: 'prj_1',
    ref: 'guides/subscriptions',
  })
  expect(reread.isError).not.toBe(true)
  const current = await tools.get('docs.write')!.handler(args)
  expect(current.isError).not.toBe(true)
  expect(current.content[0]!.text).not.toContain('Warning: Docs page')
  expect(current.content[0]!.text.endsWith(`\n${requirementLine}`)).toBe(true)
})

it('appends release changeset notices in formatDocsCheck (I41)', () => {
  const msg =
    'Release note missing: you changed @876/billing (2 files) without a changeset. Add one with `pnpm changeset`, or call change_entry.create. Skip this for tests, docs or refactors with no visible effect.'
  const text = formatDocsCheck({
    ...checkState,
    depth: 'standard' as const,
    gate: 'off' as const,
    releaseNotices: [
      {
        releaseUnitId: 'runit_1',
        unit: '@876/billing',
        fileCount: 2,
        required: false,
        message: msg,
      },
    ],
  })
  expect(text).toContain(msg)
})

it('prints the shared checklist once across the templates in docs.check', () => {
  const checklist = 'Before you call docs.write, check each page:\n1. A rule.'
  const requirement = (kind: 'feature' | 'endpoint') => ({
    id: `r:${kind}`,
    rule: 'r',
    tier: 'behaviour' as const,
    kind,
    label: kind,
    requires: 'Publish it.',
    paths: ['a.ts'],
    suggestedUnitKey: `${kind}:apps/a`,
    entityKey: null,
    status: 'open' as const,
  })
  const text = formatDocsCheck({
    ...checkState,
    templates: {
      feature: `FEATURE SHAPE\n\n${checklist}\n\nfeature fields`,
      endpoint: `ENDPOINT SHAPE\n\n${checklist}\n\nendpoint fields`,
    },
    requirements: [requirement('feature'), requirement('endpoint')],
  } as never)
  expect(text.split('Before you call docs.write').length).toBe(2)
  expect(text).toContain('ENDPOINT SHAPE')
  expect(text).toContain('endpoint fields')
})

it('registers docs.archive, docs.restore and docs.delete with matching policy, annotations and bounds', () => {
  const { client } = createClient()
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)

  for (const [name, textKey, destructive, idempotent] of [
    ['docs.archive', 'docsArchive', false, true],
    ['docs.restore', 'docsRestore', false, true],
    ['docs.delete', 'docsDelete', true, false],
  ] as const) {
    const def = tools.get(name)!.definition
    expect(def.description).toBe(DOCS_TOOL_TEXT[textKey].description)
    expect(def.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: destructive,
      idempotentHint: idempotent,
      openWorldHint: false,
    })
    expect(MCP_TOOL_POLICY[name]).toEqual({
      access: 'write',
      capability: 'documentation.manage',
      resource: 'Project',
    })
  }

  const archiveSchema = tools.get('docs.archive')!.definition.inputSchema
  expect(archiveSchema.safeParse({ pageIds: ['dpg_1'] }).success).toBe(true)
  expect(archiveSchema.safeParse({ pageIds: [] }).success).toBe(false)
  expect(
    archiveSchema.safeParse({
      pageIds: Array.from({ length: 101 }, (_, i) => `dpg_${i}`),
    }).success
  ).toBe(false)

  const deleteSchema = tools.get('docs.delete')!.definition.inputSchema
  expect(deleteSchema.safeParse({ pageIds: ['dpg_1'] }).success).toBe(false)
  expect(
    deleteSchema.safeParse({ pageIds: ['dpg_1'], confirm: false }).success
  ).toBe(false)
  expect(
    deleteSchema.safeParse({ pageIds: ['dpg_1'], confirm: true }).success
  ).toBe(true)
})

it('routes docs.archive, docs.restore and docs.delete through client.docs and refuses unconfirmed delete or unauthorized workers', async () => {
  const { client } = createClient()
  const archiveSpy = vi.spyOn(client.docs, 'archivePages').mockResolvedValue({
    data: { updated: ['dpg_1'], missing: [] },
    error: null,
  })
  const restoreSpy = vi.spyOn(client.docs, 'restorePages').mockResolvedValue({
    data: { updated: ['dpg_1'], missing: ['dpg_2'] },
    error: null,
  })
  const deleteSpy = vi.spyOn(client.docs, 'deletePages').mockResolvedValue({
    data: { updated: ['dpg_1'], missing: [] },
    error: null,
  })

  const { server, tools } = registry()
  registerDocsUnitTools(server, client, config)

  const archived = await tools.get('docs.archive')!.handler({
    project: 'PROJ',
    pageIds: ['dpg_1'],
  })
  expect(archived.isError).not.toBe(true)
  expect(archiveSpy).toHaveBeenCalledWith(config.organizationId, 'PROJ', {
    pageIds: ['dpg_1'],
  })
  expect(archived.content[0]!.text).toBe('Archived 1 page(s); 0 missing.')

  const restored = await tools.get('docs.restore')!.handler({
    project: 'PROJ',
    pageIds: ['dpg_1', 'dpg_2'],
  })
  expect(restored.isError).not.toBe(true)
  expect(restoreSpy).toHaveBeenCalledWith(config.organizationId, 'PROJ', {
    pageIds: ['dpg_1', 'dpg_2'],
  })
  expect(restored.content[0]!.text).toBe('Restored 1 page(s); 1 missing.')

  const unconfirmed = await tools.get('docs.delete')!.handler({
    project: 'PROJ',
    pageIds: ['dpg_1'],
    confirm: false,
  })
  expect(unconfirmed.isError).toBe(true)
  expect(unconfirmed.content[0]!.text).toContain('confirm: true')
  expect(deleteSpy).not.toHaveBeenCalled()

  const deleted = await tools.get('docs.delete')!.handler({
    project: 'PROJ',
    pageIds: ['dpg_1'],
    confirm: true,
  })
  expect(deleted.isError).not.toBe(true)
  expect(deleteSpy).toHaveBeenCalledWith(config.organizationId, 'PROJ', {
    pageIds: ['dpg_1'],
    confirm: true,
  })
  expect(deleted.content[0]!.text).toBe('Deleted 1 page(s); 0 missing.')

  const workerRegistry = registry()
  registerDocsUnitTools(workerRegistry.server, client, {
    ...config,
    principal: {
      role: 'worker',
      grant: { projectId: 'PROJ', executionId: 'exec_1' },
      capabilities: null,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  })
  archiveSpy.mockClear()
  const denied = await workerRegistry.tools.get('docs.archive')!.handler({
    project: 'PROJ',
    pageIds: ['dpg_1'],
  })
  expect(denied.isError).toBe(true)
  expect(archiveSpy).not.toHaveBeenCalled()
})

const documentationWorkerGrants = [
  ['scopes docs.write with default worker capabilities', null],
  [
    'scopes docs.write with an explicit documentation.propose grant',
    ['documentation.read', 'documentation.propose'],
  ],
  [
    'scopes docs.write with an explicit documentation.manage grant',
    ['documentation.read', 'documentation.manage'],
  ],
] as const

it.each(documentationWorkerGrants)('%s', async (_title, capabilities) => {
  const dir = await directory()
  await mkdir(join(dir, 'apps/api/docs'), { recursive: true })
  await mkdir(join(dir, 'apps/api/billing'), { recursive: true })
  await writeFile(join(dir, 'apps/api/docs/guide.ts'), 'export const a = 1')
  await writeFile(join(dir, 'apps/api/docs/secret.ts'), 'export const s = 2')
  await writeFile(join(dir, 'apps/api/billing/inv.ts'), 'export const b = 3')
  vi.stubEnv('INIT_CWD', dir)

  const { client } = createClient()
  const writeSpy = vi.spyOn(client.docs, 'writeUnits').mockResolvedValue({
    data: {
      published: [
        {
          unitKey: 'concept:apps/api/guide',
          pageId: 'dpg_1',
          revisionId: 'rev_1',
          status: 'published',
          missingFields: [],
          findings: [],
        },
      ],
      errors: [],
      replayed: false,
      approvalEnabled: false,
      depth: 'standard',
    },
    error: null,
  })
  vi.spyOn(client.agentSessions, 'retrieveStatus').mockResolvedValue({
    data: { runId: 'run_1' } as never,
    error: null,
  })

  const docWorkerConfig = {
    ...config,
    principal: {
      role: 'worker' as const,
      briefKind: 'documentation',
      briefScopePaths: ['apps/api/docs/**'],
      briefForbiddenPaths: ['apps/api/docs/secret.ts'],
      grant: { projectId: 'prj_1', runId: 'run_1', executionId: 'exec_doc' },
      capabilities: capabilities ? [...capabilities] : null,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  }
  const { server, tools } = registry()
  registerDocsUnitTools(server, client, docWorkerConfig)
  expect(policyPreview('docs.write', docWorkerConfig).allowed).toBe(true)

  const makeUnit = (path: string) => ({
    unitKey: 'concept:apps/api/guide',
    kind: 'concept' as const,
    title: 'How guide works',
    summary: 'Explains the guide.',
    fields: {},
    sections: [{ heading: 'Overview', markdown: 'Guide details.' }],
    sources: [{ path }],
    confidence: 'observed' as const,
  })

  // In-scope write succeeds.
  const ok = await tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/docs/guide.ts')],
  })
  expect(ok.isError).not.toBe(true)
  expect(writeSpy).toHaveBeenCalledTimes(1)

  // Out-of-scope path denied.
  writeSpy.mockClear()
  const outsidePath = await tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/billing/inv.ts')],
  })
  expect(outsidePath.isError).toBe(true)
  expect(outsidePath.content[0]!.text).toContain("outside the Brief's scope")
  expect(writeSpy).not.toHaveBeenCalled()

  // Forbidden path denied.
  const forbiddenPath = await tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/docs/secret.ts')],
  })
  expect(forbiddenPath.isError).toBe(true)
  expect(writeSpy).not.toHaveBeenCalled()

  // Different project denied.
  vi.spyOn(client.projects, 'retrieve').mockResolvedValue({
    data: { id: 'prj_other' } as never,
    error: null,
  })
  const wrongProject = await tools.get('docs.write')!.handler({
    project: 'OTHER',
    units: [makeUnit('apps/api/docs/guide.ts')],
  })
  expect(wrongProject.isError).toBe(true)
  expect(writeSpy).not.toHaveBeenCalled()

  // An implementation worker writes docs too (D09); its scopePaths still apply.
  const implRegistry = registry()
  registerDocsUnitTools(implRegistry.server, client, {
    ...config,
    principal: {
      role: 'worker',
      briefKind: 'implementation',
      briefScopePaths: ['apps/api/docs/**'],
      grant: { projectId: 'prj_1', runId: 'run_1', executionId: 'exec_impl' },
      capabilities: null,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  })
  writeSpy.mockClear()
  const implAllowed = await implRegistry.tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/docs/guide.ts')],
  })
  expect(implAllowed.isError).not.toBe(true)
  expect(writeSpy).toHaveBeenCalledTimes(1)
  writeSpy.mockClear()
  const implOutside = await implRegistry.tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/billing/inv.ts')],
  })
  expect(implOutside.isError).toBe(true)
  expect(writeSpy).not.toHaveBeenCalled()

  // An implementation Brief without scopePaths accepts any repository path.
  const unscopedRegistry = registry()
  registerDocsUnitTools(unscopedRegistry.server, client, {
    ...config,
    principal: {
      role: 'worker',
      briefKind: 'implementation',
      grant: { projectId: 'prj_1', runId: 'run_1', executionId: 'exec_impl' },
      capabilities: null,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  })
  const unscoped = await unscopedRegistry.tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/billing/inv.ts')],
  })
  expect(unscoped.isError).not.toBe(true)
  expect(writeSpy).toHaveBeenCalledTimes(1)

  // A worker whose launcher removed documentation.propose is refused.
  const strippedRegistry = registry()
  registerDocsUnitTools(strippedRegistry.server, client, {
    ...config,
    principal: {
      role: 'worker',
      briefKind: 'implementation',
      grant: { projectId: 'prj_1', runId: 'run_1', executionId: 'exec_impl' },
      capabilities: ['documentation.read'],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    },
  })
  writeSpy.mockClear()
  const stripped = await strippedRegistry.tools.get('docs.write')!.handler({
    project: 'prj_1',
    units: [makeUnit('apps/api/docs/guide.ts')],
  })
  expect(stripped.isError).toBe(true)
  expect(writeSpy).not.toHaveBeenCalled()
})
