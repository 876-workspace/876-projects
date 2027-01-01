import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  collectDocsNames,
  prismaModelNames,
  registerDocsInitTool,
} from './docs-init-tool.js'
import { config, createClient } from './handlers.test-fixtures.js'

const dirs: string[] = []
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(
    dirs.splice(0).map((p) => rm(p, { recursive: true, force: true }))
  )
})
async function workspace() {
  const dir = await mkdtemp(join(tmpdir(), 'docs-init-'))
  dirs.push(dir)
  await mkdir(join(dir, 'apps/api/prisma/schema'), { recursive: true })
  await writeFile(join(dir, 'package.json'), '{"name":"root","private":true}')
  await writeFile(
    join(dir, 'apps/api/package.json'),
    '{"name":"@x/api","dependencies":{"express":"1"}}'
  )
  await writeFile(
    join(dir, 'apps/api/prisma/schema/a.prisma'),
    'model User {\n  id String @id\n  secretField String\n}\nmodel Org {\n}\nenum Role {\n}\n'
  )
  await writeFile(
    join(dir, 'apps/api/openapi.json'),
    JSON.stringify({
      openapi: '3.0.0',
      info: { title: 't' },
      paths: { '/users': { get: { summary: 'SECRET SUMMARY' } } },
    })
  )
  return dir
}
function registry() {
  const tools = new Map<
    string,
    (
      args: unknown
    ) => Promise<{ isError?: boolean; content: { text: string }[] }>
  >()
  const server = {
    registerTool: (name: string, _d: unknown, h: never) => tools.set(name, h),
  } as unknown as McpServer
  return { server, tools }
}

it('extracts model names only', () => {
  expect(
    prismaModelNames('model A {\n x Int\n}\n  model B{\nenum C {')
  ).toEqual(['A', 'B'])
})

it('sends only names, manifests and profile to the API', async () => {
  const dir = await workspace()
  vi.stubEnv('INIT_CWD', dir)
  const { client } = createClient()
  const { server, tools } = registry()
  const init = vi.spyOn(client.docs, 'init').mockResolvedValue({
    data: {
      entities: [
        {
          container: 'apps/api',
          entityKey: 'api',
          kind: 'service',
          profile: 'http-api',
          created: true,
        },
      ],
      stubs: [{ unitKey: 'overview:apps/api/overview', created: true }],
      skipped: [],
      dryRun: true,
    },
    error: null,
  })
  registerDocsInitTool(server, client, config)
  const result = await tools.get('docs.init')!({
    project: 'prj_1',
    dryRun: true,
    names: [
      {
        container: 'apps/api',
        modules: [{ key: 'invoices', label: 'Invoices' }],
      },
    ],
  })
  const sent = init.mock.calls[0]![2]
  expect(sent.dryRun).toBe(true)
  expect(sent.names).toContainEqual({
    container: 'apps/api',
    manifest: 'apps/api/package.json',
    models: ['User', 'Org'],
    routes: ['/users'],
    modules: [{ key: 'invoices', label: 'Invoices' }],
  })
  const wire = JSON.stringify(sent)
  expect(wire).not.toContain('secretField')
  expect(wire).not.toContain('SECRET SUMMARY')
  expect(result.content[0]!.text).toContain('1 entities (1 new)')
})

it('keeps the first 50 prisma files by name, whatever the disk lists first', async () => {
  const dir = await workspace()
  const schema = join(dir, 'apps/api/prisma/schema')
  await rm(join(schema, 'a.prisma'))
  const ids = Array.from({ length: 60 }, (_, index) =>
    String(index).padStart(2, '0')
  )
  // Written from the middle: neither creation order nor its reverse is sorted.
  for (const id of [...ids.slice(25), ...ids.slice(0, 25)])
    await writeFile(join(schema, `${id}.prisma`), `model M${id} {\n}\n`)
  const names = await collectDocsNames(
    dir,
    { containers: [{ path: 'apps/api' }] } as never,
    []
  )
  expect(names[0]!.models).toEqual(ids.slice(0, 50).map((id) => `M${id}`))
})

it('bounds prisma files, skips oversized schemas, and tolerates bad OpenAPI', async () => {
  const dir = await workspace()
  // One model in each file, so the count of models is the count of files read.
  await writeFile(
    join(dir, 'apps/api/prisma/schema/a.prisma'),
    'model User {\n}\n'
  )
  for (let i = 0; i < 60; i++)
    await writeFile(join(dir, `apps/api/m${i}.prisma`), `model M${i} {\n}\n`)
  await writeFile(
    join(dir, 'apps/api/big.prisma'),
    'model Big {\n}\n' + ' '.repeat(300 * 1024)
  )
  await writeFile(join(dir, 'apps/api/openapi.json'), '{not json')
  const names = await collectDocsNames(
    dir,
    {
      containers: [
        {
          path: 'apps/api',
          name: 'api',
          type: 'service-api',
          prototype: false,
          signals: [],
        },
      ],
      classifiedAt: '2026-11-07T00:00:00Z',
      detectorVersion: 't',
    },
    [{ path: 'apps/api/package.json' }]
  )
  expect(names[0]!.routes).toBeUndefined()
  expect(names[0]!.models!.length).toBeLessThanOrEqual(50)
  expect(names[0]!.models).not.toContain('Big')
})
