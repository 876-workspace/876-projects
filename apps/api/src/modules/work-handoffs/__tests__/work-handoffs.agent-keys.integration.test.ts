import request from 'supertest'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { resolveModuleEntitlements } from '../../../platform/module-entitlements.js'
import { nowUnixSeconds } from '../../../platform/timestamps.js'
import { updateModuleState } from '../../module-state/index.js'
import { AGENT_ROUTES, agentClient, handOver } from './agent-fixture.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const REFUSED = {
  data: null,
  error: {
    code: 'projects/handoff-key-invalid',
    message: 'This key does not work. Ask for a new prompt.',
  },
}
const DAY = 86_400

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'handoff keys (real Postgres)',
  () => {
    const app = createApp()
    const agent = agentClient(app)
    let workspace: Workspace
    let briefs: { id: string }[]
    let other: { id: string }

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { project } = workspace
      const plan = await workspace.createPlan(project, 'Cloud work')
      const place = async (number: number) =>
        workspace.createPhaseBrief(plan, number, `Part ${number}`, [
          await workspace.createIssue(project, `Part ${number}`),
        ])
      briefs = [await place(1), await place(2)]
      other = await place(3)
    })
    afterEach(() => {
      vi.unstubAllEnvs()
    })
    afterAll(() => disconnectDb())

    const setHandoff = (id: string, data: object) =>
      prisma.workHandoff.update({ where: { id }, data })

    /** One bad key for each way a key can fail. */
    const badKeys: Record<string, () => Promise<string | null>> = {
      'no key': async () => null,
      'a wrong key': async () => `pjho_${'x'.repeat(43)}`,
      'a key with the wrong prefix': async () => {
        const { key } = await handOver(app, workspace, briefs)
        return key.replace('pjho_', 'pjdt_')
      },
      'a delegation token': async () => `pjdt_${'x'.repeat(43)}`,
      'a revoked key': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await request(app)
          .post(`${workspace.base}/${handoff.id}/key/revoke`)
          .set(SERVICE_HEADERS)
          .expect(200)
        return key
      },
      'a replaced key': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await request(app)
          .post(`${workspace.base}/${handoff.id}/key`)
          .set(SERVICE_HEADERS)
          .expect(200)
        return key
      },
      'an expired key': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await setHandoff(handoff.id, { keyExpiresAt: BigInt(nowUnixSeconds()) })
        return key
      },
      'the key of a closed handoff': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await request(app)
          .post(`${workspace.base}/${handoff.id}/close`)
          .set(SERVICE_HEADERS)
          .expect(200)
        return key
      },
      'the key of a handoff closed without revoking it': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await setHandoff(handoff.id, {
          status: 'closed',
          closeReason: 'closed',
          closedAt: BigInt(nowUnixSeconds()),
        })
        return key
      },
      'the key of a handoff that finished over a day ago': async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        await setHandoff(handoff.id, {
          status: 'closed',
          closeReason: 'finished',
          closedAt: BigInt(nowUnixSeconds() - DAY),
        })
        return key
      },
    }

    for (const [name, badKey] of Object.entries(badKeys)) {
      it(`refuses ${name} on every route with the same answer`, async () => {
        const key = await badKey()
        for (const { method, path } of AGENT_ROUTES) {
          const response = await agent(method, path, { key })
          expect(response.status, `${method} ${path}`).toBe(401)
          expect(response.body).toEqual(REFUSED)
        }
        const unknownPath = await agent('get', '/handoff/anything', { key })
        expect(unknownPath.status).toBe(401)
        expect(unknownPath.body).toEqual(REFUSED)
        expect(
          await prisma.execution.count({
            where: { tenantId: workspace.tenantId },
          })
        ).toBe(0)
      })
    }

    it('accepts a good key on every route', async () => {
      const { key } = await handOver(app, workspace, briefs)
      for (const { method, path } of AGENT_ROUTES) {
        const response = await agent(method, path, { key })
        expect(response.status, `${method} ${path}`).toBe(200)
      }
    })

    it('keeps the key of one handoff out of another', async () => {
      const mine = await handOver(app, workspace, briefs)
      const theirs = await handOver(app, workspace, [other])

      for (const { method, path } of AGENT_ROUTES) {
        const response = await agent(method, path, { key: theirs.key })
        expect(response.status, `${method} ${path}`).toBe(200)
        expect(response.text).not.toContain('Part 1')
        expect(response.text).not.toContain('Part 2')
      }
      // Item 2 exists only in the first handoff.
      for (const { method, path } of AGENT_ROUTES) {
        if (!path.includes('/items/')) continue
        const response = await agent(method, path.replace('/1/', '/2/'), {
          key: theirs.key,
        })
        expect([401, 404]).toContain(response.status)
        expect(response.text).not.toContain('Part 2')
      }
      const untouched = await prisma.workHandoff.findUniqueOrThrow({
        where: { id: mine.handoff.id },
        include: { items: true },
      })
      expect(untouched.lastContactAt).toBeNull()
      expect(untouched.items.map(({ status }) => status)).toEqual([
        'waiting',
        'waiting',
      ])
    })

    it('refuses a handoff key on ordinary routes', async () => {
      // A bearer credential on these routes is read as a signed-in session.
      vi.stubEnv('LOCAL_AUTH_SECRET', 'fake-signing-secret-for-this-test-only')
      const { handoff, key } = await handOver(app, workspace, briefs)
      const organization = `/v1/organizations/${workspace.organizationId}`
      for (const path of [
        `${organization}/projects`,
        `${organization}/issues`,
        `${organization}/delivery/agent-sessions`,
        workspace.base,
        `${workspace.base}/${handoff.id}`,
      ]) {
        const response = await agent('get', path, { key })
        expect(response.status, path).toBe(401)
        expect(response.text).not.toContain(key)
      }
      for (const header of ['x-876-service-token', 'x-internal-key']) {
        const response = await request(app)
          .get(`${organization}/projects`)
          .set(header, key)
        expect(response.status, header).toBe(401)
      }
    })

    it('refuses the service token of the platform', async () => {
      await handOver(app, workspace, briefs)
      const response = await request(app).get('/handoff').set(SERVICE_HEADERS)
      expect(response.status).toBe(401)
      expect(response.body).toEqual(REFUSED)
    })

    it.each([
      ['a query', (key: string) => ({ path: `/handoff?key=${key}` })],
      [
        'a header without Bearer',
        (key: string) => ({ path: '/handoff', authorization: key }),
      ],
    ])('does not take a key from %s', async (_name, build) => {
      const { key } = await handOver(app, workspace, briefs)
      const { path, authorization } = build(key) as {
        path: string
        authorization?: string
      }
      const call = request(app).get(path)
      if (authorization) call.set('Authorization', authorization)
      expect((await call).status).toBe(401)
    })

    describe('modules', () => {
      it('refuses a good key when the organization turned delivery off', async () => {
        const { key } = await handOver(app, workspace, briefs)
        const off = await updateModuleState(
          workspace.organizationId,
          'delivery',
          false,
          null
        )
        expect(off.error).toBeNull()
        for (const { method, path } of AGENT_ROUTES)
          expect((await agent(method, path, { key })).status, path).toBe(403)
      })

      it.each([
        ['the plan has no delivery module', [], 403],
        ['the modules cannot be read', null, 503],
      ])('refuses a good key when %s', async (_name, modules, status) => {
        const { key } = await handOver(app, workspace, briefs)
        for (const { method, path } of AGENT_ROUTES) {
          vi.mocked(resolveModuleEntitlements).mockResolvedValueOnce(modules)
          const response = await agent(method, path, { key })
          expect(response.status, path).toBe(status)
        }
      })
    })

    it('serves a request without client headers, whatever clients must be', async () => {
      const { key } = await handOver(app, workspace, briefs)
      vi.stubEnv('PROJECTS_MIN_CLIENT_REVISION', 'r999')
      vi.stubEnv('PROJECTS_MIN_CLIENT_VERSION', '99.0.0')
      expect((await agent('get', '/handoff', { key })).status).toBe(200)
    })

    describe('rate limit', () => {
      it('refuses request 61 of a minute and serves the next minute', async () => {
        const { handoff, key } = await handOver(app, workspace, briefs)
        const first = await Promise.all(
          Array.from({ length: 60 }, () => agent('get', '/handoff', { key }))
        )
        expect(first.map(({ status }) => status)).toEqual(Array(60).fill(200))
        await setHandoff(handoff.id, { lastContactAt: 1n })

        const over = await agent('get', '/handoff', { key })
        expect(over.status).toBe(429)
        expect(over.body.error.code).toBe('projects/rate-limited')
        const wait = Number(over.headers['retry-after'])
        expect(wait).toBeGreaterThan(0)
        expect(wait).toBeLessThanOrEqual(60)
        const refused = await prisma.workHandoff.findUniqueOrThrow({
          where: { id: handoff.id },
        })
        expect(refused.lastContactAt).toBe(1n)

        await setHandoff(handoff.id, {
          rateWindowAt: BigInt(nowUnixSeconds() - 60),
        })
        expect((await agent('get', '/handoff', { key })).status).toBe(200)
      })
    })
  }
)
