import express from 'express'
import request from 'supertest'
import { expect, it } from 'vitest'
import { errorHandler } from './error-handler.js'

it.each([
  new Error('Timed out while waiting for an open slot in the pool'),
  Object.assign(new Error('Pool timeout'), { code: 'P2024' }),
  new Error(
    'Transaction API error: Unable to start a transaction in the given time'
  ),
])('returns 503 with Retry-After on database pressure', async (failure) => {
  const app = express()
  app.get('/', () => {
    throw failure
  })
  app.use(errorHandler)
  const response = await request(app).get('/')
  expect(response.status).toBe(503)
  expect(response.headers['retry-after']).toBe('5')
  expect(response.body.error.code).toBe('projects/database-busy')
})
