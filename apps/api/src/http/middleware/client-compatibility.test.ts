import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { clientCompatibility } from './client-compatibility.js'

function app(min = 3) {
  const server = express()
  server.use(clientCompatibility(min))
  server.get('/health', (_req, res) => res.json({ data: 'ok' }))
  server.get('/guidance', (_req, res) => res.json({ data: 'guidance' }))
  return server
}

describe('clientCompatibility', () => {
  it('rejects an outdated agent client with an actionable error', async () => {
    const response = await request(app())
      .get('/guidance')
      .set('x-projects-client', 'projects-mcp')
      .set('x-projects-client-revision', 'cec0cb44')
      .set('x-projects-client-contract', '1')
    expect(response.status).toBe(426)
    expect(response.body.data).toBeNull()
    expect(response.body.error.code).toBe('projects/client-outdated')
    expect(response.body.error.message).toContain('cec0cb44')
    expect(response.body.error.message).toContain('eight76 mcp sync')
    expect(response.body.error.details).toMatchObject({
      minimum: 3,
      received: 1,
      clientContract: 1,
      minContract: 3,
      revision: 'cec0cb44',
    })
    expect(response.headers['x-projects-min-client-contract']).toBe('3')
    expect(response.headers['x-projects-client-status']).toBe('unsupported')
  })

  it('rejects a client whose x-projects-client revision does not match a configured minimum revision', async () => {
    const server = express()
    server.use(clientCompatibility({ minContract: 1, minRevision: '3e53bacf' }))
    server.get('/guidance', (_req, res) => res.json({ data: 'guidance' }))
    const response = await request(server)
      .get('/guidance')
      .set('x-projects-client', 'mcp/0.1.0+cec0cb44')
    expect(response.status).toBe(426)
    expect(response.body.error.code).toBe('projects/client-outdated')
    expect(response.body.error.details).toMatchObject({
      minimum: '3e53bacf',
      received: 'cec0cb44',
    })
  })

  it('serves supported clients', async () => {
    const response = await request(app())
      .get('/guidance')
      .set('x-projects-client-contract', '3')
    expect(response.status).toBe(200)
    expect(response.headers['x-projects-client-status']).toBe('supported')
  })

  it('serves clients that do not identify themselves and marks them', async () => {
    const response = await request(app()).get('/guidance')
    expect(response.status).toBe(200)
    expect(response.headers['x-projects-client-status']).toBe('unidentified')
  })

  it('keeps /health readable for outdated clients', async () => {
    const response = await request(app())
      .get('/health')
      .set('x-projects-client-contract', '1')
    expect(response.status).toBe(200)
    expect(response.headers['x-projects-min-client-contract']).toBe('3')
  })

  it('does not echo unsafe header content', async () => {
    const response = await request(app())
      .get('/guidance')
      .set('x-projects-client-revision', '<script>alert(1)</script>')
      .set('x-projects-client-contract', '1')
    expect(response.body.error.message).not.toContain('<')
  })
})
