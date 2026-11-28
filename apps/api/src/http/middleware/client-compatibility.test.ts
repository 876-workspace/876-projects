import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'

import { clientCompatibility } from './client-compatibility.js'

function app(min = '0.3.0') {
  const server = express()
  server.use(clientCompatibility(min))
  server.get('/health', (_req, res) => res.json({ data: 'ok' }))
  server.get('/guidance', (_req, res) => res.json({ data: 'guidance' }))
  return server
}

const originalMinVersion = process.env.PROJECTS_MIN_CLIENT_VERSION

afterEach(() => {
  if (originalMinVersion === undefined) {
    delete process.env.PROJECTS_MIN_CLIENT_VERSION
  } else {
    process.env.PROJECTS_MIN_CLIENT_VERSION = originalMinVersion
  }
})

describe('clientCompatibility', () => {
  it('rejects an outdated agent client with an actionable error', async () => {
    const response = await request(app())
      .get('/guidance')
      .set('x-projects-client', 'projects-mcp')
      .set('x-projects-client-revision', 'cec0cb44')
      .set('x-projects-client-version', '0.1.0')

    expect(response.status).toBe(426)
    expect(response.body.data).toBeNull()
    expect(response.body.error.code).toBe('projects/client-outdated')
    expect(response.body.error.message).toContain(
      'This MCP build is older than the Projects API; rebuild or update.'
    )
    expect(response.body.error.message).toContain(
      'This projects-mcp revision cec0cb44 (version 0.1.0) is older than this Projects API supports (minimum 0.3.0).'
    )
    expect(response.body.error.message).toContain('agent-tools:build')
    expect(response.body.error.details).toMatchObject({
      minimum: '0.3.0',
      received: '0.1.0',
      clientVersion: '0.1.0',
      minVersion: '0.3.0',
      revision: 'cec0cb44',
    })
    expect(response.headers['x-projects-min-client-version']).toBe('0.3.0')
    expect(response.headers['x-projects-client-status']).toBe('unsupported')
  })

  it('rejects a client whose prerelease sorts below the release floor', async () => {
    const response = await request(app('0.3.0'))
      .get('/guidance')
      .set('x-projects-client', 'projects-mcp')
      .set('x-projects-client-version', '0.3.0-alpha.1')

    expect(response.status).toBe(426)
    expect(response.headers['x-projects-client-status']).toBe('unsupported')
  })

  it('reads version from combined x-projects-client header and PROJECTS_MIN_CLIENT_VERSION env', async () => {
    process.env.PROJECTS_MIN_CLIENT_VERSION = '0.2.0'
    const server = express()
    server.use(clientCompatibility())
    server.get('/guidance', (_req, res) => res.json({ data: 'guidance' }))

    const response = await request(server)
      .get('/guidance')
      .set('x-projects-client', 'projects-mcp/0.1.0+cec0cb44')

    expect(response.status).toBe(426)
    expect(response.headers['x-projects-min-client-version']).toBe('0.2.0')
    expect(response.body.error.details).toMatchObject({
      minimum: '0.2.0',
      received: '0.1.0',
      clientVersion: '0.1.0',
      minVersion: '0.2.0',
      revision: 'cec0cb44',
    })
  })

  it('rejects a client whose x-projects-client revision does not match a configured minimum revision', async () => {
    const server = express()
    server.use(
      clientCompatibility({ minVersion: '0.1.0', minRevision: '3e53bacf' })
    )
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
      .set('x-projects-client-version', '0.3.0')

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
      .set('x-projects-client-version', '0.1.0')

    expect(response.status).toBe(200)
    expect(response.headers['x-projects-min-client-version']).toBe('0.3.0')
  })

  it('allows outdated MCP builds to start, read, update and end agent sessions while advertising unsupported status', async () => {
    const server = express()
    server.use(clientCompatibility({ minVersion: '0.3.0', minRevision: '3e53bacf' }))
    server.post('/v1/organizations/:orgId/delivery/agent-sessions', (_req, res) =>
      res.status(201).json({ data: { session: { id: 'agex_1' } } })
    )
    server.get(
      '/v1/organizations/:orgId/delivery/agent-sessions/:sessionId',
      (_req, res) => res.json({ data: { id: 'agex_1' } })
    )
    server.post(
      '/v1/organizations/:orgId/delivery/agent-sessions/:sessionId/update',
      (_req, res) => res.json({ data: { id: 'agex_1' } })
    )
    server.post(
      '/v1/organizations/:orgId/delivery/agent-sessions/:sessionId/end',
      (_req, res) => res.json({ data: { id: 'agex_1' } })
    )
    server.get('/v1/organizations/:orgId/issues', (_req, res) =>
      res.json({ data: [] })
    )

    const headers = {
      'x-projects-client': 'projects-mcp',
      'x-projects-client-revision': 'cec0cb44',
      'x-projects-client-version': '0.1.0',
    }

    const started = await request(server)
      .post('/v1/organizations/org_1/delivery/agent-sessions')
      .set(headers)
    expect(started.status).toBe(201)
    expect(started.headers['x-projects-client-status']).toBe('unsupported')
    expect(started.headers['x-projects-min-client-version']).toBe('0.3.0')

    const read = await request(server)
      .get('/v1/organizations/org_1/delivery/agent-sessions/agex_1')
      .set(headers)
    expect(read.status).toBe(200)
    expect(read.headers['x-projects-client-status']).toBe('unsupported')

    const updated = await request(server)
      .post('/v1/organizations/org_1/delivery/agent-sessions/agex_1/update')
      .set(headers)
    expect(updated.status).toBe(200)

    const ended = await request(server)
      .post('/v1/organizations/org_1/delivery/agent-sessions/agex_1/end')
      .set(headers)
    expect(ended.status).toBe(200)

    const blocked = await request(server)
      .get('/v1/organizations/org_1/issues')
      .set(headers)
    expect(blocked.status).toBe(426)
    expect(blocked.body.error.code).toBe('projects/client-outdated')
  })

  it('does not echo unsafe header content', async () => {
    const response = await request(app())
      .get('/guidance')
      .set('x-projects-client-revision', '<script>alert(1)</script>')
      .set('x-projects-client-version', '0.1.0')

    expect(response.body.error.message).not.toContain('<script>')
    expect(response.body.error.details.revision).toBe('scriptalert1/script')
  })
})
