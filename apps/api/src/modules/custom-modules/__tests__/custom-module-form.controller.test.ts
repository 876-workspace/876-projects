import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
import { getError } from '../../../http/errors.js'

const mock = vi.hoisted(() => ({
  session: vi.fn(),
  agent: vi.fn(),
  actor: vi.fn(),
  project: vi.fn(),
  shared: vi.fn(),
  module: vi.fn(),
  save: vi.fn(),
  count: vi.fn(),
  receipt: vi.fn(),
  txRead: vi.fn(),
  txWrite: vi.fn(),
  fields: vi.fn(),
  create: vi.fn(),
  tenant: vi.fn(),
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
  resolveProjectScope: mock.project,
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mock.tenant }))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    customModule: { findFirst: mock.module, updateMany: mock.save },
    customModuleField: { count: mock.count },
    customModuleFormSubmission: { findUnique: mock.receipt },
  },
}))
vi.mock('../custom-modules.service.js', () => ({
  listModuleFields: mock.fields,
  createRecord: mock.create,
}))
import * as route from '../custom-module-form.controller.js'

const app = express()
app.use(express.json())
app.get('/:organizationId/:moduleId/form', route.retrieveForm)
app.post('/:organizationId/:moduleId/form', route.submitForm)
app.get('/:organizationId/:moduleId/form/settings', route.retrieveSettings)
app.put('/:organizationId/:moduleId/form/settings', route.updateSettings)
app.use(errorHandler)
const url = '/org/cmod_1/form'
const revision = '43cea32e-eac2-4d8e-9088-439013f299cf'
const nonce = '4e13aa56-e80d-4721-b71b-c51abc0adc51'
const form = {
  enabled: true,
  heading: 'Register item',
  instructions: null,
  revision,
}
const body = {
  nonce,
  revision,
  title: 'A record',
  fields: [
    { key: 'amount', value: 0 },
    { key: 'enabled', value: false },
  ],
}
const mod = {
  id: 'cmod_1',
  scope: 'project',
  projectId: 'project-1',
  intakeForm: form,
  restrictedToRoleKeys: ['records.submit'],
}

beforeEach(() => {
  vi.resetAllMocks()
  mock.session.mockReturnValue({
    organizationId: 'org',
    userId: 'member',
    permissions: ['projects.edit', 'settings.edit', 'records.submit'],
  })
  mock.tenant.mockResolvedValue({ id: 'tenant' })
  mock.module.mockResolvedValue(mod)
  mock.actor.mockResolvedValue({
    kind: 'person',
    userId: 'member',
    denied: false,
  })
  mock.project.mockResolvedValue({
    error: null,
    scope: { projectId: 'project-1' },
  })
  mock.shared.mockResolvedValue({ ok: true })
  mock.fields.mockResolvedValue({
    data: [{ key: 'amount', required: true }],
    error: null,
  })
  mock.save.mockResolvedValue({ count: 1 })
  mock.count.mockResolvedValue(2)
  mock.receipt.mockResolvedValue(null)
  mock.txRead.mockResolvedValue([
    { intake_form: form, project_id: 'project-1' },
  ])
  mock.create.mockImplementation(
    async (_org, _module, _body, _roles, context) => {
      await context.inCreateTransaction(
        {
          $queryRaw: mock.txRead,
          customModuleFormSubmission: { create: mock.txWrite },
        },
        'record-1'
      )
      return { data: { id: 'record-1' }, error: null }
    }
  )
})

describe('Custom module record intake', () => {
  it('requires a person in the same organization with both module and project access', async () => {
    mock.session.mockReturnValueOnce(null)
    expect(
      (await request(app).get(url).set('x-app-role-keys', 'records.submit'))
        .status
    ).toBe(403)
    expect((await request(app).get('/foreign/cmod_1/form')).status).toBe(403)
    mock.session.mockReturnValueOnce({
      organizationId: 'org',
      userId: 'member',
      permissions: ['projects.edit'],
    })
    expect((await request(app).get(url)).status).toBe(404)
    mock.project.mockResolvedValueOnce({
      error: getError('projects/custom-module-not-found'),
      scope: null,
    })
    expect((await request(app).get(url)).status).toBe(404)
    mock.agent.mockReturnValueOnce(true)
    expect((await request(app).get(url)).status).toBe(403)
    expect(mock.fields).not.toHaveBeenCalled()
  })

  it('returns current properties only for the active form and requires edit privilege to open/close it', async () => {
    const rendered = await request(app).get(url)
    expect(rendered.body.data).toEqual({
      moduleId: 'cmod_1',
      form,
      fields: [{ key: 'amount', required: true }],
    })
    expect(rendered.headers['cache-control']).toBe('private, no-store')
    mock.session.mockReturnValueOnce({
      organizationId: 'org',
      userId: 'member',
      permissions: ['projects.edit', 'records.submit'],
    })
    expect(
      (
        await request(app)
          .put(`${url}/settings`)
          .send({ ...form, revision: undefined })
      ).status
    ).toBe(403)
    const closed = await request(app)
      .put(`${url}/settings`)
      .send({ enabled: false, heading: form.heading, instructions: null })
    expect(closed.body.data.form).toMatchObject({
      enabled: false,
      revision: expect.any(String),
    })
    expect(mock.save).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'cmod_1',
          tenantId: 'tenant',
          projectId: 'project-1',
          deletedAt: null,
        },
      })
    )
    mock.module.mockResolvedValueOnce({
      ...mod,
      intakeForm: { ...form, enabled: false },
    })
    expect((await request(app).get(url)).status).toBe(404)
  })

  it('derives the destination, actor and status from trusted state; stored record controls remain active', async () => {
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...body, projectId: 'foreign' })
      ).status
    ).toBe(400)
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...body, statusKey: 'approved' })
      ).status
    ).toBe(400)
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...body, createdBy: 'foreign' })
      ).status
    ).toBe(400)
    expect((await request(app).post(url).send(body)).status).toBe(201)
    expect(mock.create).toHaveBeenCalledExactlyOnceWith(
      'org',
      'cmod_1',
      {
        title: body.title,
        fields: body.fields,
        projectId: 'project-1',
        createdBy: 'member',
      },
      ['projects.edit', 'settings.edit', 'records.submit'],
      expect.anything()
    )
    expect(mock.txWrite).toHaveBeenCalledWith({
      data: {
        tenantId: 'tenant',
        moduleId: 'cmod_1',
        userId: 'member',
        nonce,
        hash: expect.any(String),
        recordId: 'record-1',
      },
    })
    mock.create.mockResolvedValueOnce({
      data: null,
      error: getError('projects/required-custom-field-missing'),
    })
    expect((await request(app).post(url).send(body)).body.error.code).toBe(
      'projects/required-custom-field-missing'
    )
  })

  it('replays the same response but conflicts when the same nonce is used for different answers', async () => {
    await request(app).post(url).send(body)
    const previous = mock.txWrite.mock.calls[0][0].data
    mock.receipt.mockResolvedValue(previous)
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...body, fields: [...body.fields].reverse() })
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .post(url)
          .send({ ...body, title: 'Changed' })
      ).status
    ).toBe(409)
    expect(mock.create).toHaveBeenCalledOnce()
  })

  it('throws inside the record transaction if the form closed while the member submitted it', async () => {
    mock.txRead.mockResolvedValueOnce([
      { intake_form: { ...form, enabled: false }, project_id: 'project-1' },
    ])
    const response = await request(app).post(url).send(body)
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('projects/custom-module-form-changed')
    expect(mock.txWrite).not.toHaveBeenCalled()
  })
})
