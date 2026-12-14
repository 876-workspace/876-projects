import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  findForm: vi.fn(),
  findReceipt: vi.fn(),
  createReceipt: vi.fn(),
  issueCreate: vi.fn(),
  lockForm: vi.fn(),
}))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../issues/index.js', () => ({ create: mocks.issueCreate }))
vi.mock('../../db/index.js', () => ({
  prisma: {
    issueIntakeForm: { findFirst: mocks.findForm },
    issueIntakeSubmission: { findUnique: mocks.findReceipt },
  },
}))

import { buildIntakeAnswers, retrieveOpenForm, submitForm } from './service'
import type { IssueIntakeForm } from '@876/projects/contracts'

const questions: IssueIntakeForm['questions'] = [
  { kind: 'text', key: 'product', label: 'Product', required: true },
  {
    kind: 'select',
    key: 'area',
    label: 'Area',
    required: false,
    options: ['Invoice', 'Projects'],
  },
]
const publicForm: IssueIntakeForm = {
  object: 'projects.issue-intake-form',
  id: 'intake_1',
  name: 'Product intake',
  description: null,
  questions,
  closedAt: null,
  createdAt: 1,
}
const form = { ...publicForm, createdAt: 1n, tenantId: 'ten_1' }
const actor = { userId: 'usr_1', membershipId: 'mem_1' }
const payload = {
  requestId: '04adf176-68b4-410b-8cee-75234afd29ed',
  title: 'Need help',
  answers: { product: 'Invoice' },
}
const task = { id: 'iss_1', identifier: 'TRI-1' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({
    id: 'ten_1',
    triageProjectId: 'prj_triage',
  })
  mocks.findForm.mockResolvedValue(form)
  mocks.findReceipt.mockResolvedValue(null)
  mocks.lockForm.mockResolvedValue([{ id: 'intake_1' }])
  mocks.issueCreate.mockImplementation(async (_org, _body, context) => {
    await context.inCreateTransaction(
      {
        transactionClient: {
          $queryRaw: mocks.lockForm,
          issueIntakeSubmission: { create: mocks.createReceipt },
        },
      },
      task
    )
    return { data: task, error: null }
  })
})

describe('Signed Issue intake', () => {
  it('validates fields against the saved definition and renders answers as inert text', () => {
    expect(buildIntakeAnswers(publicForm, {})).toHaveProperty(
      'error',
      'Product is required.'
    )
    expect(
      buildIntakeAnswers(publicForm, { product: 'X', another: 'forged' })
    ).toHaveProperty('error')
    expect(
      buildIntakeAnswers(publicForm, { product: 'X', area: 'invalid' })
    ).toHaveProperty('error')
    expect(
      buildIntakeAnswers(publicForm, { product: '[fake](https://example.com)' })
    ).toMatchObject({
      description: '**Product**\n\n    [fake](https://example.com)',
    })
  })

  it('authorizes the canonical triage project, not a client-specified destination', async () => {
    const denied = vi.fn().mockResolvedValue(false)
    expect((await retrieveOpenForm('org_1', form.id, denied)).error?.code).toBe(
      'projects/issue-intake-form-not-found'
    )
    expect(
      (await submitForm('org_1', form.id, actor, payload, denied)).error?.code
    ).toBe('projects/issue-intake-form-not-found')
    expect(denied).toHaveBeenCalledWith('prj_triage')
    expect(mocks.findForm).not.toHaveBeenCalled()
    expect(mocks.issueCreate).not.toHaveBeenCalled()
  })

  it('records a scoped, idempotent receipt inside the owning Issue creation transaction', async () => {
    const result = await submitForm(
      'org_1',
      form.id,
      actor,
      payload,
      async () => true
    )
    expect(result.data).toEqual({
      object: 'projects.issue-intake-receipt',
      issueId: 'iss_1',
      identifier: 'TRI-1',
    })
    expect(mocks.issueCreate).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        title: payload.title,
        projectId: 'prj_triage',
        creatorUserId: actor.userId,
      }),
      expect.objectContaining({
        descriptionProvenance: 'untrusted-external',
        suppressDescriptionMentions: true,
        autoAssignAgentWork: false,
        inCreateTransaction: expect.any(Function),
      })
    )
    const data = mocks.createReceipt.mock.calls[0]?.[0].data
    expect(data).toMatchObject({
      tenantId: 'ten_1',
      formId: form.id,
      userId: actor.userId,
      requestId: payload.requestId,
      issueId: 'iss_1',
    })
    mocks.findReceipt.mockResolvedValue({
      payloadHash: data.payloadHash,
      issue: { ...task, deletedAt: null },
    })
    expect(
      (await submitForm('org_1', form.id, actor, payload, async () => true))
        .data
    ).toEqual(result.data)
    expect(mocks.issueCreate).toHaveBeenCalledTimes(1)
    const mismatch = await submitForm(
      'org_1',
      form.id,
      actor,
      { ...payload, title: 'Changed' },
      async () => true
    )
    expect(mismatch.error?.code).toBe('projects/issue-intake-request-conflict')
  })

  it('fails a submission that races with the admin closing the form', async () => {
    mocks.lockForm.mockResolvedValueOnce([])
    const result = await submitForm(
      'org_1',
      form.id,
      actor,
      payload,
      async () => true
    )
    expect(result.error?.code).toBe('projects/issue-intake-form-not-found')
    expect(mocks.createReceipt).not.toHaveBeenCalled()
  })
})
