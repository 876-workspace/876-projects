import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import express from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakePrincipal } from '../../../test/fake-service-auth.js'

import {
  createDeliveryLibraryRouter,
  type DeliveryLibraryRouterHelpers,
} from '../delivery-library.routes.js'
import { deliveryLibraryBilling } from '../provider-capabilities.js'
import {
  createBaselinesDouble,
  createEngagements,
  createFakeBilling,
  createFakePrisma,
  createFakeSdk,
  item,
} from './catalog-fixtures.js'

const tempDirs: string[] = []
const servers: Array<() => Promise<void>> = []

afterEach(async () => {
  vi.unstubAllEnvs()
  while (servers.length > 0) await servers.pop()!()
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function libraryRepo(): { root: string; sha: string } {
  const root = mkdtempSync(path.join(tmpdir(), 'dl-catalog-api-'))
  tempDirs.push(root)
  const files: Record<string, string> = {
    'stacks/nextjs-editorial.yaml': `key: nextjs-editorial
name: Next.js Editorial
summary: Editorial marketing and brochure site stack.
runtime: Node 22
packageManager: pnpm
framework: Next.js
database: PostgreSQL
styling: Tailwind CSS
formsAndValidation: Zod
emailTransport: SMTP
analyticsAndSeo: OpenGraph
hosting: Vercel
`,
    'stacks/nextjs-editorial.md': '# Next.js Editorial\n\nUse static and server rendering.\n',
    'starters/restaurant-site/starter.yaml': `key: restaurant-site
name: Restaurant site starter
summary: Menu, venue hours and reservation starter.
stack: nextjs-editorial
sourceUrl: https://github.com/example/restaurant-site
license: MIT
upstreamCommitSha: "a111111111111111111111111111111111111111"
licenseNotice: MIT License
bootstrapPolicy: Clone into client repository and pin commit SHA.
`,
    'starters/restaurant-site/LICENSE.md': 'MIT License\n',
    'starters/storefront-app/starter.yaml': `key: storefront-app
name: Storefront app starter
summary: Catalog and checkout storefront starter.
stack: nextjs-editorial
sourceUrl: https://github.com/example/storefront-app
license: MIT
upstreamCommitSha: "b222222222222222222222222222222222222222"
licenseNotice: MIT License
bootstrapPolicy: Clone into client repository and pin commit SHA.
`,
    'starters/storefront-app/LICENSE.md': 'MIT License\n',
  }
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init')
  git('add', '-A')
  git('-c', 'user.name=Test', '-c', 'user.email=test@876.invalid', 'commit', '-m', 'library')
  return { root, sha: git('rev-parse', 'HEAD') }
}

async function start(options: {
  host?: boolean
  moduleEnabled?: boolean
  scopeOk?: boolean
  scopeReason?: 'forbidden' | 'unauthenticated'
  authRole?: string
  sessionOrgId?: string
  sessionPermissions?: string[]
  billingMode?: 'full' | 'local-no-items' | 'none'
} = {}) {
  const repo = libraryRepo()
  const { prisma } = createFakePrisma()
  const billing = createFakeBilling([item('itm_menu', '150000'), item('itm_pre', '60000')])
  const baselines = createBaselinesDouble()
  const sdk = createFakeSdk()
  const resolvedBilling =
    options.billingMode === 'none'
      ? undefined
      : options.billingMode === 'local-no-items'
        ? { createClient: () => ({}) }
        : billing.billing
  const app = express()
  if (options.authRole || options.sessionOrgId || options.sessionPermissions) {
    app.use((_req, res, next) => {
      if (options.authRole) res.locals.projectsAuth = { role: options.authRole }
      if (options.sessionOrgId || options.sessionPermissions) {
        res.locals.session = {
          userId: 'usr_1',
          organizationId: options.sessionOrgId ?? 'org_a',
          permissions: options.sessionPermissions ?? ['projects.view', 'projects.edit'],
        }
      }
      next()
    })
  }
  const helpers: DeliveryLibraryRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope: async () =>
      options.scopeOk === false
        ? { ok: false, reason: options.scopeReason ?? 'forbidden' }
        : { ok: true, principal: fakePrincipal() },
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules: (...modules) => async (_req, res, next) => {
      if (options.moduleEnabled === false) {
        res.status(403).json({
          data: null,
          error: {
            code: 'projects/module-disabled',
            message: `Module(s) disabled: ${modules.join(', ')}`,
          },
        })
        return
      }
      next()
    },
  }
  const router = createDeliveryLibraryRouter(helpers, {
    libraryRoot: repo.root,
    prisma: () => prisma,
    ...(resolvedBilling ? { billing: resolvedBilling } : {}),
    engagements: createEngagements(),
    baselines: baselines.double,
    ...(options.host === false ? {} : { projectsClient: sdk.clients as never }),
  })
  app.use('/v1/organizations/:organizationId/x/delivery-library', router)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('no address')
  servers.push(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))))
  const base = `http://127.0.0.1:${address.port}/v1/organizations/org_a/x/delivery-library`
  const call = async (method: string, route: string, body?: unknown) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test helper reads arbitrary response JSON
    return { status: response.status, body: text ? (JSON.parse(text) as { data: any; error: { code: string } | null }) : null }
  }
  return { call, repo, billing, baselines, sdk }
}

describe('delivery catalog API', () => {
  it('seeds the catalog and links starters pinned at the library commit', async () => {
    const { call, repo } = await start()
    const seeded = await call('POST', '/catalog/seed')
    expect(seeded.status).toBe(200)
    expect(seeded.body!.data.offerings.map((entry: { name: string }) => entry.name)).toEqual([
      'Restaurant site',
      'E-commerce store',
      'Personal site',
      'Repair-shop site',
    ])
    const base = seeded.body!.data.offerings[0].capabilities[0]
    expect(base.starters.length).toBeGreaterThan(0)
    expect(base.starters.every((starter: { commitSha: string }) => starter.commitSha === repo.sha)).toBe(true)
    expect(JSON.stringify(seeded.body)).not.toMatch(/blueprint/i)
    const again = await call('POST', '/catalog/seed')
    expect(again.body!.data.offerings).toHaveLength(4)
  })

  it('manages offerings, capabilities, price links and starter links', async () => {
    const { call, repo } = await start()
    const created = await call('POST', '/offerings', { name: 'Gym site', kind: 'website', description: 'Class timetable and sign-up.' })
    expect(created.status).toBe(201)
    const offeringId = created.body!.data.id as string
    expect((await call('POST', '/offerings', { name: '', kind: 'website', description: 'x' })).status).toBe(400)
    expect((await call('POST', '/offerings', { name: 'Gym', kind: 'website', description: 'x', version: 1 })).status).toBe(400)

    const noTarget = await call('POST', '/capabilities', {
      offeringId,
      name: 'Connect Efesto app',
      description: 'Connect.',
      kind: 'integration',
      effortMinHours: 1,
      effortMaxHours: 2,
    })
    expect(noTarget.status).toBe(400)
    const capability = await call('POST', '/capabilities', {
      offeringId,
      name: 'Timetable',
      description: 'Class timetable.',
      kind: 'base',
      requirements: [{ title: 'Show timetable', summary: 'Weekly classes.', acceptanceCriteria: ['Visitors see classes.'] }],
      effortMinHours: 4,
      effortMaxHours: 8,
    })
    expect(capability.status).toBe(201)
    const capabilityId = capability.body!.data.id as string
    expect((await call('PATCH', `/offerings/${offeringId}`, { baseCapabilityId: capabilityId })).status).toBe(200)
    expect((await call('PATCH', `/capabilities/${capabilityId}`, { effortMinHours: 20 })).status).toBe(400)

    expect((await call('POST', `/capabilities/${capabilityId}/prices`, { billingItemId: 'itm_missing', pricing: 'fixed' })).status).toBe(400)
    expect((await call('POST', `/capabilities/${capabilityId}/prices`, { billingItemId: 'itm_menu', pricing: 'per_unit' })).status).toBe(400)
    const price = await call('POST', `/capabilities/${capabilityId}/prices`, { billingItemId: 'itm_menu', pricing: 'fixed' })
    expect(price.status).toBe(201)
    const catalog = await call('GET', `/catalog?offeringId=${offeringId}`)
    expect(catalog.body!.data.offerings[0].capabilities[0].prices[0]).toMatchObject({ unitAmount: '150000', currency: 'USD', available: true })

    expect((await call('POST', `/capabilities/${capabilityId}/starters`, { path: 'starters/nope/starter.yaml', commitSha: repo.sha })).status).toBe(400)
    const starter = await call('POST', `/capabilities/${capabilityId}/starters`, { path: 'starters/restaurant-site/starter.yaml', commitSha: repo.sha })
    expect(starter.status).toBe(201)
    expect((await call('DELETE', `/capabilities/${capabilityId}/starters/${starter.body!.data.id}`)).status).toBe(200)
    expect((await call('DELETE', `/capabilities/${capabilityId}/prices/${price.body!.data.id}`)).status).toBe(200)

    expect((await call('DELETE', `/offerings/${offeringId}`)).status).toBe(409)
    expect((await call('PATCH', `/offerings/${offeringId}`, { baseCapabilityId: null })).status).toBe(200)
    expect((await call('DELETE', `/capabilities/${capabilityId}`)).status).toBe(200)
    expect((await call('DELETE', `/offerings/${offeringId}`)).status).toBe(200)
    expect((await call('GET', `/offerings/${offeringId}`)).status).toBe(404)
  })

  it('selects, previews, generates and answers discovery from the catalog', async () => {
    const { call, sdk, billing, baselines } = await start()
    const seeded = (await call('POST', '/catalog/seed')).body!.data
    const restaurant = seeded.offerings[0]
    const [menu, reservations] = restaurant.capabilities
    await call('POST', `/capabilities/${menu.id}/prices`, { billingItemId: 'itm_menu', pricing: 'fixed' })
    await call('POST', `/capabilities/${reservations.id}/prices`, { billingItemId: 'itm_pre', pricing: 'fixed' })

    const selection = await call('POST', '/selections', {
      engagementId: 'eng_1',
      offeringId: restaurant.id,
      capabilities: [{ capabilityId: reservations.id, quantity: 1 }],
    })
    expect(selection.status).toBe(201)
    const id = selection.body!.data.id as string
    expect((await call('GET', `/selections?engagementId=eng_1`)).body!.data.data).toHaveLength(1)
    const preview = await call('GET', `/selections/${id}/preview`)
    expect(preview.body!.data.totalsByCurrency).toEqual([{ currency: 'USD', amount: '210000' }])

    const generated = await call('POST', `/selections/${id}/generate`, {})
    expect(generated.status).toBe(201)
    expect(generated.body!.data.selection.status).toBe('generated')
    expect(billing.quoteCalls).toHaveLength(1)
    expect(baselines.baselines).toHaveLength(1)
    const replay = await call('POST', `/selections/${id}/generate`, {})
    expect(replay.status).toBe(200)
    expect(replay.body!.data.alreadyGenerated).toBe(true)
    expect(sdk.state.goals).toHaveLength(2)

    const discovery = await call('POST', '/discovery', { offeringId: restaurant.id, inquiry: 'We want table bookings.' })
    expect(discovery.status).toBe(200)
    expect(discovery.body!.data).toMatchObject({ mode: 'catalog-baseline', status: 'draft', requiresHumanReview: true })
    expect(discovery.body!.data.questions.length).toBeGreaterThan(0)
  })

  it('reports a missing host client as 503 and unknown engagements as 404', async () => {
    vi.stubEnv('PROJECTS_API_URL', '')
    const { call } = await start({ host: false })
    const seeded = (await call('POST', '/catalog/seed')).body!.data
    const restaurant = seeded.offerings[0]
    const missingEngagement = await call('POST', '/selections', {
      engagementId: 'eng_missing',
      offeringId: restaurant.id,
      capabilities: [{ capabilityId: restaurant.capabilities[0].id, quantity: 1 }],
    })
    expect(missingEngagement.status).toBe(404)
    const selection = await call('POST', '/selections', {
      engagementId: 'eng_1',
      offeringId: restaurant.id,
      capabilities: [{ capabilityId: restaurant.capabilities[0].id, quantity: 1 }],
    })
    const generate = await call('POST', `/selections/${selection.body!.data.id}/generate`, {})
    expect(generate.status).toBe(503)
    expect(generate.body!.error!.code).toBe('projects/delivery-library-host-unavailable')
  })

  it('denies access when module is disabled, scope is missing, role is operator-read on writes, or org mismatches', async () => {
    const disabled = await start({ moduleEnabled: false })
    const disabledRes = await disabled.call('GET', '/catalog')
    expect(disabledRes.status).toBe(403)
    expect(disabledRes.body!.error!.code).toBe('projects/module-disabled')

    const noScope = await start({ scopeOk: false })
    const noScopeRes = await noScope.call('GET', '/offerings')
    expect(noScopeRes.status).toBe(403)
    expect(noScopeRes.body!.error!.code).toBe('projects/forbidden')

    const unauth = await start({ scopeOk: false, scopeReason: 'unauthenticated' })
    const unauthRes = await unauth.call('GET', '/offerings')
    expect(unauthRes.status).toBe(401)
    expect(unauthRes.body!.error!.code).toBe('projects/unauthorized')

    const readOnly = await start({ authRole: 'operator-read' })
    expect((await readOnly.call('GET', '/catalog')).status).toBe(200)
    const deniedWrite = await readOnly.call('POST', '/offerings', {
      name: 'Blocked',
      kind: 'website',
      description: 'Should be denied for operator-read.',
    })
    expect(deniedWrite.status).toBe(403)
    expect(deniedWrite.body!.error!.code).toBe('projects/forbidden')

    const mismatched = await start({ sessionOrgId: 'org_other' })
    const mismatchedRes = await mismatched.call('GET', '/catalog')
    expect(mismatchedRes.status).toBe(403)
    expect(mismatchedRes.body!.error!.code).toBe('projects/forbidden')
  })

  it('requires the attested user to have edit access for writes', async () => {
    const { call } = await start({ sessionPermissions: ['projects.view'] })
    expect((await call('GET', '/catalog')).status).toBe(200)
    const denied = await call('POST', '/sync', { dryRun: true })
    expect(denied.status).toBe(403)
    expect(denied.body?.error?.code).toBe('projects/forbidden')
  })

  it('gates upstream billing price and quote operations behind provider capability checks', async () => {
    const localClient = deliveryLibraryBilling.createClient()
    expect(localClient.items).toBeUndefined()
    expect(localClient.quotes).toBeUndefined()

    const localApi = await start({ billingMode: 'local-no-items' })
    const seeded = await localApi.call('POST', '/catalog/seed')
    expect(seeded.status).toBe(200)
    const capId = seeded.body!.data.offerings[0].capabilities[0].id as string

    const linkRes = await localApi.call('POST', `/capabilities/${capId}/prices`, {
      billingItemId: 'itm_menu',
      pricing: 'fixed',
    })
    expect(linkRes.status).toBe(502)
    expect(linkRes.body!.error!.code).toBe('projects/billing-unavailable')
  })
})
