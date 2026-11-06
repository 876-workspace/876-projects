import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

const triage = vi.hoisted(() => ({ wakeSnoozedTriage: vi.fn() }))
vi.mock('../team-triage.service.js', () => triage)
import { createTeamTriageSchedulerRouter } from '../team-triage-scheduler.internal-routes.js'

describe('Team triage wake route', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('requires a cron credential and wakes snoozed items', async () => {
    vi.stubEnv('CRON_SECRET', 'test-cron-secret')
    triage.wakeSnoozedTriage.mockResolvedValue({ due: 1, woken: 1 })
    const app = express().use('/internal', createTeamTriageSchedulerRouter())
    expect((await request(app).get('/internal/triage/wake')).status).toBe(401)
    const response = await request(app)
      .get('/internal/triage/wake')
      .set('authorization', 'Bearer test-cron-secret')
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({ due: 1, woken: 1 })
  })
})
