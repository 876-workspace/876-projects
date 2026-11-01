import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as tenants from '../../tenants/index.js'
import express from 'express'
import { createCoordinationInternalRouter } from '../../coordination/coordination.internal-routes.js'
import {
  computeCadenceState,
  processCadenceReminders,
} from '../../coordination/update-cadence.service.js'

const orgA = 'org_cadence_test_a'
const now = Math.floor(Date.now() / 1000)
let tenantA = ''
let seq = 0

async function newProject(
  tenantId: string,
  name: string,
  opts: {
    cadence?: string
    leadUserId?: string | null
    createdAt?: number
  } = {}
) {
  seq += 1
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name,
      key: `CAD${seq}`.slice(0, 10),
      slug: `cad-${seq}-${id.slice(-4)}`,
      updateCadence: opts.cadence ?? 'off',
      leadUserId: opts.leadUserId ?? null,
      createdAt: BigInt(opts.createdAt ?? now),
      updatedAt: BigInt(opts.createdAt ?? now),
    },
  })
  return id
}

async function newInitiative(
  tenantId: string,
  name: string,
  opts: {
    cadence?: string
    ownerUserId?: string | null
    createdAt?: number
  } = {}
) {
  seq += 1
  const id = generateId('initiative')
  await prisma.initiative.create({
    data: {
      id,
      tenantId,
      name,
      slug: `init-cad-${seq}-${id.slice(-4)}`,
      updateCadence: opts.cadence ?? 'off',
      ownerUserId: opts.ownerUserId ?? null,
      createdAt: BigInt(opts.createdAt ?? now),
      updatedAt: BigInt(opts.createdAt ?? now),
    },
  })
  return id
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Update cadence in PostgreSQL',
  () => {
    beforeAll(async () => {
      const stale = await prisma.tenant.findFirst({
        where: { organizationId: orgA },
        select: { id: true },
      })
      if (stale) {
        await prisma.notification.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.statusUpdate.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.project.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.initiative.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.tenant.deleteMany({
          where: { organizationId: orgA },
        })
      }
      tenantA = (await tenants.ensure(orgA)).data!.id
    })

    afterAll(async () => {
      const stale = await prisma.tenant.findFirst({
        where: { organizationId: orgA },
        select: { id: true },
      })
      if (stale) {
        await prisma.notification.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.statusUpdate.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.project.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.initiative.deleteMany({
          where: { tenantId: stale.id },
        })
        await prisma.tenant.deleteMany({
          where: { organizationId: orgA },
        })
      }
    })

    it('computes pure derived cadence state correctly', () => {
      // Off
      const off = computeCadenceState('off', 1000, null, 2000)
      expect(off.cadence).toBe('off')
      expect(off.nextUpdateDue).toBeNull()
      expect(off.updateStale).toBe(false)

      // Weekly without published update (uses createdAt)
      const weekly = computeCadenceState('weekly', 1000, null, 1000 + 7 * 86_400 - 1)
      expect(weekly.nextUpdateDue).toBe(1000 + 7 * 86_400)
      expect(weekly.updateStale).toBe(false)

      const weeklyOverdue = computeCadenceState('weekly', 1000, null, 1000 + 7 * 86_400)
      expect(weeklyOverdue.updateStale).toBe(true)

      // Biweekly with published update (uses publishedAt)
      const biweekly = computeCadenceState('biweekly', 1000, 5000, 5000 + 14 * 86_400 - 1)
      expect(biweekly.nextUpdateDue).toBe(5000 + 14 * 86_400)
      expect(biweekly.updateStale).toBe(false)

      const biweeklyOverdue = computeCadenceState('biweekly', 1000, 5000, 5000 + 14 * 86_400 + 10)
      expect(biweeklyOverdue.updateStale).toBe(true)
    })

    it('creates reminder Notifications when due, is idempotent, and reports projects without lead', async () => {
      const leadUser = 'usr_lead_cadence_1'
      const ownerUser = 'usr_owner_cadence_1'

      // 1. Project with lead, overdue
      const prjWithLead = await newProject(tenantA, 'Project With Lead', {
        cadence: 'weekly',
        leadUserId: leadUser,
        createdAt: now - 8 * 86_400, // 8 days ago -> overdue for weekly (7d)
      })

      // 2. Project without lead, overdue -> should NOT send notification, reports in count
      await newProject(tenantA, 'Project No Lead', {
        cadence: 'weekly',
        leadUserId: null,
        createdAt: now - 8 * 86_400,
      })

      // 3. Initiative with owner, overdue
      const initWithOwner = await newInitiative(tenantA, 'Initiative With Owner', {
        cadence: 'monthly',
        ownerUserId: ownerUser,
        createdAt: now - 35 * 86_400, // 35 days ago -> overdue for monthly (30d)
      })

      // 4. Initiative without owner, overdue
      await newInitiative(tenantA, 'Initiative No Owner', {
        cadence: 'monthly',
        ownerUserId: null,
        createdAt: now - 35 * 86_400,
      })

      // Run reminders
      const firstRun = await processCadenceReminders(now)
      expect(firstRun.remindersSent).toBe(2)
      expect(firstRun.projectsWithoutLead).toBe(1)
      expect(firstRun.initiativesWithoutOwner).toBe(1)

      // Verify created notifications
      const notifications = await prisma.notification.findMany({
        where: { tenantId: tenantA },
      })
      expect(notifications).toHaveLength(2)
      const prjNotif = notifications.find((n) => n.subjectId === prjWithLead)
      expect(prjNotif).toBeDefined()
      expect(prjNotif?.userId).toBe(leadUser)
      expect(prjNotif?.dedupeKey).toContain(`update-reminder:project:${prjWithLead}:`)

      const initNotif = notifications.find((n) => n.subjectId === initWithOwner)
      expect(initNotif).toBeDefined()
      expect(initNotif?.userId).toBe(ownerUser)
      expect(initNotif?.dedupeKey).toContain(`update-reminder:initiative:${initWithOwner}:`)

      // Re-run reminders: should be idempotent and send 0 new reminders
      const secondRun = await processCadenceReminders(now)
      expect(secondRun.remindersSent).toBe(0)
      expect(secondRun.projectsWithoutLead).toBe(1)
      expect(secondRun.initiativesWithoutOwner).toBe(1)

      // Verify no duplicate notifications created
      const notifCount = await prisma.notification.count({
        where: { tenantId: tenantA },
      })
      expect(notifCount).toBe(2)
    })

    it('exposes the internal cron route for reminders', async () => {
      process.env.CRON_SECRET = 'test-cron-secret'
      const app = express()
      app.use(express.json())
      app.use('/internal', createCoordinationInternalRouter())

      const server = app.listen(0)
      await new Promise<void>((resolve) => server.once('listening', resolve))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('No port')

      try {
        // Without auth: rejected
        const denied = await fetch(
          `http://127.0.0.1:${address.port}/internal/updates/reminders`,
          { method: 'GET' }
        )
        expect(denied.status).toBe(401)

        // With cron secret authorization header (requireInternalKeyOrCron pattern)
        const allowed = await fetch(
          `http://127.0.0.1:${address.port}/internal/updates/reminders`,
          {
            method: 'GET',
            headers: { authorization: 'Bearer test-cron-secret' },
          }
        )
        expect(allowed.status).toBe(200)
        const json = (await allowed.json()) as any
        expect(json.data).toHaveProperty('remindersSent')
        expect(json.data).toHaveProperty('projectsWithoutLead')
      } finally {
        delete process.env.CRON_SECRET
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
    })
  }
)
