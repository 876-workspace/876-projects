import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { docsDiscoveryResultSchema } from '@876/projects/contracts'
import { discoverExpressRoutes } from './express-routes.js'
import { enabledAdapters, owningContainer, runDiscovery } from './index.js'
import { linkImplementations } from './link.js'
import { discoverNextRoutes, nextRoutePath } from './nextjs-routes.js'
import { normalizeRoutePath, resourceSegment } from './shared.js'
import { discoverTypescriptSdk, packageEntries } from './typescript-sdk.js'
import { parseDiscoverArgs } from '../scripts/docs-discover.js'

const repo = fileURLToPath(new URL('./__fixtures__/repo', import.meta.url))

describe('TypeScript SDK adapter', () => {
  it('resolves the projects-source export condition to the source entry', () => {
    expect(
      packageEntries(repo, 'packages/sdk', {
        exports: {
          '.': {
            'projects-source': './src/index.ts',
            types: './dist/index.d.ts',
          },
        },
      })
    ).toEqual(['packages/sdk/src/index.ts'])
    expect(
      packageEntries(repo, 'packages/sdk', { types: './dist/index.d.ts' })
    ).toEqual(['packages/sdk/src/index.ts'])
  })

  it('reads a client, its resources, method signatures and the types they use', async () => {
    const sdk = await discoverTypescriptSdk({
      root: repo,
      container: 'packages/sdk',
    })
    expect(sdk?.classification).toEqual({
      sdk: true,
      reason: 'exports client AcmeClient with 2 resources',
    })
    expect(sdk?.resources.map((resource) => resource.name)).toEqual([
      'issues',
      'projects',
    ])
    const issues = sdk!.resources[0]!
    expect(issues.methods.map((method) => method.name)).toEqual([
      'issues.list',
      'issues.retrieve',
      'issues.close',
    ])
    const close = issues.methods[2]!
    expect(close).toMatchObject({
      signature:
        'issues.close(issueId: string, reason?: string): Promise<Issue>',
      returns: 'Issue',
      source: 'packages/sdk/src/resources/issues.ts',
      request: { method: 'POST', path: '/v1/issues/{}/close' },
      parameters: [
        { name: 'issueId', type: 'string', required: true, default: null },
        { name: 'reason', type: 'string', required: false, default: "'done'" },
      ],
    })
    expect(issues.methods[0]!.parameters[0]).toMatchObject({
      name: 'params',
      type: 'ListIssuesParams | undefined',
      required: false,
    })
    // An object returned by a resource factory is a resource too.
    expect(sdk!.resources[1]!.methods[0]).toMatchObject({
      name: 'projects.create',
      request: { method: 'POST', path: '/v1/projects' },
      types: ['CreateProjectInput', 'Project'],
    })
    expect(sdk!.types.map((type) => [type.name, type.kind])).toEqual([
      ['CreateProjectInput', 'interface'],
      ['Issue', 'interface'],
      ['IssueStatus', 'enum'],
      ['ListIssuesParams', 'interface'],
      ['Project', 'type'],
      ['ProjectRef', 'interface'],
    ])
    expect(
      sdk!.types.find((type) => type.name === 'IssueStatus')
    ).toMatchObject({ members: ['Open', 'Closed'] })
    expect(
      sdk!.types.find((type) => type.name === 'Issue')?.properties
    ).toContainEqual({
      name: 'project',
      type: 'ProjectRef | undefined',
      required: false,
    })
  })

  it('does not take a utility package for an SDK unless told to', async () => {
    const utils = await discoverTypescriptSdk({
      root: repo,
      container: 'packages/utils',
    })
    expect(utils?.classification).toEqual({
      sdk: false,
      reason: 'exports no client with a resource',
    })
    expect(
      (
        await discoverTypescriptSdk({
          root: repo,
          container: 'packages/sdk',
          override: 'not-sdk',
        })
      )?.classification
    ).toEqual({ sdk: false, reason: 'policy marks it not an SDK' })
  })
})

describe('Express adapter', () => {
  it('joins mount prefixes across imported routers and router factories', async () => {
    const { routes, warnings } = await discoverExpressRoutes({
      root: repo,
      container: 'services/api',
    })
    expect(warnings).toEqual([])
    expect(routes.map((route) => `${route.method} ${route.path}`)).toEqual([
      'GET /health',
      'GET /v1/issues',
      'GET /v1/issues/:issueId',
      'POST /v1/issues/:issueId/close',
      'GET /v1/projects',
      'POST /v1/projects',
      'DELETE /v1/projects/:projectId',
    ])
  })

  it('records the middleware chain, the validator schema and the handler', async () => {
    const { routes } = await discoverExpressRoutes({
      root: repo,
      container: 'services/api',
    })
    const create = routes.find(
      (route) => route.method === 'POST' && route.path === '/v1/projects'
    )
    expect(create).toMatchObject({
      middleware: [
        'express.json',
        'requireAuth',
        'requirePermission',
        'validateBody',
      ],
      schema: 'createProjectSchema',
      source: 'services/api/src/routes/projects.routes.ts',
    })
    expect(
      routes.find((route) => route.path === '/v1/issues/:issueId')
    ).toMatchObject({
      middleware: ['express.json', 'requireAuth', 'requirePermission'],
      handler: 'controller.retrieve',
    })
  })
})

describe('Next.js adapter', () => {
  it('maps route files to paths, keeping dynamic segments and dropping route groups', async () => {
    expect(nextRoutePath('src/app/api/projects/[projectId]/route.ts')).toBe(
      '/api/projects/[projectId]'
    )
    expect(nextRoutePath('app/(marketing)/api/signup/route.ts')).toBe(
      '/api/signup'
    )
    expect(nextRoutePath('src/app/page.tsx')).toBeNull()
    const routes = await discoverNextRoutes({
      root: repo,
      container: 'apps/web',
    })
    expect(
      routes.map((route) => [route.method, route.path, route.appProxy])
    ).toEqual([
      ['GET', '/api/health', false],
      ['GET', '/api/projects/[projectId]/issues', true],
      ['POST', '/api/projects/[projectId]/issues', false],
      ['POST', '/api/signup', false],
    ])
    expect(routes[1]!.dynamic).toEqual(['projectId'])
  })
})

describe('runDiscovery', () => {
  it('posts-ready entities for every adapter, links SDK methods to endpoints and lists the rest', async () => {
    const result = docsDiscoveryResultSchema.parse(
      await runDiscovery({ directory: repo })
    )
    expect(result.counts).toEqual({
      'api-resource': 7,
      'api-endpoint': 13,
      sdk: 1,
      type: 6,
      'sdk-resource': 2,
      'sdk-method': 5,
      error: 8,
    })
    expect(
      result.packages.find((pkg) => pkg.path === 'packages/utils')
    ).toMatchObject({ sdk: false })
    const byKey = new Map(result.entities.map((entity) => [entity.key, entity]))
    expect(byKey.get('sdk-method:packages/sdk/issues.retrieve')).toMatchObject({
      parentKey: 'sdk-resource:packages/sdk/issues',
      relations: [
        { type: 'uses-type', toKey: 'type:packages/sdk/Issue' },
        {
          type: 'implements',
          toKey: 'endpoint:services/api/GET /v1/issues/:issueId',
        },
        {
          type: 'raises',
          toKey: 'error:services/api/acme/issue-not-found',
        },
      ],
    })
    expect(
      byKey.get('endpoint:services/api/POST /v1/issues/:issueId/close')
    ).toMatchObject({
      kind: 'api-endpoint',
      parentKey: 'api-resource:services/api/issues',
      details: { method: 'POST', resource: 'issues' },
    })
    expect(byKey.get('endpoint:./GET /reports/{reportId}')).toMatchObject({
      adapter: 'openapi',
      details: { operationId: 'getReport' },
    })
    expect(result.unmatched.methods).toEqual([
      'sdk-method:packages/sdk/projects.archive',
    ])
    expect(result.unmatched.endpoints).toContain(
      'endpoint:services/api/DELETE /v1/projects/:projectId'
    )
    const again = await runDiscovery({ directory: repo })
    expect(again.entities.map((entity) => entity.fingerprint)).toEqual(
      result.entities.map((entity) => entity.fingerprint)
    )
  })

  it('runs only the containers that changed paths touch, and honours policy switches', async () => {
    const result = await runDiscovery({
      directory: repo,
      changedPaths: ['services/api/src/routes/issues.routes.ts'],
    })
    expect(result.containers).toEqual(['services/api'])
    expect(new Set(result.entities.map((entity) => entity.container))).toEqual(
      new Set(['services/api'])
    )
    const noExpress = await runDiscovery({
      directory: repo,
      policy: {
        adapters: { 'express-routes': false, openapi: false },
        sourceRoots: [],
        excludedPaths: ['apps'],
        openapiFiles: [],
        errorPrefixes: [],
        sdkOverrides: { 'packages/utils': 'sdk' },
      },
    })
    expect(noExpress.adapters).toEqual([
      'typescript-sdk',
      'nextjs-routes',
      'errors',
    ])
    expect(noExpress.counts['api-endpoint']).toBeUndefined()
    expect(
      noExpress.packages.find((pkg) => pkg.path === 'packages/utils')
    ).toMatchObject({ sdk: true, reason: 'policy marks it an SDK' })
  })
})

describe('helpers', () => {
  it('normalizes route shapes and finds the resource segment', () => {
    expect(normalizeRoutePath('/v1/issues/:issueId/')).toBe('/v1/issues/{}')
    expect(normalizeRoutePath('/api/projects/[projectId]')).toBe(
      '/api/projects/{}'
    )
    expect(normalizeRoutePath('/reports/{reportId}?x=1')).toBe('/reports/{}')
    expect(resourceSegment('/v1/organizations/:org/projects/:p/docs')).toBe(
      'projects'
    )
    expect(resourceSegment('/v1/issues/:issueId/close')).toBe('issues')
    expect(resourceSegment('/api/health')).toBe('health')
    expect(
      owningContainer('packages/sdk/src/a.ts', ['.', 'packages/sdk'])
    ).toBe('packages/sdk')
    expect(enabledAdapters(['openapi'], { adapters: {} })).toEqual(['openapi'])
  })

  it('links by suffix when the SDK base URL holds the version prefix, and leaves ambiguity unmatched', () => {
    const endpoint = (path: string) => ({
      key: `endpoint:api/GET ${path}`,
      kind: 'api-endpoint' as const,
      name: `GET ${path}`,
      adapter: 'express-routes',
      container: 'api',
      symbol: { path: 'api/src/r.ts', name: path },
      fingerprint: 'fp1:x',
      details: { method: 'GET', path },
    })
    const method = (key: string, path: string) => ({
      key,
      kind: 'sdk-method' as const,
      name: key,
      adapter: 'typescript-sdk',
      container: 'sdk',
      symbol: { path: 'sdk/src/r.ts', name: key },
      fingerprint: 'fp1:y',
      details: { request: { method: 'GET', path } },
    })
    const linked = linkImplementations([
      endpoint('/v1/teams/:teamId'),
      endpoint('/v1/a/items'),
      endpoint('/v2/b/items'),
      method('sdk-method:sdk/teams.get', '/teams/{}'),
      method('sdk-method:sdk/items.list', '/items'),
    ])
    expect(linked.entities[3]!.relations).toEqual([
      { type: 'implements', toKey: 'endpoint:api/GET /v1/teams/:teamId' },
    ])
    expect(linked.unmatched.methods).toEqual(['sdk-method:sdk/items.list'])
  })

  it('parses the docs:discover arguments', () => {
    expect(
      parseDiscoverArgs([
        '../repo',
        '--adapters',
        'typescript-sdk,openapi',
        '--openapi',
        'a.json',
        'b.yaml',
        '--out',
        'out.json',
      ])
    ).toEqual({
      directory: '../repo',
      out: 'out.json',
      adapters: ['typescript-sdk', 'openapi'],
      openapiFiles: ['a.json', 'b.yaml'],
    })
    expect(() => parseDiscoverArgs(['../repo'])).toThrow('Usage:')
  })
})
