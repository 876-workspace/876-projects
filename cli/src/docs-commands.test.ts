import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { changedPaths, commandDocs } from './docs-commands.js'
import type { DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'

const ok = <T>(data: T) => ({ data, error: null })

const publication = {
  object: 'projects.docs-publication',
  id: 'dpbk_1',
  projectId: 'prj_storage',
  kind: 'api-reference',
  title: 'Storage API reference',
  slug: 'api-reference',
  description: null,
  subjectEntityId: null,
  visibility: 'internal',
  profile: 'stripe',
  position: 4,
  pageCount: 1,
  createdAt: 1,
  updatedAt: 1,
}
const error = {
  code: 'storage/object-not-found',
  domain: 'storage',
  service: 'apps/api',
  status: 404,
  category: null,
  retryable: false,
  message: 'No object has that key.',
  sdkName: null,
  annotation: null,
  state: 'current',
  endpoints: [],
  sdkMethods: [],
}

function harness() {
  const docs = {
    publications: {
      list: vi.fn(async () =>
        ok({ object: 'list', data: [publication], missing: [] })
      ),
      retrieve: vi.fn(async () =>
        ok({
          ...publication,
          pages: [
            {
              id: 'dpg_1',
              key: 'api-reference/objects/retrieve',
              title: 'Retrieve an object',
              unitKind: 'api-endpoint',
              unitKey: 'api-endpoint:apps/api#GET /objects/:key',
              children: [],
            },
          ],
        })
      ),
    },
    entities: {
      retrieve: vi.fn(async () =>
        ok({
          object: 'projects.docs-entity-reference',
          entityKey: 'api-endpoint:apps/api#GET /objects/:key',
          name: 'GET /objects/:key',
          kind: 'api-endpoint',
          publication: 'api-reference',
          resource: 'objects',
          state: 'current',
          pageKey: 'api-reference/objects/retrieve',
          page: null,
          error: null,
        })
      ),
    },
    errors: {
      list: vi.fn(async () => ok({ object: 'list', data: [error] })),
      retrieve: vi.fn(async () =>
        ok({ object: 'projects.docs-error-reference', ...error })
      ),
    },
    search: vi.fn(async () =>
      ok({
        object: 'projects.docs-search-results',
        items: [
          {
            pageId: 'dpg_1',
            pageKey: 'api-reference/objects/retrieve',
            pageTitle: 'Retrieve an object',
            sectionId: null,
            sectionKey: null,
            sectionTitle: null,
            match: 'title',
          },
        ],
      })
    ),
    contractCoverage: vi.fn(async () =>
      ok({
        object: 'projects.docs-contract-coverage',
        totals: {
          missing: 1,
          partial: 0,
          current: 3,
          outdated: 0,
          unverified: 0,
          excluded: 0,
        },
        byPublication: [],
        byKind: [],
        byResource: [],
        entries: [],
      })
    ),
    checkUnits: vi.fn(async () =>
      ok({
        requiredChanges: [
          {
            entityKey: 'sdk-method:sdk/src/index.ts#objects.put',
            kind: 'sdk-method',
            unitKind: 'sdk-method',
            action: 'create',
            publication: {
              kind: 'sdk-reference',
              slug: 'sdk-reference',
              exists: false,
            },
            pageKey: null,
            missingFields: [],
            template: '',
            reason: '',
            satisfied: false,
          },
        ],
        unrelatedGaps: { count: 4, items: [] },
        completionBlocked: true,
      })
    ),
  }
  const api = {
    organizationId: 'org_1',
    projects: { docs },
  } as unknown as DelegationApi
  const logs: string[] = []
  const out = { log: (line: string) => logs.push(line) }
  const run = async (args: string[], extra: Record<string, unknown> = {}) => {
    logs.length = 0
    const cwd = await mkdtemp(path.join(tmpdir(), 'docs-cli-'))
    const code = await commandDocs(args, {
      env: { homeDir: cwd } as HostEnvironment,
      out,
      api,
      cwd,
      ...extra,
    })
    return { code, output: logs.join('\n') }
  }
  return { docs, run }
}

describe('eight76 docs (Phase 13)', () => {
  it('lists the publications of another project', async () => {
    const { docs, run } = harness()
    expect(await run(['list', '--project', 'STORAGE'])).toEqual({
      code: 0,
      output:
        '1 publications:\napi-reference (api-reference): Storage API reference, 1 pages',
    })
    expect(docs.publications.list).toHaveBeenCalledWith('org_1', 'STORAGE')
  })

  it('prints a reference as titles and keys, and one endpoint by entity', async () => {
    const { docs, run } = harness()
    expect(
      await run(['reference', '--project', 'STORAGE', '--kind', 'api'])
    ).toEqual({
      code: 0,
      output: [
        'Storage API reference (api-reference): 1 pages.',
        '- Retrieve an object (api-endpoint:apps/api#GET /objects/:key)',
      ].join('\n'),
    })
    expect(
      await run([
        'reference',
        '--project',
        'STORAGE',
        '--kind',
        'api',
        '--entity',
        'api-endpoint:apps/api#GET /objects/:key',
      ])
    ).toEqual({
      code: 0,
      output: [
        'GET /objects/:key (api-endpoint, current) in api-reference',
        'Entity: api-endpoint:apps/api#GET /objects/:key',
        'Page: api-reference/objects/retrieve',
      ].join('\n'),
    })
    expect(docs.entities.retrieve).toHaveBeenCalledWith(
      'org_1',
      'STORAGE',
      'api-endpoint:apps/api#GET /objects/:key'
    )
  })

  it('says when a project has no reference of the kind', async () => {
    const { run } = harness()
    expect(
      await run(['reference', '--project', 'STORAGE', '--kind', 'sdk'])
    ).toEqual({
      code: 0,
      output: 'No sdk-reference publication in STORAGE yet.',
    })
  })

  it('lists error codes and reads one, in text or JSON', async () => {
    const { docs, run } = harness()
    expect(await run(['errors', '--project', 'STORAGE'])).toEqual({
      code: 0,
      output: '1 error codes:\n- storage/object-not-found (404): current',
    })
    expect(
      await run([
        'errors',
        '--project',
        'STORAGE',
        '--code',
        'storage/object-not-found',
      ])
    ).toEqual({
      code: 0,
      output: [
        'storage/object-not-found · 404 · apps/api',
        'Message: No object has that key.',
        'Retryable: no',
      ].join('\n'),
    })
    expect(docs.errors.retrieve).toHaveBeenCalledWith(
      'org_1',
      'STORAGE',
      'storage/object-not-found'
    )
    const listed = await run(['errors', '--project', 'STORAGE', '--json'])
    expect(JSON.parse(listed.output)).toEqual([
      { code: 'storage/object-not-found', status: 404, state: 'current' },
    ])
  })

  it('searches and reports coverage counts', async () => {
    const { docs, run } = harness()
    expect(
      await run(['search', 'retrieve', 'object', '--project', 'STORAGE'])
    ).toEqual({
      code: 0,
      output:
        '1 matches:\n- Retrieve an object (api-reference/objects/retrieve)',
    })
    expect(docs.search).toHaveBeenCalledWith(
      'org_1',
      'STORAGE',
      'retrieve object'
    )
    expect(await run(['coverage', '--project', 'STORAGE'])).toEqual({
      code: 0,
      output: 'Contract coverage: 1 missing, 3 current.',
    })
  })

  it('checks the changed paths of this branch', async () => {
    const { docs, run } = harness()
    const git = vi.fn((args: string[]) => {
      if (args[0] === 'rev-parse') return '/repo\n'
      if (args[0] === 'symbolic-ref') return 'origin/main\n'
      if (args[0] === 'show-ref' || args[0] === 'rev-parse') return 'x\n'
      if (args[0] === 'merge-base') return 'abc123\n'
      if (args[0] === 'diff')
        return 'M\tsdk/src/objects.ts\nD\tsdk/src/old.ts\n'
      if (args[0] === 'ls-files') return 'sdk/src/new.ts\n'
      return ''
    })
    expect(
      await run(
        ['check', '--changed', '--project', 'STORAGE', '--base', 'main'],
        {
          git,
        }
      )
    ).toEqual({
      code: 0,
      output: [
        '1 documentation changes required:',
        '- create sdk-method sdk-method:sdk/src/index.ts#objects.put in sdk-reference (publication created on write)',
        '4 gaps outside this change do not block it.',
        'Issue completion waits until each required change has a draft from docs.write.',
      ].join('\n'),
    })
    expect(docs.checkUnits).toHaveBeenCalledWith('org_1', 'STORAGE', {
      paths: [
        { path: 'sdk/src/new.ts' },
        { path: 'sdk/src/objects.ts' },
        { path: 'sdk/src/old.ts', status: 'deleted' },
      ],
    })
  })

  it('needs a project and credentials, and prints usage', async () => {
    const { run } = harness()
    expect((await run(['list'])).code).toBe(1)
    expect((await run(['list', '--project', 'X'], { api: null })).output).toBe(
      'No credentials: run eight76 login or connect first.'
    )
    const usage = await run([])
    expect(usage.code).toBe(2)
    expect(usage.output).toContain('docs check --changed')
  })
})

describe('changedPaths', () => {
  it('falls back to the ref when there is no merge base', () => {
    const git = vi.fn((args: string[]) => {
      if (args[0] === 'merge-base') throw new Error('no history')
      if (args[0] === 'diff') {
        expect(args.at(-1)).toBe('main')
        return 'A\tREADME.md\n'
      }
      return ''
    })
    expect(changedPaths('/repo', git, 'main')).toEqual([{ path: 'README.md' }])
  })
})
