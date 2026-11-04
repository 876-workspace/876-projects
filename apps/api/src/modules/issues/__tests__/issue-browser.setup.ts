import type { IssueBrowserContext } from './issue-browser-context.js'
declare module 'vitest' {
  export interface ProvidedContext {
    issuesBrowser: IssueBrowserContext
  }
}
import type { TestProject } from 'vitest/node'

/** Test-only HTTP host for the real Issue controllers/domain and isolated PostgreSQL. */
export default async function setup(project: TestProject) {
  if (project.name !== 'issues-browser') return
  const url = 'postgresql://postgres@127.0.0.1:55438/issues_foundation_test'
  process.env.PROJECTS_DATABASE_URL = url
  const [
    { default: express },
    { default: cors },
    { prisma },
    tenants,
    controller,
    { errorHandler },
  ] = await Promise.all([
    import('express'),
    import('cors'),
    import('../../../db/index.js'),
    import('../../tenants/index.js'),
    import('../issues.controller.js'),
    import('../../../http/error-handler.js'),
  ])
  const org = 'org_issue_browser_test'
  await prisma.tenant.deleteMany({ where: { organizationId: org } })
  const tenant = await tenants.ensure(org)
  if (tenant.error) throw new Error(tenant.error.message)
  const now = BigInt(Math.floor(Date.now() / 1000))
  const shop = await prisma.project.create({
    data: {
      id: 'prj_issue_browser_shop',
      tenantId: tenant.data.id,
      name: 'Shop',
      key: 'SHOP',
      slug: 'shop',
      createdAt: now,
      updatedAt: now,
    },
  })
  const states = await prisma.workflowState.findMany({
    where: { tenantId: tenant.data.id },
    orderBy: { position: 'asc' },
  })
  const app = express()
  app.use(cors())
  app.use(express.json())
  // Authentication is exercised in API authorization tests. This test-only host
  // supplies one fixed agent actor and exposes only its owned workspace.
  app.use((req, _res, next) => {
    req.headers['x-issue-actor-type'] = 'agent'
    req.headers['x-issue-actor-id'] = 'browser-test-agent'
    next()
  })
  const root = `/v1/organizations/${org}/issues`
  const handlers = [
    ['get', root, controller.list],
    ['post', root, controller.create],
    ['get', `${root}/:issueRef`, controller.retrieve],
    ['patch', `${root}/:issueRef`, controller.update],
    ['get', `${root}/:issueRef/events`, controller.listEvents],
    ['post', `${root}/:issueRef/archive`, controller.archive],
    ['post', `${root}/:issueRef/restore`, controller.restore],
  ] as const
  for (const [method, path, handler] of handlers)
    app[method](path, (req, res) => {
      Object.assign(req.params, { organizationId: org })
      return handler(req, res)
    })
  app.use(errorHandler)
  const server = app.listen(45589, '127.0.0.1')
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  project.provide('issuesBrowser', {
    apiUrl: 'http://127.0.0.1:45589',
    organizationId: org,
    projectId: shop.id,
    states: states.map((s) => ({
      id: s.id,
      key: s.key,
      name: s.name,
      category: s.category,
      isDefault: s.isDefault,
    })),
  })
  return async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
    await prisma.tenant.delete({ where: { id: tenant.data.id } })
    await (await import('../../../db/index.js')).disconnectDb()
  }
}
