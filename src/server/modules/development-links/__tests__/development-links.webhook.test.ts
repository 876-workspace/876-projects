import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveOrganizationId: vi.fn(),
  resolveIssues: vi.fn(),
  suppressed: vi.fn(),
  deleteAutomatic: vi.fn(),
  upsertGitHub: vi.fn(),
  appendEvents: vi.fn(),
  listIssueLinks: vi.fn(),
  withoutDelivered: vi.fn(
    async (_t: string, _d: string, events: unknown[]) => events
  ),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: mocks.resolveOrganizationId,
}))
vi.mock('../development-links.repository.js', () => ({
  resolveIssuesByIdentifiers: mocks.resolveIssues,
  listSuppressedWorkItems: mocks.suppressed,
  deleteAutomaticLink: mocks.deleteAutomatic,
  upsertGitHub: mocks.upsertGitHub,
  appendDevelopmentEvents: mocks.appendEvents,
  listPullRequestIssueLinks: mocks.listIssueLinks,
  withoutDeliveredEvents: mocks.withoutDelivered,
}))

const { linkGitHubDevelopmentObject, emitPullRequestTriggers } =
  await import('../development-links.webhook.js')
const { referencesFromBody, referencesFromCommit } =
  await import('../magic-words.js')
const connection = {
  tenantId: 'tenant_1',
  repositoryId: 'repo_1',
  fullName: '876/repo',
}
const issue = (id: string, identifier: string) => ({
  id,
  identifier,
  projectId: 'prj_1',
  teamId: null,
})
const pr = {
  kind: 'pull-request' as const,
  url: 'https://github.com/876/repo/pull/8',
  externalId: '8',
  label: 'PROJ-34 review',
  state: 'open' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveOrganizationId.mockResolvedValue('org_1')
  mocks.resolveIssues.mockResolvedValue(
    new Map([['PROJ-34', issue('iss_34', 'PROJ-34')]])
  )
  mocks.suppressed.mockResolvedValue(new Set())
  mocks.upsertGitHub.mockResolvedValue({ row: { id: 'devl_1' }, created: true })
})

describe('linkGitHubDevelopmentObject', () => {
  it('links a PR by bare title id as a closing link and resolves in one batch', async () => {
    const count = await linkGitHubDevelopmentObject(connection, {
      ...pr,
      title: 'PROJ-34 review',
      draft: true,
    })
    expect(count).toBe(1)
    expect(mocks.resolveIssues).toHaveBeenCalledTimes(1)
    expect(mocks.resolveIssues).toHaveBeenCalledWith('tenant_1', ['PROJ-34'])
    expect(mocks.upsertGitHub).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        workItemId: 'iss_34',
        repositoryId: 'repo_1',
        tier: 'closing',
        referenceSource: 'title',
        metadata: { source: 'github-webhook', draft: true },
      }),
      'org_1',
      expect.anything()
    )
  })

  it('treats a bare body id as a relation and a body word by its tier', async () => {
    await linkGitHubDevelopmentObject(connection, {
      ...pr,
      title: 'Work',
      references: referencesFromBody('see PROJ-34'),
    })
    expect(mocks.upsertGitHub.mock.calls[0]![0]).toMatchObject({
      tier: 'relation',
      referenceSource: 'body',
    })
    mocks.upsertGitHub.mockClear()
    await linkGitHubDevelopmentObject(connection, {
      ...pr,
      title: 'Work',
      references: referencesFromBody('Part of PROJ-34'),
    })
    expect(mocks.upsertGitHub.mock.calls[0]![0]).toMatchObject({
      tier: 'non-closing',
    })
  })

  it('links commits only through a magic word', async () => {
    const commit = {
      kind: 'commit' as const,
      url: 'https://github.com/876/repo/commit/abc',
      externalId: 'abc',
      label: 'x',
      branch: 'proj-34-work',
    }
    expect(
      await linkGitHubDevelopmentObject(connection, {
        ...commit,
        references: referencesFromCommit('PROJ-34 tweak'),
      })
    ).toBe(0)
    expect(mocks.resolveIssues).not.toHaveBeenCalled()
    expect(
      await linkGitHubDevelopmentObject(connection, {
        ...commit,
        references: referencesFromCommit('Fixes PROJ-34'),
      })
    ).toBe(1)
  })

  it('does not link identifiers that do not resolve in the owning tenant', async () => {
    mocks.resolveIssues.mockResolvedValue(new Map())
    expect(
      await linkGitHubDevelopmentObject(connection, {
        ...pr,
        branch: 'proj-34-work',
      })
    ).toBe(0)
    expect(mocks.resolveIssues).toHaveBeenCalledWith('tenant_1', ['PROJ-34'])
    expect(mocks.upsertGitHub).not.toHaveBeenCalled()
  })

  it('never looks anything up when no candidate exists', async () => {
    expect(
      await linkGitHubDevelopmentObject(connection, {
        ...pr,
        label: 'x',
        title: 'plain title',
      })
    ).toBe(0)
    expect(mocks.resolveIssues).not.toHaveBeenCalled()
  })

  it('does not relink a tombstoned Issue but links the others', async () => {
    mocks.resolveIssues.mockResolvedValue(
      new Map([
        ['PROJ-34', issue('iss_34', 'PROJ-34')],
        ['PROJ-35', issue('iss_35', 'PROJ-35')],
      ])
    )
    mocks.suppressed.mockResolvedValue(new Set(['iss_34']))
    await linkGitHubDevelopmentObject(connection, {
      ...pr,
      title: 'PROJ-34 PROJ-35',
    })
    expect(mocks.upsertGitHub).toHaveBeenCalledTimes(1)
    expect(mocks.upsertGitHub.mock.calls[0]![0]).toMatchObject({
      workItemId: 'iss_35',
    })
  })

  it('honors a skip word without a tombstone and retracts an automatic link', async () => {
    await linkGitHubDevelopmentObject(connection, {
      ...pr,
      title: 'PROJ-34 work',
      references: referencesFromBody('skip PROJ-34'),
    })
    expect(mocks.upsertGitHub).not.toHaveBeenCalled()
    expect(mocks.deleteAutomatic).toHaveBeenCalledWith(
      'tenant_1',
      'iss_34',
      'pull-request',
      '8'
    )
  })

  it('records a generated branch and fires the creation trigger once through the writer', async () => {
    await linkGitHubDevelopmentObject(connection, {
      kind: 'branch',
      url: 'https://github.com/876/repo/tree/proj-34-work',
      externalId: 'proj-34-work',
      label: 'proj-34-work',
      branch: 'proj-34-work',
      generated: true,
      actorUserId: 'usr_1',
      triggerOnCreate: 'development.branch.created',
    })
    expect(mocks.upsertGitHub.mock.calls[0]![0]).toMatchObject({
      referenceSource: 'generated-branch',
      tier: 'closing',
    })
    const onCreate = mocks.upsertGitHub.mock.calls[0]![2].onCreate
    expect(onCreate({ id: 'devl_9' })).toMatchObject({
      trigger: 'development.branch.created',
      payload: {
        issueId: 'iss_34',
        actorUserId: 'usr_1',
        developmentLinkId: 'devl_9',
      },
    })
  })

  it('rejects objects outside the connected repository and follows a rename', async () => {
    expect(
      await linkGitHubDevelopmentObject(connection, {
        ...pr,
        url: 'https://github.com/other/repo/pull/8',
        title: 'PROJ-34',
      })
    ).toBe(0)
    const renamed = { ...connection, fullName: '876/renamed' }
    expect(
      await linkGitHubDevelopmentObject(renamed, { ...pr, title: 'PROJ-34' })
    ).toBe(0)
    expect(
      await linkGitHubDevelopmentObject(renamed, {
        ...pr,
        url: 'https://github.com/876/renamed/pull/8',
        title: 'PROJ-34',
        codePullRequestId: 'cpr_1',
      })
    ).toBe(1)
    expect(mocks.upsertGitHub.mock.calls[0]![0]).toMatchObject({
      codePullRequestId: 'cpr_1',
    })
  })
})

describe('emitPullRequestTriggers', () => {
  const pullRequest = {
    id: 'cpr_1',
    number: 8,
    url: pr.url,
    draft: false,
    baseBranch: 'main',
    headBranch: 'proj-34-x',
  }
  it('emits one event per linked Issue and trigger with ids and branches only', async () => {
    mocks.listIssueLinks.mockResolvedValue([
      {
        id: 'devl_1',
        tier: 'closing',
        referenceSource: 'branch',
        workItemId: 'iss_34',
        workItem: { projectId: 'prj_1', teamId: null, identifier: 'PROJ-34' },
      },
      {
        id: 'devl_2',
        tier: 'relation',
        referenceSource: 'body',
        workItemId: 'iss_35',
        workItem: {
          projectId: 'prj_1',
          teamId: 'team_1',
          identifier: 'PROJ-35',
        },
      },
    ])
    expect(
      await emitPullRequestTriggers(
        connection,
        pullRequest,
        ['development.pull-request.merged'],
        { deliveryId: 'd1' }
      )
    ).toBe(2)
    const events = mocks.appendEvents.mock.calls[0]![1]
    expect(events).toHaveLength(2)
    expect(events[0].payload).toMatchObject({
      issueId: 'iss_34',
      tier: 'closing',
      targetBranch: 'main',
      sourceBranch: 'proj-34-x',
      deliveryId: 'd1',
    })
    expect(JSON.stringify(events)).not.toContain('title')
  })
  it('does not enqueue triggers a retried delivery already emitted', async () => {
    mocks.listIssueLinks.mockResolvedValue([
      {
        id: 'devl_1',
        tier: 'closing',
        referenceSource: 'branch',
        workItemId: 'iss_34',
        workItem: { projectId: 'prj_1', teamId: null, identifier: 'PROJ-34' },
      },
    ])
    mocks.withoutDelivered.mockResolvedValueOnce([])
    expect(
      await emitPullRequestTriggers(
        connection,
        pullRequest,
        ['development.pull-request.merged'],
        { deliveryId: 'd1' }
      )
    ).toBe(0)
    expect(mocks.withoutDelivered).toHaveBeenCalledWith(
      'tenant_1',
      'd1',
      expect.any(Array)
    )
    expect(mocks.appendEvents.mock.calls[0]![1]).toEqual([])
  })
  it('does nothing without triggers', async () => {
    expect(await emitPullRequestTriggers(connection, pullRequest, [])).toBe(0)
    expect(mocks.appendEvents).not.toHaveBeenCalled()
  })
})

describe('default-branch commit trigger', () => {
  it('asks the repository to fire once per link, not only on creation', async () => {
    mocks.resolveIssues.mockResolvedValue(
      new Map([['PROJ-34', issue('iss_34', 'PROJ-34')]])
    )
    await linkGitHubDevelopmentObject(connection, {
      kind: 'commit',
      url: 'https://github.com/876/repo/commit/' + 'a'.repeat(40),
      externalId: 'a'.repeat(40),
      label: 'fix',
      branch: 'main',
      references: referencesFromCommit('Fixes PROJ-34'),
      triggerOnCreate: 'development.commit.default-branch',
    })
    const options = mocks.upsertGitHub.mock.calls[0]![2]
    expect(options.onFirst.key).toBe('defaultBranchSeen')
    expect(options.onFirst.event({ id: 'devl_1' }).trigger).toBe(
      'development.commit.default-branch'
    )
    expect(options.onCreate).toBeUndefined()
  })
})
