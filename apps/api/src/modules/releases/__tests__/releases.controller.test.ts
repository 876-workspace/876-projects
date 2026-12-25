import { beforeEach, describe, expect, it, vi } from 'vitest'

const { deploymentsMock, serviceMock, sendError } = vi.hoisted(() => ({
  deploymentsMock: { record: vi.fn(), rollback: vi.fn(), update: vi.fn() },
  serviceMock: { update: vi.fn() },
  sendError: vi.fn(),
}))

vi.mock('../deployments.service.js', () => deploymentsMock)
vi.mock('../releases.service.js', () => serviceMock)
vi.mock('../release-units.service.js', () => ({
  create: vi.fn(),
  update: vi.fn(),
}))
vi.mock('../release-changelog.service.js', () => ({
  whatsNew: vi.fn(),
  getPublicChangelog: vi.fn(),
  parseChangelogTarget: vi.fn((raw: string) => ({
    unitKey: raw,
    format: 'json',
  })),
  formatPublicChangelogFeed: vi.fn(),
}))
vi.mock('../change-entries.service.js', () => ({}))
vi.mock('../release-impact.js', () => ({}))
vi.mock('../release-compare.js', () => ({}))
vi.mock('../release-shipped.js', () => ({}))
vi.mock('../release-notes.service.js', () => ({
  approveNotes: vi.fn(),
  updateNotes: vi.fn(),
  getNotesContext: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionUserId: () => 'usr_1',
  requireInternalKeyOrSession:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))
vi.mock('../../../http/result.js', () => ({
  sendProjectsError: sendError,
  sendProjectsList: vi.fn(),
  sendProjectsResult: vi.fn(),
}))

import * as controller from '../releases.controller.js'

function request(
  params: Record<string, string>,
  body: unknown,
  permissions?: string
) {
  return {
    params: { organizationId: 'org_1', projectId: 'prj_1', ...params },
    body,
    query: {},
    header: (name: string) =>
      name === 'x-actor-permissions' ? permissions : undefined,
  } as never
}

describe('release controller permissions', () => {
  beforeEach(() => vi.clearAllMocks())

  it('forbids a production deployment without deployments.promote', async () => {
    await controller.recordDeployment(
      request(
        { releaseId: 'rel_1' },
        { environment: 'production', provider: 'netlify' },
        'deployments.record'
      ),
      {} as never
    )
    expect(sendError).toHaveBeenCalledWith(
      expect.anything(),
      'projects/forbidden'
    )
    expect(deploymentsMock.record).not.toHaveBeenCalled()
  })

  it('records a staging deployment with only deployments.record', async () => {
    await controller.recordDeployment(
      request(
        { releaseId: 'rel_1' },
        { environment: 'staging', provider: 'netlify' },
        'deployments.record'
      ),
      {} as never
    )
    expect(deploymentsMock.record).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      expect.objectContaining({ releaseId: 'rel_1', environment: 'staging' }),
      expect.anything(),
      false
    )
  })

  it('forbids released without releases.publish', async () => {
    await controller.update(
      request(
        { releaseId: 'rel_1' },
        { expectedRevision: 1, status: 'released' },
        'releases.manage'
      ),
      {} as never
    )
    expect(sendError).toHaveBeenCalledWith(
      expect.anything(),
      'projects/forbidden'
    )
    expect(serviceMock.update).not.toHaveBeenCalled()
  })

  it('forbids approveNotes without releases.publish', async () => {
    await controller.approveNotes(
      request({ releaseId: 'rel_1', view: 'public' }, {}, 'releases.manage'),
      {} as never
    )
    expect(sendError).toHaveBeenCalledWith(
      expect.anything(),
      'projects/forbidden'
    )
  })

  it('passes the promote permission to the deployment update', async () => {
    await controller.updateDeployment(
      request(
        { deploymentId: 'dep_1' },
        { status: 'succeeded' },
        'deployments.record'
      ),
      {} as never
    )
    expect(deploymentsMock.update).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'dep_1',
      { status: 'succeeded' },
      expect.anything(),
      false
    )
  })

  it('rejects a rollback body without a reason', async () => {
    await expect(
      controller.rollback(
        request({ unitId: 'sdk' }, { environment: 'production' }),
        {} as never
      )
    ).rejects.toThrow()
  })

  it('requires settings.edit to set publicChangelog on a release unit', async () => {
    await controller.createUnit(
      request({}, { tagPrefix: 'sdk', publicChangelog: true }, 'projects.edit'),
      {} as never
    )
    expect(sendError).toHaveBeenCalledWith(
      expect.anything(),
      'projects/forbidden'
    )

    sendError.mockClear()
    await controller.updateUnit(
      request(
        { unitId: 'sdk' },
        { publicChangelog: true },
        'projects.edit,releases.manage'
      ),
      {} as never
    )
    expect(sendError).toHaveBeenCalledWith(
      expect.anything(),
      'projects/forbidden'
    )
  })
})
