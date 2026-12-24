import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { getError } from '../errors.js'
import { sendProjectsList, sendProjectsResult } from '../result.js'

describe('registered error transport', () => {
  it('preserves an optional projection clock without adding it to ordinary lists', async () => {
    const app = express()
    app.get('/projected', (_req, res) =>
      sendProjectsList(
        res,
        { data: { items: [], hasMore: false, generatedAt: 1000 }, error: null },
        '/projected'
      )
    )
    app.get('/ordinary', (_req, res) =>
      sendProjectsList(res, { items: [], hasMore: false }, '/ordinary')
    )
    expect((await request(app).get('/projected')).body).toEqual({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: null,
        url: '/projected',
        generatedAt: 1000,
      },
      error: null,
    })
    expect((await request(app).get('/ordinary')).body.data).not.toHaveProperty(
      'generatedAt'
    )
  })
  it('carries an explicit next cursor when a list reports more records', async () => {
    const app = express()
    app.get('/paged', (_req, res) =>
      sendProjectsList(
        res,
        {
          data: { items: [], hasMore: true, nextCursor: 'goal_25' },
          error: null,
        },
        '/paged'
      )
    )
    expect((await request(app).get('/paged')).body.data).toMatchObject({
      has_more: true,
      next_cursor: 'goal_25',
    })
  })
  it('exposes all completion blockers without internal HTTP fields', async () => {
    const app = express()
    const blockers = [
      { kind: 'reports' as const, ids: ['worker'] },
      { kind: 'orchestrator' as const, ids: ['run'] },
    ]
    app.get('/completion', (_req, res) =>
      sendProjectsResult(res, {
        data: null,
        error: getError('projects/completion-blocked', { blockers }),
      })
    )
    const response = await request(app).get('/completion')
    expect(response.status).toBe(409)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/completion-blocked',
        message: getError('projects/completion-blocked').message,
        nextAction:
          'Resubmit the run.complete workflow after resolving the blockers or selecting a truthful non-success result.',
        blockers,
      },
    })
    expect(response.body.error).not.toHaveProperty('httpStatus')
  })

  it('upgrades generic invalid-request message when param or description is present', async () => {
    const app = express()
    app.get('/field-error', (_req, res) =>
      sendProjectsResult(res, {
        data: null,
        error: {
          ...getError('projects/invalid-request'),
          param: 'externalSessionId',
          description: 'Must be a non-empty string.',
        },
      })
    )
    const response = await request(app).get('/field-error')
    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Invalid externalSessionId: Must be a non-empty string.',
        description: 'Must be a non-empty string.',
        param: 'externalSessionId',
      },
    })
  })

  it('upgrades generic invalid-request message when only param is set', async () => {
    const app = express()
    app.get('/param-only', (_req, res) =>
      sendProjectsResult(res, {
        data: null,
        error: {
          ...getError('projects/invalid-request'),
          param: 'executionId',
        },
      })
    )
    const response = await request(app).get('/param-only')
    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Invalid executionId: Invalid value.',
        param: 'executionId',
      },
    })
  })
})
