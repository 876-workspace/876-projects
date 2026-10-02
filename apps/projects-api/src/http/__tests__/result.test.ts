import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { getError } from '../errors.js'
import { sendProjectsResult } from '../result.js'

describe('registered error transport', () => {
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
        blockers,
      },
    })
    expect(response.body.error).not.toHaveProperty('httpStatus')
  })

  it('preserves the existing error envelope when no blockers apply', async () => {
    const app = express()
    app.get('/missing', (_req, res) =>
      sendProjectsResult(res, {
        data: null,
        error: getError('projects/issue-not-found'),
      })
    )
    const response = await request(app).get('/missing')
    expect(response.status).toBe(404)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/issue-not-found',
        message: getError('projects/issue-not-found').message,
      },
    })
  })
})
