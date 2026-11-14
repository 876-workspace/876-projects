import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCUMENT_TEMPLATES } from '@876/projects/guidance'
import { sendProjectsResult } from '../../http/result.js'
import type { Response } from 'express'

const mocks = vi.hoisted(() => ({
  resolveForProject: vi.fn(),
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  resolvePlanId: vi.fn(),
  latestRevision: vi.fn(),
}))
vi.mock('../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant' }),
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: async () => ({ id: 'project' }),
}))
vi.mock('../collaboration/index.js', () => ({
  validateExecutionAuthor: async () => null,
}))
vi.mock('../delivery/delivery.decision-references.js', () => ({
  syncDecisionMentions: vi.fn(),
}))
vi.mock('./plans.repository.js', () => ({
  createPlan: mocks.createPlan,
  updatePlan: mocks.updatePlan,
  associationTitles: async () => new Map(),
}))
vi.mock('./plans.reads.js', () => ({
  resolvePlanId: mocks.resolvePlanId,
  latestRevision: mocks.latestRevision,
  planContext: async () => ({ pinnedRuns: [] }),
  readAssociations: async () => [],
  countRevisions: async () => 1,
  primaryIssueRunForPlans: async () => new Map(),
}))
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { create, update } from './plans.service.js'

const requiredPlanHeadings = DOCUMENT_TEMPLATES.find(
  (template) => template.key === 'plan'
)!
  .sections.filter((section) => section.use === 'required')
  .map((section) => section.heading)
const fullBody = requiredPlanHeadings
  .map((heading) => `## ${heading}`)
  .join('\n')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveForProject.mockResolvedValue([])
  mocks.createPlan.mockResolvedValue({ planId: 'plan' })
  mocks.updatePlan.mockResolvedValue({ status: 'written' })
  mocks.resolvePlanId.mockResolvedValue({
    plan: {
      id: 'plan',
      tenantId: 'tenant',
      projectId: 'project',
      key: 'plan',
      title: 'Plan',
      kind: 'exploration',
      status: 'draft',
      summary: null,
      sourceRef: null,
      currentRevisionId: 'revision',
      createdAt: 1n,
      updatedAt: 1n,
    },
  })
  mocks.latestRevision.mockResolvedValue({
    id: 'revision',
    tenantId: 'tenant',
    number: 1,
    title: 'Plan',
    bodyMarkdown: '',
    contentFormat: 'markdown',
    contentJson: null,
    contentSchemaVersion: null,
    draftedByKind: 'user',
    draftedById: null,
    createdAt: 1n,
  })
})

describe('planning completeness at the persistence boundary', () => {
  it('saves an empty plan with no warnings when the preference is unset', async () => {
    const result = await create('org', 'project', { title: 'Plan', body: '' })
    expect(result.error).toBeNull()
    expect(result.data).not.toHaveProperty('missingSections')
    expect(mocks.createPlan).toHaveBeenCalledOnce()
    expect(mocks.resolveForProject).toHaveBeenCalledWith('org', 'project', [
      'planning.completenessCheck',
    ])
  })

  it('saves an empty body on update when the preference is unset', async () => {
    const result = await update('org', 'project', 'plan', {
      body: '',
      expectedRevisionId: 'revision',
    })
    expect(result.error).toBeNull()
    expect(result.data).not.toHaveProperty('missingSections')
    expect(mocks.updatePlan).toHaveBeenCalledOnce()
    expect(mocks.updatePlan.mock.calls[0][3]).toMatchObject({
      body: '',
      contentFormat: 'markdown',
    })
  })

  it.each(['', '# Plan'])(
    'warns and saves an incomplete plan with body %j',
    async (body) => {
      mocks.resolveForProject.mockResolvedValue([
        { key: 'planning.completenessCheck', value: 'warn' },
      ])
      const result = await create('org', 'project', {
        title: 'Plan',
        body,
      })
      expect(result.error).toBeNull()
      expect(result.data).toHaveProperty(
        'missingSections',
        requiredPlanHeadings
      )
      expect(mocks.createPlan).toHaveBeenCalledOnce()
    }
  )

  it.each(['', '# Plan'])(
    'blocks creation with body %j and a 422 response, leaving persistence untouched',
    async (body) => {
      mocks.resolveForProject.mockResolvedValue([
        { key: 'planning.completenessCheck', value: 'block' },
      ])
      const result = await create('org', 'project', {
        title: 'Plan',
        body,
      })
      const response = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn().mockReturnThis(),
      }
      sendProjectsResult(response as unknown as Response, result)
      expect(response.status).toHaveBeenCalledWith(422)
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            code: 'projects/planning-incomplete',
            details: {
              documents: [
                { document: 'Plan', missingSections: requiredPlanHeadings },
              ],
            },
          }),
        })
      )
      expect(mocks.createPlan).not.toHaveBeenCalled()
    }
  )

  it('checks the resulting body on updates, including metadata-only updates', async () => {
    mocks.resolveForProject.mockResolvedValue([
      { key: 'planning.completenessCheck', value: 'block' },
    ])
    const result = await update('org', 'project', 'plan', {
      title: 'Plan',
      expectedRevisionId: 'revision',
    })
    expect(result.error).toMatchObject({ code: 'projects/planning-incomplete' })
    expect(mocks.updatePlan).not.toHaveBeenCalled()
    const repaired = await update('org', 'project', 'plan', {
      body: fullBody,
      expectedRevisionId: 'revision',
    })
    expect(repaired.error).toBeNull()
    expect(repaired.data).not.toHaveProperty('missingSections')
    expect(mocks.updatePlan).toHaveBeenCalledOnce()
  })

  it('includes warnings for saved updates and omits them for complete documents', async () => {
    mocks.resolveForProject.mockResolvedValue([
      { key: 'planning.completenessCheck', value: 'warn' },
    ])
    const result = await update('org', 'project', 'plan', {
      body: '# Plan',
      expectedRevisionId: 'revision',
    })
    expect(result.data).toHaveProperty('missingSections', requiredPlanHeadings)
    const complete = await create('org', 'project', {
      title: 'Plan',
      body: fullBody,
    })
    expect(complete.error).toBeNull()
    expect(complete.data).not.toHaveProperty('missingSections')
  })
})
