import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import {
  initializeProviderConfiguration,
  resetProviderConfigurationForTest,
} from '../../configuration/providers.js'
import { createAuthMethodsRouter } from './auth-methods.routes.js'

const base = {
  IDENTITY_PROVIDER: 'local',
  ENTITLEMENTS_PROVIDER: 'local',
  FLAGS_PROVIDER: 'local',
  STORAGE_PROVIDER: 'disk',
  BILLING_PROVIDER: 'local',
  WORK_PROVIDER: 'local',
  TIME_PROVIDER: 'local',
  LOCAL_AUTH_SECRET: 'x'.repeat(40),
  LOCAL_STORAGE_DIR: '/data',
  LOCAL_STORAGE_URL: 'http://localhost:4030/local/storage',
}
const saved = { ...process.env }

async function call(env: Record<string, string>, path: string, method = 'GET') {
  Object.assign(process.env, base, env)
  initializeProviderConfiguration(process.env)
  const app = express()
  app.use(express.json())
  app.use(createAuthMethodsRouter())
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started))
  })
  try {
    const port = (server.address() as AddressInfo).port
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    })
    return {
      status: response.status,
      body: await response.json().catch(() => null),
    }
  } finally {
    server.close()
  }
}

afterEach(() => {
  for (const key of Object.keys(process.env))
    if (!(key in saved)) delete process.env[key]
  Object.assign(process.env, saved)
  resetProviderConfigurationForTest()
})

describe('GET /v1/auth/methods', () => {
  it('lists password sign-in for local authentication', async () => {
    const result = await call({}, '/v1/auth/methods')
    expect(result.body).toEqual({
      data: { methods: [{ kind: 'password' }] },
      error: null,
    })
  })

  it('adds the OIDC method with its label', async () => {
    const result = await call(
      {
        AUTH_PROVIDER: 'oidc',
        OIDC_ISSUER_URL: 'https://idp.example.com',
        OIDC_CLIENT_ID: 'id',
        OIDC_CLIENT_SECRET: 's',
        PROJECTS_PUBLIC_URL: 'https://projects.example.com',
        OIDC_LABEL: 'Acme SSO',
      },
      '/v1/auth/methods'
    )
    expect(result.body.data.methods).toEqual([
      { kind: 'password' },
      { kind: 'oidc', label: 'Acme SSO' },
    ])
  })

  it('hides the OIDC endpoints unless OIDC is selected', async () => {
    expect((await call({}, '/v1/auth/oidc/begin', 'POST')).status).toBe(404)
    expect((await call({}, '/v1/auth/oidc/complete', 'POST')).status).toBe(404)
  })
})
