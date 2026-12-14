import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prismaMock,
  tenantsMock,
  projectsMock,
  preferencesMock,
  webhooksMock,
} = vi.hoisted(() => ({
  prismaMock: {
    tenant: { findUnique: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    release: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    releaseUnit: { findFirst: vi.fn() },
    changeEntry: { findMany: vi.fn() },
    deployment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    verification: { findFirst: vi.fn(), findMany: vi.fn() },
    activityEvent: { createMany: vi.fn() },
    $transaction: vi.fn(),
  },
  tenantsMock: {
    resolveTenant: vi.fn(),
    resolveTenantBySlug: vi.fn(),
    resolveOrganizationSlug: vi.fn(),
  },
  projectsMock: {
    resolveProject: vi.fn(),
  },
  preferencesMock: {
    resolveForProject: vi.fn(),
  },
  webhooksMock: {
    enqueueWebhookDeliveries: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma: prismaMock }))
vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../../projects/index.js', () => projectsMock)
vi.mock('../../preferences/index.js', () => preferencesMock)
vi.mock('../../webhooks/index.js', () => webhooksMock)
vi.mock('../release-readiness.js', () => ({
  readiness: vi.fn(async () => ({ state: 'ready', items: [] })),
  blockingLabels: () => [],
}))
vi.mock('../release-adoption.js', () => ({
  onReleased: vi.fn(async () => ({})),
  moveIssuesOnProduction: vi.fn(async () => []),
}))
vi.mock('../../delivery/index.js', () => ({
  updateDecisionReferences: vi.fn(async () => ({ data: null, error: null })),
}))
vi.mock('../release-freeze.js', () => ({
  activeFreeze: vi.fn(async () => null),
  freezeErrorParams: vi.fn(() => ({})),
  freezeWarning: vi.fn(() => ''),
}))
vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession: () => (
    _req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ) => next(),
  getSessionUserId: () => 'usr_1',
}))

import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import {
  WEBHOOK_EVENT_TYPES,
  webhookEventTypeSchema,
} from '../../webhooks/webhooks.schemas.js'
import * as changelog from '../release-changelog.service.js'
import * as deployments from '../deployments.service.js'
import { createPublicChangelogRouter } from '../releases.routes.js'
import * as releases from '../releases.service.js'

import * as releaseUnits from '../release-units.service.js'
import { emitReleasePublishedEvents } from '../release-events.js'
import { createReleaseUnitBodySchema } from '../releases.schemas.js'

const TENANT = { id: 'ten_1', organizationId: 'org_1', organizationSlug: 'acme' }
const PROJECT = { id: 'prj_1', name: 'Billing Engine', slug: 'billing' }
const ACTOR = { type: 'user' as const, id: 'usr_1' }

function unitRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'unit_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    softwareEntityId: 'sw_1',
    packageName: '@acme/billing',
    repositoryId: null,
    sourcePath: null,
    distribution: 'npm',
    tagPrefix: 'billing',
    releasePolicy: 'manual',
    deployConfig: null,
    notesTemplate: null,
    publicChangelog: true,
    createdAt: 1_700_000_000n,
    updatedAt: 1_700_000_000n,
    project: PROJECT,
    ...overrides,
  }
}

function makeChangelogRow(overrides: {
  id: string
  version: string
  releasedAt: bigint
  headline?: string
  body?: string
  state?: 'approved' | 'draft'
  extraNotes?: Record<string, unknown>
}) {
  return {
    id: overrides.id,
    name: `Billing ${overrides.version}`,
    version: overrides.version,
    releaseDate: overrides.releasedAt,
    releasedAt: overrides.releasedAt,
    createdAt: overrides.releasedAt,
    notes: {
      public: {
        state: overrides.state ?? 'approved',
        headline: overrides.headline ?? `Release ${overrides.version}`,
        body: overrides.body ?? `Public body for ${overrides.version}`,
      },
      internal: { body: 'SECRET INTERNAL NOTE DO NOT EXPOSE PROJ-42' },
      ...(overrides.extraNotes ?? {}),
    },
    deployments: [{ startedAt: overrides.releasedAt }],
  }
}

function buildPublicApp() {
  const app = express()
  app.use('/public/changelog', createPublicChangelogRouter())
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

describe('release changelog, feeds, and webhooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.tenant.findUnique.mockResolvedValue({ publicSharingMode: 'allow', publicSharingTeamIds: [] })
    prismaMock.projectTeam.findMany.mockResolvedValue([])
    tenantsMock.resolveTenant.mockResolvedValue(TENANT)
    tenantsMock.resolveTenantBySlug.mockResolvedValue(TENANT)
    tenantsMock.resolveOrganizationSlug.mockResolvedValue('acme')
    projectsMock.resolveProject.mockResolvedValue(PROJECT)
    preferencesMock.resolveForProject.mockResolvedValue([])
    webhooksMock.enqueueWebhookDeliveries.mockResolvedValue(1)
  })

  it('filters whats-new to released Releases with approved public notes, orders newest first, and respects limit', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(unitRow())
    prismaMock.release.findMany.mockResolvedValue([
      makeChangelogRow({
        id: 'rel_unapproved',
        version: '0.4.0',
        releasedAt: 1_700_000_400n,
        state: 'draft',
      }),
      makeChangelogRow({
        id: 'rel_newest',
        version: '0.3.0',
        releasedAt: 1_700_000_300n,
        headline: 'Faster invoices',
        body: 'Invoices now generate in half the time.',
      }),
      {
        id: 'rel_no_notes',
        name: 'Billing 0.2.5',
        version: '0.2.5',
        releaseDate: 1_700_000_250n,
        releasedAt: 1_700_000_250n,
        createdAt: 1_700_000_250n,
        notes: null,
        deployments: [{ startedAt: 1_700_000_250n }],
      },
      makeChangelogRow({
        id: 'rel_older',
        version: '0.2.0',
        releasedAt: 1_700_000_200n,
        headline: 'Initial billing engine',
        body: 'First public release.',
      }),
    ])

    const result = await changelog.whatsNew('org_1', 'prj_1', 'billing', {
      limit: 1,
    })

    expect(result.error).toBeNull()
    expect(prismaMock.release.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          releaseUnitId: 'unit_1',
          status: 'released',
          deployments: {
            some: { environment: 'production', status: 'succeeded' },
          },
        }),
      })
    )
    expect(result.data).toEqual({
      unitId: 'unit_1',
      unitKey: 'billing',
      projectName: 'Billing Engine',
      items: [
        {
          id: 'rel_newest',
          version: '0.3.0',
          date: 1_700_000_300,
          headline: 'Faster invoices',
          body: 'Invoices now generate in half the time.',
        },
      ],
      hasMore: true,
    })
  })

  it('returns 404 from public changelog route when publicChangelog flag is false or unit missing', async () => {
    // Query filters publicChangelog: true in DB, so disabled units resolve to null.
    prismaMock.releaseUnit.findFirst.mockResolvedValue(null)

    const app = buildPublicApp()
    const res = await request(app).get('/public/changelog/acme/billing')

    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('projects/release-unit-not-found')
    expect(prismaMock.releaseUnit.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'ten_1',
          publicChangelog: true,
        }),
      })
    )
  })

  it('hides every anonymous representation and does not read releases when the workspace blocks public sharing', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(unitRow())
    prismaMock.tenant.findUnique.mockResolvedValue({ publicSharingMode: 'off', publicSharingTeamIds: [] })
    const app = buildPublicApp()
    for (const suffix of ['', '.rss', '.atom', '.json']) {
      const result = await request(app).get(`/public/changelog/acme/billing${suffix}`)
      expect(result.status).toBe(404)
      expect(result.headers['cache-control']).toBe('no-store')
    }
    expect(prismaMock.release.findMany).not.toHaveBeenCalled()
  })

  it('keeps signed-in What’s New available and grants anonymous access only to the allowed active lead', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(unitRow())
    prismaMock.release.findMany.mockResolvedValue([])
    prismaMock.tenant.findUnique.mockResolvedValue({
      publicSharingMode: 'approved-lead-teams', publicSharingTeamIds: ['owner-team'],
    })
    const app = buildPublicApp()
    expect((await request(app).get('/public/changelog/acme/billing')).status).toBe(404)
    expect((await changelog.whatsNew('org_1', 'prj_1', 'billing')).error).toBeNull()
    prismaMock.projectTeam.findMany.mockResolvedValueOnce([{
      teamId: 'owner-team', team: { status: 'active', retiredAt: null },
    }])
    expect((await request(app).get('/public/changelog/acme/billing')).status).toBe(200)
    expect(prismaMock.projectTeam.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: 'ten_1', projectId: 'prj_1', role: 'lead' },
    }))
  })

  it('blocks new opt-ins and does not advertise public URLs in release webhooks when disabled', async () => {
    prismaMock.tenant.findUnique.mockResolvedValue({ publicSharingMode: 'off', publicSharingTeamIds: [] })
    const create = await releaseUnits.create('org_1', 'prj_1',
      createReleaseUnitBodySchema.parse({ tagPrefix: 'billing', publicChangelog: true }), ACTOR)
    const update = await releaseUnits.update('org_1', 'prj_1', 'unit_1', { publicChangelog: true }, ACTOR)
    expect(create.error?.code).toBe('projects/public-sharing-blocked')
    expect(update.error?.code).toBe('projects/public-sharing-blocked')
    await emitReleasePublishedEvents({
      organizationId: 'org_1', tenantId: 'ten_1', projectId: 'prj_1',
      release: { id: 'rel', version: '1.0.0' },
      unit: { id: 'unit_1', tagPrefix: 'billing', publicChangelog: true },
      hasBreakingChanges: false, time: 1700000000,
    })
    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({ url: '/projects/prj_1/releases/rel' }),
    }))
  })

  it('serves JSON, RSS 2.0, Atom 1.0, and JSON Feed 1.0 without leaking internal fields', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(
      unitRow({ publicChangelog: true })
    )
    prismaMock.release.findMany.mockResolvedValue([
      makeChangelogRow({
        id: 'rel_2',
        version: '0.2.0',
        releasedAt: 1_700_000_200n,
        headline: 'Zero-downtime exports',
        body: 'Export PDFs without blocking worker queues.',
      }),
      makeChangelogRow({
        id: 'rel_1',
        version: '0.1.0',
        releasedAt: 1_700_000_100n,
        headline: 'Initial launch',
        body: 'Launched core billing API.',
      }),
    ])

    const app = buildPublicApp()

    const jsonRes = await request(app).get('/public/changelog/acme/billing')
    expect(jsonRes.status).toBe(200)
    expect(jsonRes.headers['ratelimit']).toBeDefined()
    expect(jsonRes.body.data).toEqual({
      object: 'projects.public_changelog',
      organizationSlug: 'acme',
      unitKey: 'billing',
      projectName: 'Billing Engine',
      items: [
        {
          version: '0.2.0',
          date: 1_700_000_200,
          headline: 'Zero-downtime exports',
          body: 'Export PDFs without blocking worker queues.',
        },
        {
          version: '0.1.0',
          date: 1_700_000_100,
          headline: 'Initial launch',
          body: 'Launched core billing API.',
        },
      ],
    })
    const serializedJson = JSON.stringify(jsonRes.body)
    expect(serializedJson).not.toContain('SECRET INTERNAL NOTE')
    expect(serializedJson).not.toContain('PROJ-42')
    expect(serializedJson).not.toContain('billOfMaterials')
    expect(serializedJson).not.toContain('standardsSnapshot')

    // Parse RSS 2.0 back and validate elements.
    const rssRes = await request(app).get('/public/changelog/acme/billing.rss')
    expect(rssRes.status).toBe(200)
    expect(rssRes.headers['content-type']).toContain('application/rss+xml')
    expect(rssRes.text).toMatch(/<rss[^>]+version="2\.0"/)
    expect(rssRes.text).toContain('<title>Billing Engine changelog</title>')
    expect(rssRes.text).toContain(
      '<title><![CDATA[0.2.0 — Zero-downtime exports]]></title>'
    )
    expect(rssRes.text).toContain(
      '<description><![CDATA[Zero-downtime exports]]></description>'
    )
    expect(rssRes.text).toContain(
      '<content:encoded><![CDATA[Export PDFs without blocking worker queues.]]></content:encoded>'
    )
    expect(rssRes.text).not.toContain('SECRET INTERNAL NOTE')

    // Parse Atom 1.0 back and validate entries.
    const atomRes = await request(app).get('/public/changelog/acme/billing.atom')
    expect(atomRes.status).toBe(200)
    expect(atomRes.headers['content-type']).toContain('application/atom+xml')
    expect(atomRes.text).toContain('xmlns="http://www.w3.org/2005/Atom"')
    expect(atomRes.text).toContain('<title>Billing Engine changelog</title>')
    expect(atomRes.text).toContain(
      '<title type="html"><![CDATA[0.2.0 — Zero-downtime exports]]></title>'
    )
    expect(atomRes.text).toContain(
      '<content type="html"><![CDATA[Export PDFs without blocking worker queues.]]></content>'
    )
    expect(atomRes.text).not.toContain('PROJ-42')

    // Parse JSON Feed 1.0 back cleanly.
    const jfeedRes = await request(app).get('/public/changelog/acme/billing.json')
    expect(jfeedRes.status).toBe(200)
    expect(jfeedRes.headers['content-type']).toContain('application/feed+json')
    const parsedFeed = JSON.parse(jfeedRes.text)
    expect(parsedFeed.version).toBe('https://jsonfeed.org/version/1')
    expect(parsedFeed.title).toBe('Billing Engine changelog')
    expect(parsedFeed.items).toHaveLength(2)
    expect(parsedFeed.items[0]).toMatchObject({
      title: '0.2.0 — Zero-downtime exports',
      summary: 'Zero-downtime exports',
      content_html: 'Export PDFs without blocking worker queues.',
    })
  })

  it('lists and validates all Phase 19 webhook event names in webhook schema', () => {
    const required = [
      'release.published',
      'release.breaking_published',
      'deployment.succeeded',
      'deployment.failed',
      'deployment.rolled_back',
    ] as const
    for (const eventName of required) {
      expect(WEBHOOK_EVENT_TYPES).toContain(eventName)
      expect(webhookEventTypeSchema.parse(eventName)).toBe(eventName)
    }
  })

  it('emits release.published and release.breaking_published once on transition to released', async () => {
    const existing = {
      id: 'rel_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      releaseUnitId: 'unit_1',
      name: 'Billing 0.3.0',
      description: null,
      version: '0.3.0',
      channel: 'stable',
      status: 'candidate',
      commitSha: 'abcdef1234567',
      tag: 'billing-0.3.0',
      buildNumber: null,
      artifact: null,
      billOfMaterials: null,
      standardsSnapshot: null,
      notes: null,
      approvedByUserId: null,
      approvedAt: null,
      publishedAt: null,
      startDate: null,
      releaseDate: null,
      releasedAt: null,
      revision: 2,
      createdAt: 1_700_000_000n,
      updatedAt: 1_700_000_000n,
    }
    const released = {
      ...existing,
      status: 'released',
      releasedAt: 1_700_000_500n,
      publishedAt: 1_700_000_500n,
      revision: 3,
    }
    prismaMock.release.findFirst.mockResolvedValue(existing)
    prismaMock.releaseUnit.findFirst.mockResolvedValue(unitRow())
    prismaMock.$transaction.mockImplementation(async (fn) => {
      return fn({
        release: {
          updateMany: vi.fn(async () => ({ count: 1 })),
          findFirst: vi.fn(async () => released),
        },
        activityEvent: { createMany: vi.fn() },
        workItemDevelopmentLink: { findMany: vi.fn(async () => []) },
      })
    })
    prismaMock.changeEntry.findMany.mockResolvedValue([
      { id: 'ce_1', breaking: true },
    ])

    const res = await releases.update(
      'org_1',
      'prj_1',
      'rel_1',
      { expectedRevision: 2, status: 'released' },
      ACTOR
    )
    expect(res.error).toBeNull()
    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledTimes(2)
    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        tenantId: 'ten_1',
        type: 'release.published',
        subjectType: 'release',
        subjectId: 'rel_1',
        payload: expect.objectContaining({
          releaseId: 'rel_1',
          releaseUnitId: 'unit_1',
          projectId: 'prj_1',
          unitKey: 'billing',
          version: '0.3.0',
          environment: null,
          edition: null,
          url: '/changelog/acme/billing',
          time: 1_700_000_500,
        }),
      })
    )
    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        tenantId: 'ten_1',
        type: 'release.breaking_published',
        subjectType: 'release',
        subjectId: 'rel_1',
      })
    )
  })

  it('does not emit release.breaking_published when release has no breaking change entries', async () => {
    const existing = {
      id: 'rel_2',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      releaseUnitId: 'unit_1',
      name: 'Billing 0.3.1',
      description: null,
      version: '0.3.1',
      channel: 'stable',
      status: 'candidate',
      commitSha: 'abcdef1234567',
      tag: 'billing-0.3.1',
      buildNumber: null,
      artifact: null,
      billOfMaterials: null,
      standardsSnapshot: null,
      notes: null,
      approvedByUserId: null,
      approvedAt: null,
      publishedAt: null,
      startDate: null,
      releaseDate: null,
      releasedAt: null,
      revision: 1,
      createdAt: 1_700_000_000n,
      updatedAt: 1_700_000_000n,
    }
    prismaMock.release.findFirst.mockResolvedValue(existing)
    prismaMock.releaseUnit.findFirst.mockResolvedValue(
      unitRow({ publicChangelog: false })
    )
    prismaMock.$transaction.mockImplementation(async (fn) => {
      return fn({
        release: {
          updateMany: vi.fn(async () => ({ count: 1 })),
          findFirst: vi.fn(async () => ({
            ...existing,
            status: 'released',
            releasedAt: 1_700_000_600n,
          })),
        },
        activityEvent: { createMany: vi.fn() },
        workItemDevelopmentLink: { findMany: vi.fn(async () => []) },
      })
    })
    prismaMock.changeEntry.findMany.mockResolvedValue([
      { id: 'ce_2', breaking: false },
    ])

    await releases.update(
      'org_1',
      'prj_1',
      'rel_2',
      { expectedRevision: 1, status: 'released' },
      ACTOR
    )

    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledTimes(1)
    expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'release.published',
        payload: expect.objectContaining({
          url: '/projects/prj_1/releases/rel_2',
        }),
      })
    )
  })

  it('emits deployment.succeeded, deployment.failed, and deployment.rolled_back once per status transition', async () => {
    prismaMock.releaseUnit.findFirst.mockResolvedValue(unitRow())
    prismaMock.release.findFirst.mockResolvedValue({
      id: 'rel_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      releaseUnitId: 'unit_1',
      version: '0.3.0',
    })

    for (const [nextStatus, expectedEvent] of [
      ['succeeded', 'deployment.succeeded'],
      ['failed', 'deployment.failed'],
      ['rolled-back', 'deployment.rolled_back'],
    ] as const) {
      webhooksMock.enqueueWebhookDeliveries.mockClear()
      const existingDep = {
        id: 'dep_1',
        tenantId: 'ten_1',
        releaseId: 'rel_1',
        environment: 'production',
        edition: 'cloud',
        provider: 'netlify',
        providerDeployId: 'nd_1',
        url: 'https://deploy.example.com/1',
        status: 'started',
        actorUserId: 'usr_1',
        actorExecutionId: null,
        replacesDeploymentId: null,
        startedAt: 1_700_000_000n,
        finishedAt: null,
        verificationId: null,
        createdAt: 1_700_000_000n,
        updatedAt: 1_700_000_000n,
        release: {
          id: 'rel_1',
          projectId: 'prj_1',
          version: '0.3.0',
          releaseUnitId: 'unit_1',
          status: 'released',
        },
      }
      prismaMock.deployment.findFirst.mockResolvedValue(existingDep)
      prismaMock.$transaction.mockImplementation(async (fn) => {
        return fn({
          deployment: {
            update: vi.fn(async () => ({
              ...existingDep,
              status: nextStatus,
            })),
            updateMany: vi.fn(),
          },
          activityEvent: { createMany: vi.fn() },
        })
      })

      const res = await deployments.update(
        'org_1',
        'prj_1',
        'dep_1',
        { status: nextStatus },
        ACTOR,
        true
      )
      expect(res.error).toBeNull()
      expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledTimes(1)
      expect(webhooksMock.enqueueWebhookDeliveries).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: 'ten_1',
          type: expectedEvent,
          subjectType: 'deployment',
          subjectId: 'dep_1',
          payload: expect.objectContaining({
            organizationId: 'org_1',
            projectId: 'prj_1',
            releaseUnitId: 'unit_1',
            releaseId: 'rel_1',
            deploymentId: 'dep_1',
            unitKey: 'billing',
            version: '0.3.0',
            environment: 'production',
            edition: 'cloud',
            url: 'https://deploy.example.com/1',
          }),
        })
      )
    }

    // Re-applying the same status does not emit again.
    webhooksMock.enqueueWebhookDeliveries.mockClear()
    const alreadySucceeded = {
      id: 'dep_1',
      tenantId: 'ten_1',
      releaseId: 'rel_1',
      environment: 'production',
      edition: 'cloud',
      provider: 'netlify',
      providerDeployId: 'nd_1',
      url: 'https://deploy.example.com/1',
      status: 'succeeded',
      actorUserId: 'usr_1',
      actorExecutionId: null,
      replacesDeploymentId: null,
      startedAt: 1_700_000_000n,
      finishedAt: 1_700_000_100n,
      verificationId: null,
      createdAt: 1_700_000_000n,
      updatedAt: 1_700_000_100n,
      release: {
        id: 'rel_1',
        projectId: 'prj_1',
        version: '0.3.0',
        releaseUnitId: 'unit_1',
        status: 'released',
      },
    }
    prismaMock.deployment.findFirst.mockResolvedValue(alreadySucceeded)
    prismaMock.$transaction.mockImplementation(async (fn) => {
      return fn({
        deployment: {
          update: vi.fn(async () => alreadySucceeded),
          updateMany: vi.fn(),
        },
        activityEvent: { createMany: vi.fn() },
      })
    })
    await deployments.update(
      'org_1',
      'prj_1',
      'dep_1',
      { status: 'succeeded' },
      ACTOR,
      true
    )
    expect(webhooksMock.enqueueWebhookDeliveries).not.toHaveBeenCalled()
  })
})
