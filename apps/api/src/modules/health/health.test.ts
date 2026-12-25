import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const check = vi.hoisted(() => vi.fn())
vi.mock('./health.repository.js', () => ({ checkDatabaseReadiness: check }))
import { createReadinessRouter } from './index.js'

beforeEach(() => {
  check.mockReset()
})
describe('database readiness', () => {
  it('returns unavailable without exposing database details', async () => {
    check.mockRejectedValue(new Error('private database address'))
    const response = await request(express().use(createReadinessRouter())).get(
      '/ready'
    )
    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('projects/not-ready')
    expect(response.text).not.toContain('private database address')
  })
})
