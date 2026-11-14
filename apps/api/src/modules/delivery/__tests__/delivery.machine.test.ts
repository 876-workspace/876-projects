import { createHash } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'

const { repository, shared, delivery, routeHealth } = vi.hoisted(() => ({
  repository: {
    enrollMachine: vi.fn(),
    listMachines: vi.fn(),
    findMachineCredential: vi.fn(),
    recordMachineHeartbeat: vi.fn(),
    setMachineDraining: vi.fn(),
    revokeMachine: vi.fn(),
  },
  shared: { resolveEnabledTenant: vi.fn() },
  delivery: { listRepositories: vi.fn() },
  routeHealth: { listRouteHealth: vi.fn() },
}))
vi.mock('../delivery.machine-repository.js', () => repository)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.repository.js', () => delivery)
vi.mock('../delivery.route-health-service.js', () => routeHealth)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant', organizationId: 'org_1' })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'
import {
  enrollMachine,
  fleetStatus,
  machineHeartbeat,
} from '../delivery.machine-service.js'

const facts = {
  os: 'linux',
  arch: 'x64',
  kernel: '6.8',
  cpuModel: 'CPU',
  cpuCount: 4,
  totalMemoryBytes: 8000,
  diskTotalBytes: 10000,
  diskFreeBytes: 5000,
  osFingerprint: 'a'.repeat(64),
}
const enrollment = {
  machineId: 'machine',
  label: 'hz-main',
  facts,
  role: 'interactive' as const,
}
const row = {
  id: 'machine',
  tenantId: 'tenant',
  label: 'hz-main',
  role: 'interactive',
  facts,
  osFingerprint: facts.osFingerprint,
  snapshot: null,
  sampledAt: 1000n,
  lastHeartbeatAt: 1000n,
  inventories: null,
  draining: false,
  createdAt: 1n,
  updatedAt: 1n,
}
const base = '/v1/organizations/org_1/delivery'
function app() {
  const result = express()
  result.use(express.json())
  result.use('/v1/organizations/:organizationId', createDeliveryRouter())
  result.use(notFoundHandler)
  result.use(errorHandler)
  return result
}
beforeEach(() => {
  vi.resetAllMocks()
  shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant' },
    error: null,
  })
  repository.enrollMachine.mockResolvedValue('enrolled')
  repository.listMachines.mockResolvedValue([row])
  repository.findMachineCredential.mockResolvedValue({ id: 'credential' })
  repository.recordMachineHeartbeat.mockResolvedValue(row)
  delivery.listRepositories.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('delivery.machine enrollment and fleet routes', () => {
  it('revokes one machine credential and denies subsequent ingestion', async () => {
    repository.revokeMachine.mockResolvedValue({ count: 1 })
    const result = await request(app())
      .post(`${base}/machines/machine/revoke`)
      .set('x-876-service-token', 'platform')
      .send({})
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual({ revoked: true })
    expect(repository.revokeMachine).toHaveBeenCalledWith(
      'tenant',
      'machine',
      expect.any(BigInt)
    )
    repository.findMachineCredential.mockResolvedValue(null)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/heartbeat`)
          .set('x-876-machine-token', 'synthetic-revoked-credential')
          .send({})
      ).status
    ).toBe(403)
  })
  it('hashes a per-machine credential; returns the secret only at enrollment', async () => {
    const result = await enrollMachine('org_1', enrollment, null)
    expect(result.error).toBeNull()
    const secret = result.data!.credential
    expect(repository.enrollMachine).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        tokenHash: createHash('sha256').update(secret).digest('hex'),
        presentedHash: null,
      })
    )
    expect(
      JSON.stringify(repository.enrollMachine.mock.calls, (_key, value) =>
        typeof value === 'bigint' ? String(value) : value
      )
    ).not.toContain(secret)
  })
  it('reuses the presented credential and refuses copied or revoked identities clearly', async () => {
    expect(
      (await enrollMachine('org_1', enrollment, 'synthetic-credential')).data
        ?.credential
    ).toBe('synthetic-credential')
    repository.enrollMachine.mockResolvedValueOnce('fingerprint-conflict')
    const copied = await enrollMachine(
      'org_1',
      enrollment,
      'synthetic-credential'
    )
    expect(copied.error?.message).toContain('different OS fingerprint')
    repository.enrollMachine.mockResolvedValueOnce('credential-invalid')
    expect(
      (await enrollMachine('org_1', enrollment, null)).error?.message
    ).toContain('revoked')
  })
  it('denies enrollment and drain without operator authentication', async () => {
    expect(
      (await request(app()).post(`${base}/machines/enroll`).send(enrollment))
        .status
    ).toBe(401)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/drain`)
          .send({ draining: true })
      ).status
    ).toBe(401)
    expect(repository.enrollMachine).not.toHaveBeenCalled()
    expect(repository.setMachineDraining).not.toHaveBeenCalled()
  })
  it('allows authenticated enrollment with the assembled router', async () => {
    const result = await request(app())
      .post(`${base}/machines/enroll`)
      .set('x-876-service-token', 'platform')
      .send(enrollment)
    expect(result.status).toBe(200)
    expect(result.body.data.machineId).toBe('machine')
  })
  it('binds ingestion to the organization, machine and nonrevoked token', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({})
    expect(result.status).toBe(200)
    expect(repository.findMachineCredential).toHaveBeenCalledWith(
      'tenant',
      'machine',
      createHash('sha256').update('synthetic-credential').digest('hex')
    )
    repository.findMachineCredential.mockResolvedValueOnce(null)
    expect(
      (
        await machineHeartbeat(
          'org_1',
          'other-machine',
          'synthetic-credential',
          {}
        )
      ).error?.code
    ).toBe('projects/forbidden')
    expect(
      (await request(app()).post(`${base}/machines/machine/heartbeat`).send({}))
        .status
    ).toBe(403)
  })
  it('rejects credential contents in inventories before persistence', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({
        inventories: {
          refreshedAt: 1000,
          tools: [],
          checkouts: [],
          credentials: [
            {
              path: '/synthetic/auth.json',
              exists: true,
              mtime: 1000,
              contents: 'never-persist',
            },
          ],
        },
      })
    expect(result.status).toBe(400)
    expect(repository.recordMachineHeartbeat).not.toHaveBeenCalled()
  })
  it('marks stale machines offline, keeps quiet machines online and returns details only on request', async () => {
    const fresh = await fleetStatus('org_1', undefined, 1180)
    expect(fresh.data?.machines[0]?.online).toBe(true)
    expect(fresh.data?.machines[0]).not.toHaveProperty('facts')
    const stale = await fleetStatus('org_1', 'hz-main', 1181)
    expect(stale.data?.machines[0]?.online).toBe(false)
    expect(stale.data?.machines[0]?.facts).toEqual(facts)
  })
  it('drains only the selected tenant machine and does not return credential hashes', async () => {
    repository.setMachineDraining.mockResolvedValue({ ...row, draining: true })
    const result = await request(app())
      .post(`${base}/machines/hz-main/drain`)
      .set('x-876-service-token', 'platform')
      .send({ draining: true })
    expect(result.status).toBe(200)
    expect(result.body.data.draining).toBe(true)
    expect(repository.setMachineDraining).toHaveBeenCalledWith(
      'tenant',
      'machine',
      true,
      expect.any(BigInt)
    )
    expect(JSON.stringify(result.body)).not.toContain('tokenHash')
  })
})
