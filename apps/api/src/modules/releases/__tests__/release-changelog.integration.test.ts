import express from 'express'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { disconnectDb, prisma } from '../../../db/index.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { generateId } from '../../../platform/ids.js'
import { webhookEventTypeSchema } from '../../webhooks/webhooks.schemas.js'
import * as changes from '../change-entries.service.js'
import * as deployments from '../deployments.service.js'
import * as notes from '../release-notes.service.js'
import { createPublicChangelogRouter } from '../releases.routes.js'
import * as units from '../release-units.service.js'
import * as releases from '../releases.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_changelog_int' }
const ORG = 'org_changelog_int'
const SLUG = 'changelog-acme'
const now = BigInt(Math.floor(Date.now() / 1000))

let tenantId = ''
let projectId = ''
let unitId = ''
let clock = Number(now)

async function ok<T>(
  result: Promise<{ data: T | null; error: { code: string } | null }>
): Promise<T> {
  const { data, error } = await result
  expect(error).toBeNull()
  return data as T
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'public changelog and release webhook events against Postgres',
  () => {
    beforeAll(async () => {
      const tenant = await prisma.tenant.create({
        data: {
          id: generateId('tenant'),
          organizationId: ORG,
          organizationSlug: SLUG,
          createdAt: now,
          updatedAt: now,
        },
      })
      tenantId = tenant.id

      const project = await prisma.project.create({
        data: {
          id: generateId('project'),
          tenantId,
          name: 'Changelog App',
          key: 'CLG',
          slug: 'changelog-app',
          status: 'active',
          health: 'no-signal',
          createdAt: now,
          updatedAt: now,
        },
      })
      projectId = project.id

      const unit = await ok(
        units.create(ORG, projectId, { tagPrefix: 'web-app' }, ACTOR)
      )
      unitId = unit.id

      const eventTypes = [
        'release.published',
        'release.breaking_published',
        'deployment.succeeded',
        'deployment.failed',
        'deployment.rolled_back',
      ]
      for (const eventType of eventTypes) {
        expect(webhookEventTypeSchema.safeParse(eventType).success).toBe(true)
      }

      await prisma.webhookEndpoint.create({
        data: {
          id: generateId('webhookEndpoint'),
          tenantId,
          url: 'https://hooks.example.com/releases',
          eventTypes,
          secret: { encrypted: 'test-secret' },
          enabled: true,
          createdAt: now,
          updatedAt: now,
        },
      })
    })

    afterAll(async () => {
      if (tenantId) {
        await prisma.webhookDelivery.deleteMany({ where: { tenantId } })
        await prisma.webhookEndpoint.deleteMany({ where: { tenantId } })
        await prisma.tenant.deleteMany({ where: { id: tenantId } })
      }
      await disconnectDb()
    })

    it('keeps public route 404 until enabled, serves JSON and feeds once opted in, and enqueues release/deployment webhooks', async () => {
      const app = express()
      app.use('/public/changelog', createPublicChangelogRouter())
      app.use(notFoundHandler)
      app.use(errorHandler)

      await changes.create(
        ORG,
        projectId,
        {
          unit: 'web-app',
          summary: 'Removed legacy v0 endpoint',
          category: 'removed',
          bump: 'minor',
          breaking: true,
          userVisible: true,
          source: 'manual',
        },
        ACTOR
      )

      const draft = await ok(
        releases.prepare(ORG, projectId, { unit: 'web-app' }, ACTOR)
      )
      await ok(
        notes.updateNotes(
          ORG,
          projectId,
          draft.id,
          {
            expectedRevision: draft.revision,
            notes: {
              public: {
                headline: 'Streamlined API surface',
                body: 'Removed deprecated v0 endpoints for clearer auth.',
              },
              internal: { body: 'Internal checklist for CLG-9' },
            },
          },
          ACTOR
        )
      )
      const withNotes = await ok(releases.retrieve(ORG, projectId, draft.id))
      await ok(
        notes.approveNotes(ORG, projectId, draft.id, 'public', ACTOR, {
          expectedRevision: withNotes.revision,
        })
      )
      const approved = await ok(releases.retrieve(ORG, projectId, draft.id))
      const candidate = await ok(
        releases.update(
          ORG,
          projectId,
          draft.id,
          { expectedRevision: approved.revision, status: 'candidate' },
          ACTOR
        )
      )
      const released = await ok(
        releases.update(
          ORG,
          projectId,
          candidate.id,
          {
            expectedRevision: candidate.revision,
            status: 'released',
            commitSha: '1234567890abcdef',
            tag: 'web-app-0.1.0',
          },
          ACTOR
        )
      )

      // Flag is off by default -> 404.
      const beforeOptIn = await request(app).get(
        `/public/changelog/${SLUG}/web-app`
      )
      expect(beforeOptIn.status).toBe(404)

      // Record started production deployment, then update to succeeded.
      const startedDep = await ok(
        deployments.record(
          ORG,
          projectId,
          {
            releaseId: released.id,
            environment: 'production',
            edition: 'cloud',
            provider: 'netlify',
            status: 'started',
            url: 'https://changelog-app.example.com',
            startedAt: (clock += 10),
          },
          ACTOR
        )
      )
      await ok(
        deployments.update(
          ORG,
          projectId,
          startedDep.id,
          { status: 'succeeded', finishedAt: (clock += 5) },
          ACTOR,
          true
        )
      )

      // Enable opt-in public changelog.
      await ok(
        units.update(
          ORG,
          projectId,
          unitId,
          { publicChangelog: true },
          ACTOR,
          true
        )
      )

      const publicJson = await request(app).get(
        `/public/changelog/${SLUG}/web-app`
      )
      expect(publicJson.status).toBe(200)
      expect(publicJson.body.data.items).toHaveLength(1)
      expect(publicJson.body.data.items[0]).toMatchObject({
        version: '0.1.0',
        headline: 'Streamlined API surface',
        body: 'Removed deprecated v0 endpoints for clearer auth.',
      })
      expect(JSON.stringify(publicJson.body)).not.toContain('CLG-9')

      const rssRes = await request(app).get(
        `/public/changelog/${SLUG}/web-app.rss`
      )
      expect(rssRes.status).toBe(200)
      expect(rssRes.text).toContain('0.1.0 — Streamlined API surface')

      const deliveries = await prisma.webhookDelivery.findMany({
        where: { tenantId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
      const types = deliveries.map((d) => d.eventType)
      expect(types).toContain('release.published')
      expect(types).toContain('release.breaking_published')
      expect(types).toContain('deployment.succeeded')
    })
  }
)
