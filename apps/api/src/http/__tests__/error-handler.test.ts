import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { captureException, isEnabled } from '@sentry/cloudflare'
import { z } from 'zod'
import { errorHandler } from '../error-handler.js'

vi.mock('@sentry/cloudflare', () => ({
  captureException: vi.fn(),
  isEnabled: vi.fn(() => true),
}))

describe('errorHandler', () => {
  it('reports unexpected Express failures that were translated to a 500', async () => {
    const error = new Error('unexpected')
    const app = express()
    app.get('/', () => {
      throw error
    })
    app.use(errorHandler)

    const response = await request(app).get('/')
    expect(response.status).toBe(500)
    expect(captureException).toHaveBeenCalledExactlyOnceWith(error)
  })

  it('skips error capture without an active client', async () => {
    vi.mocked(isEnabled).mockReturnValueOnce(false)
    const app = express()
    app.get('/', () => {
      throw new Error('unexpected')
    })
    app.use(errorHandler)
    expect((await request(app).get('/')).status).toBe(500)
    expect(captureException).not.toHaveBeenCalled()
  })

  it('names body when express.json fails with a malformed JSON SyntaxError', async () => {
    const app = express()
    app.use(express.json())
    app.post('/echo', (req, res) => res.json({ data: req.body, error: null }))
    app.use(errorHandler)

    const response = await request(app)
      .post('/echo')
      .set('content-type', 'application/json')
      .send('{"broken":')

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Invalid body: Request body must be valid JSON.',
        description: 'Request body must be valid JSON.',
        param: 'body',
      },
    })
  })

  it('names the rejected field for an uncaught ZodError', async () => {
    const app = express()
    app.use(express.json())
    app.post('/legacy', (req, res) => {
      const parsed = z.object({ title: z.string() }).parse(req.body)
      res.json({ data: parsed, error: null })
    })
    app.use(errorHandler)

    const response = await request(app).post('/legacy').send({})

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: expect.stringContaining('Invalid title'),
        param: 'title',
        description: expect.any(String),
        details: { issues: expect.any(Array) },
      },
    })
  })
})
