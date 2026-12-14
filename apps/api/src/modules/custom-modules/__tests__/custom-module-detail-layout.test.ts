import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { getError } from '../../../http/errors.js'

const mock = vi.hoisted(() => ({
  session: vi.fn(),
  agent: vi.fn(),
  actor: vi.fn(),
  scope: vi.fn(),
  shared: vi.fn(),
  tenant: vi.fn(),
  module: vi.fn(),
  count: vi.fn(),
  update: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionPrincipal: mock.session,
}))
vi.mock('../../../http/person-attestation.js', () => ({
  isAgentRequest: mock.agent,
}))
vi.mock('../../software/project-access.js', () => ({
  canWriteSharedScope: mock.shared,
  resolveProjectActor: mock.actor,
  resolveProjectScope: mock.scope,
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mock.tenant }))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    customModule: { findFirst: mock.module, updateManyAndReturn: mock.update },
    customModuleField: { count: mock.count },
  },
}))
import { updateDetailLayout } from '../custom-module-detail-layout.controller.js'

const app = express()
app.use(express.json())
app.put('/:organizationId/:moduleId/detail-layout', updateDetailLayout)
app.use(errorHandler)
const url = '/org/module/detail-layout'
const layout = {
  pinned: ['owner'],
  hidden: ['details'],
  groups: [
    {
      id: 'b4efdd1e-a856-4bce-b4ea-79debf479bf2',
      title: 'Dates',
      area: 'sidebar',
      propertyKeys: ['renewal'],
    },
  ],
}
const moduleRow = {
  id: 'module',
  tenantId: 'tenant',
  scope: 'project',
  projectId: 'project',
  key: 'vendors',
  singularName: 'Vendor',
  pluralName: 'Vendors',
  icon: null,
  version: 1,
  restrictedToRoleKeys: ['vendors.edit'],
  createdAt: 10n,
  updatedAt: 10n,
}
beforeEach(() => {
  vi.resetAllMocks()
  mock.session.mockReturnValue({
    organizationId: 'org',
    userId: 'person',
    permissions: ['settings.edit', 'vendors.edit'],
  })
  mock.tenant.mockResolvedValue({ id: 'tenant' })
  mock.module.mockResolvedValue(moduleRow)
  mock.actor.mockResolvedValue({ kind: 'person', userId: 'person' })
  mock.scope.mockResolvedValue({ scope: { projectId: 'project' }, error: null })
  mock.shared.mockResolvedValue({ ok: true })
  mock.count.mockResolvedValue(3)
  mock.update.mockResolvedValue([
    { ...moduleRow, version: 2, recordDetailLayout: layout },
  ])
})

describe('Record detail layout configuration', () => {
  it('accepts only the authorized tenant module and changes presentation without rewriting form data', async () => {
    const saved = await request(app)
      .put(url)
      .send({ expectedVersion: 1, detailLayout: layout })
    expect(saved.status).toBe(200)
    expect(saved.body.data).toMatchObject({
      id: 'module',
      detailLayout: layout,
      version: 2,
    })
    expect(mock.scope).toHaveBeenCalledWith(
      'org',
      'project',
      { kind: 'person', userId: 'person' },
      'write',
      expect.anything()
    )
    expect(mock.count).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        moduleId: 'module',
        key: { in: ['owner', 'details', 'renewal'] },
      },
    })
    const args = mock.update.mock.calls[0][0]
    expect(args.where).toEqual({
      tenantId: 'tenant',
      id: 'module',
      version: 1,
      deletedAt: null,
    })
    expect(Object.keys(args.data).sort()).toEqual([
      'recordDetailLayout',
      'updatedAt',
      'version',
    ])
  })
  it('validates layout groups and prevents a write from using a foreign or stale property', async () => {
    expect(
      (
        await request(app)
          .put(url)
          .send({
            expectedVersion: 1,
            detailLayout: { ...layout, hidden: ['owner'] },
          })
      ).status
    ).toBe(400)
    mock.count.mockResolvedValueOnce(2)
    expect(
      (
        await request(app)
          .put(url)
          .send({ expectedVersion: 1, detailLayout: layout })
      ).status
    ).toBe(422)
    expect(mock.update).not.toHaveBeenCalled()
  })
  it('fails closed for agents, foreign workspace sessions and non-editable Projects', async () => {
    mock.agent.mockReturnValueOnce(true)
    expect(
      (
        await request(app)
          .put(url)
          .send({ expectedVersion: 1, detailLayout: layout })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .put('/foreign/module/detail-layout')
          .send({ expectedVersion: 1, detailLayout: layout })
      ).status
    ).toBe(403)
    mock.scope.mockResolvedValueOnce({
      scope: null,
      error: getError('projects/custom-module-not-found'),
    })
    expect(
      (
        await request(app)
          .put(url)
          .send({ expectedVersion: 1, detailLayout: layout })
      ).status
    ).toBe(404)
    expect(mock.update).not.toHaveBeenCalled()
  })
  it('rejects stale edits and can safely clear the optional layout', async () => {
    mock.update.mockResolvedValueOnce([])
    expect(
      (
        await request(app)
          .put(url)
          .send({ expectedVersion: 1, detailLayout: layout })
      ).body.error.code
    ).toBe('projects/record-detail-layout-conflict')
    mock.update.mockResolvedValueOnce([
      { ...moduleRow, version: 2, recordDetailLayout: null },
    ])
    expect(
      (
        await request(app)
          .put(url)
          .send({ expectedVersion: 1, detailLayout: null })
      ).body.data
    ).not.toHaveProperty('detailLayout')
  })
})
