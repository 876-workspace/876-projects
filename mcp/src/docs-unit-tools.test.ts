import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { z } from 'zod'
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
    project: string
    paths?: string[]
    units?: unknown[]
  }) => Promise<{ isError?: boolean; content: { text: string }[] }>
  const tools = new Map<
    string,
    {
      definition: { inputSchema: z.ZodType }
      handler: Handler
    }
  >()
  const server = {
    registerTool: (
      name: string,
      definition: { inputSchema: z.ZodType },
      handler: Handler
    ) => tools.set(name, { definition, handler }),
  } as unknown as McpServer
  return { server, tools }
}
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
  }
  const check = vi
    .spyOn(client.docs, 'checkUnits')
    .mockResolvedValueOnce({ data: state, error: null })
    .mockResolvedValue({ data: { ...state, profile }, error: null })
  registerDocsUnitTools(server, client, config)
  const handler = tools.get('docs_check')!.handler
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
  const tool = tools.get('docs_write')!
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
          status: 'awaiting-approval',
          missingFields: [],
          warnings: [],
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
    .get('docs_check')!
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
  const result = await tools.get('docs_check')!.handler({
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
})

it('formats missing fields and D34 warnings in docs_write and incomplete requirements in docs_check', () => {
  const writeText = formatDocsWrite({
    depth: 'standard',
    replayed: false,
    errors: [],
    published: [
      {
        unitKey: 'endpoint:apps/api/users',
        pageId: 'page_1',
        status: 'draft',
        missingFields: ['auth', 'permissions'],
        warnings: [
          { section: 'Parameters', kind: 'placeholder' },
          { section: 'Request', kind: 'change-note', phrase: 'as before' },
        ],
      },
      {
        unitKey: 'quickstart:apps/api/getting-started',
        pageId: 'page_2',
        status: 'draft',
        missingFields: [],
        warnings: [{ section: 'Quickstart', kind: 'thin-quickstart' }],
      },
    ],
  })
  expect(writeText).toContain('Published 2 pages.')
  expect(writeText).toContain(
    'endpoint:apps/api/users: missing fields required at depth standard: auth, permissions. The requirement stays open until they are filled.'
  )
  expect(writeText).toContain(
    'endpoint:apps/api/users Parameters: this section is a placeholder. Write what it says, or leave the field empty so it is not shown.'
  )
  expect(writeText).toContain(
    'endpoint:apps/api/users Request: this reads like a note about a change ("as before"). Describe what the software does now; the change belongs in the Report.'
  )
  expect(writeText).toContain(
    'quickstart:apps/api/getting-started: the quickstart has fewer than two steps or no expected result. Write the steps a newcomer follows and what they see when it works.'
  )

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
  })
  expect(checkText).toContain(
    '[behaviour] Feature delivered (incomplete: missing behaviour, limits) → feature:apps/api/checkout (apps/api/src/checkout.ts)'
  )
})

