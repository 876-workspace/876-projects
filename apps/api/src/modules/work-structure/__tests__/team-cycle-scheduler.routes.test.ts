import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

const scheduler = vi.hoisted(() => ({ runTeamCycleScheduler: vi.fn() }))
vi.mock('../team-cycle-scheduler.service.js', () => scheduler)
import { createTeamCycleSchedulerRouter } from '../team-cycle-scheduler.internal-routes.js'

describe('Team cycle scheduler route', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('requires a cron credential and runs the scheduler', async () => {
    vi.stubEnv('CRON_SECRET', 'test-cron-secret')
    scheduler.runTeamCycleScheduler.mockResolvedValue({ teamsProcessed: 1 })
    const app = express().use('/internal', createTeamCycleSchedulerRouter())
    expect((await request(app).get('/internal/cycles/schedule')).status).toBe(401)
    const response = await request(app).get('/internal/cycles/schedule').set('authorization', 'Bearer test-cron-secret')
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({ teamsProcessed: 1 })
    expect(scheduler.runTeamCycleScheduler).toHaveBeenCalledTimes(1)
  })
})
