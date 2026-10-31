import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prismaMock,
  tenantsMock,
  commentsMock,
  timeMock,
  issuesMock,
  authorizeIssueMutationMock,
} = vi.hoisted(() => ({
  prismaMock: {
    gitHubUserLink: { findUnique: vi.fn() },
    gitHubProjectConfig: { findFirst: vi.fn() },
    gitHubSmartCommitExecution: { createMany: vi.fn() },
    team: { findFirst: vi.fn() },
    project: { findFirst: vi.fn() },
    workItemDevelopmentLink: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    codePullRequest: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  tenantsMock: {
    resolveOrganizationId: vi.fn(),
  },
  commentsMock: {
    create: vi.fn(),
  },
  timeMock: {
    createTimeEntry: vi.fn(),
  },
  issuesMock: {
    create: vi.fn(),
    update: vi.fn(),
  },
  authorizeIssueMutationMock: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: prismaMock,
}))
vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../../comments/index.js', () => commentsMock)
vi.mock('../../time/index.js', () => timeMock)
vi.mock('../../issues/index.js', () => issuesMock)
vi.mock('../../issues/issue-authorization.js', () => ({
  authorizeIssueMutation: authorizeIssueMutationMock,
}))

import {
  parseDurationToMinutes,
  parseSmartCommitCommands,
} from '../smart-commits.js'
import { extractTeamNewKeys } from '../team-new.js'
import {
  executeSmartCommitsForPush,
  linkDeploymentToPullRequestIssues,
  processTeamNewForPullRequest,
} from '../development-links.webhook.js'

const CONNECTION = {
  tenantId: 'ten_1',
  repositoryId: 'repo_1',
  fullName: 'acme/web',
}

describe('smart commit grammar', () => {
  it('parses duration strings into minutes', () => {
    expect(parseDurationToMinutes('2h')).toBe(120)
    expect(parseDurationToMinutes('30m')).toBe(30)
    expect(parseDurationToMinutes('1h 30m')).toBe(90)
    expect(parseDurationToMinutes('1.5h')).toBe(90)
    expect(parseDurationToMinutes('2d')).toBe(960)
    expect(parseDurationToMinutes('invalid')).toBeNull()
  })

  it('parses structured smart commit commands from commit message', () => {
    const message = 'PROJ-1 #comment Fixed the buffer overflow #time 2h #done'
    const commands = parseSmartCommitCommands(message)

    expect(commands).toEqual([
      {
        issueIdentifier: 'PROJ-1',
        action: 'comment',
        text: 'Fixed the buffer overflow',
      },
      {
        issueIdentifier: 'PROJ-1',
        action: 'time',
        minutes: 120,
      },
      {
        issueIdentifier: 'PROJ-1',
        action: 'done',
      },
    ])
  })

  it('handles multiple issues on separate lines', () => {
    const message = `
      PROJ-1 #done
      PROJ-2 #time 45m #comment Investigation complete
    `
    const commands = parseSmartCommitCommands(message)

    expect(commands).toEqual([
      {
        issueIdentifier: 'PROJ-1',
        action: 'done',
      },
      {
        issueIdentifier: 'PROJ-2',
        action: 'time',
        minutes: 45,
      },
      {
        issueIdentifier: 'PROJ-2',
        action: 'comment',
        text: 'Investigation complete',
      },
    ])
  })

  it('ignores commands inside fenced code blocks and backticks', () => {
    const message = `
      PROJ-10 #comment Updated the docs
      \`\`\`
      PROJ-99 #done #time 5h
      \`\`\`
      Inline \`PROJ-88 #done\` ignored
    `
    const commands = parseSmartCommitCommands(message)

    expect(commands).toEqual([
      {
        issueIdentifier: 'PROJ-10',
        action: 'comment',
        text: 'Updated the docs',
      },
    ])
  })
})

describe('executeSmartCommitsForPush', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMock.resolveOrganizationId.mockResolvedValue('org_1')
    authorizeIssueMutationMock.mockResolvedValue(null)
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  it('ignores commits from unlinked GitHub authors (no anonymous execution)', async () => {
    prismaMock.gitHubUserLink.findUnique.mockResolvedValueOnce(null)

    const executed = await executeSmartCommitsForPush(CONNECTION, {
      id: 'a'.repeat(40),
      authorGithubUserId: '999',
      smartCommands: [{ issueIdentifier: 'PROJ-1', action: 'done' }],
    })

    expect(executed).toBe(0)
    expect(issuesMock.update).not.toHaveBeenCalled()
    expect(commentsMock.create).not.toHaveBeenCalled()
    expect(timeMock.createTimeEntry).not.toHaveBeenCalled()
  })

  it('ignores commands when the linked user lacks permission', async () => {
    prismaMock.gitHubUserLink.findUnique.mockResolvedValueOnce({
      userId: 'usr_1',
    })
    authorizeIssueMutationMock.mockResolvedValueOnce({
      code: 'projects/forbidden',
      message: 'Forbidden',
      httpStatus: 403,
    })

    const executed = await executeSmartCommitsForPush(CONNECTION, {
      id: 'a'.repeat(40),
      authorGithubUserId: '42',
      smartCommands: [{ issueIdentifier: 'PROJ-1', action: 'done' }],
    })

    expect(executed).toBe(0)
    expect(prismaMock.gitHubSmartCommitExecution.createMany).not.toHaveBeenCalled()
    expect(issuesMock.update).not.toHaveBeenCalled()
  })

  it('enforces cross-tenant isolation and smartCommitsEnabled opt-in', async () => {
    prismaMock.gitHubUserLink.findUnique.mockResolvedValueOnce({
      userId: 'usr_1',
    })
    // Foreign tenant issue does not resolve in connection.tenantId
    prismaMock.$queryRaw.mockResolvedValueOnce([
      {
        candidate: 'PROJ-1',
        id: 'iss_1',
        identifier: 'PROJ-1',
        project_id: 'prj_1',
        team_id: 'team_1',
      },
    ])
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValueOnce({
      smartCommitsEnabled: false,
    })

    const executed = await executeSmartCommitsForPush(CONNECTION, {
      id: 'a'.repeat(40),
      authorGithubUserId: '42',
      smartCommands: [
        { issueIdentifier: 'FOREIGN-1', action: 'done' },
        { issueIdentifier: 'PROJ-1', action: 'done' },
      ],
    })

    expect(executed).toBe(0)
    expect(issuesMock.update).not.toHaveBeenCalled()
  })

  it('executes #comment, #time, and #done as the linked user and deduplicates on replay', async () => {
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue({
      userId: 'usr_1',
    })
    prismaMock.$queryRaw.mockResolvedValue([
      {
        candidate: 'PROJ-1',
        id: 'iss_1',
        identifier: 'PROJ-1',
        project_id: 'prj_1',
        team_id: 'team_1',
      },
    ])
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValue({
      smartCommitsEnabled: true,
    })
    prismaMock.gitHubSmartCommitExecution.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      // Replay returns count: 0
      .mockResolvedValueOnce({ count: 0 })

    const commands = parseSmartCommitCommands(
      'PROJ-1 #comment Shipped fix #time 1h 30m #done'
    )
    const first = await executeSmartCommitsForPush(CONNECTION, {
      id: 'b'.repeat(40),
      authorGithubUserId: '42',
      smartCommands: commands,
    })

    expect(first).toBe(3)
    expect(commentsMock.create).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { authorUserId: 'usr_1', body: 'Shipped fix' },
      { type: 'user', id: 'usr_1' }
    )
    expect(timeMock.createTimeEntry).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        projectId: 'prj_1',
        issueId: 'iss_1',
        userId: 'usr_1',
        durationMinutes: 90,
      })
    )
    expect(issuesMock.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      {
        status: 'done',
        actorUserId: 'usr_1',
        actor: { type: 'user', id: 'usr_1' },
      },
      {
        organizationId: 'org_1',
        actor: { type: 'user', id: 'usr_1' },
      }
    )

    // Replay of #done is a no-op
    const replay = await executeSmartCommitsForPush(CONNECTION, {
      id: 'b'.repeat(40),
      authorGithubUserId: '42',
      smartCommands: [{ issueIdentifier: 'PROJ-1', action: 'done' }],
    })
    expect(replay).toBe(0)
    expect(issuesMock.update).toHaveBeenCalledTimes(1)
  })
})

describe('PR-created Issues ({TEAM}-NEW)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tenantsMock.resolveOrganizationId.mockResolvedValue('org_1')
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  it('extracts unique uppercase keys from {TEAM}-NEW outside code blocks', () => {
    const body = `
       Implements ENG-NEW and core-new.
      \`SKIP-NEW\`
      \`\`\`
      BLOCK-NEW
      \`\`\`
    `
    expect(extractTeamNewKeys(body)).toEqual(['ENG', 'CORE'])
  })

  it('creates an Issue from sanitized PR title, links as closing (team-new), and is idempotent per PR', async () => {
    prismaMock.team.findFirst.mockResolvedValue({
      id: 'team_eng',
      projectTeams: [{ projectId: 'prj_1' }],
    })
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValue({
      teamNewEnabled: true,
    })
    prismaMock.workItemDevelopmentLink.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'dl_existing' })
    issuesMock.create.mockResolvedValueOnce({
      data: { id: 'iss_new', identifier: 'ENG-10' },
      error: null,
    })
    prismaMock.workItemDevelopmentLink.findUnique.mockResolvedValueOnce(null)
    prismaMock.workItemDevelopmentLink.upsert.mockResolvedValueOnce({
      id: 'dl_1',
      tenantId: 'ten_1',
      workItemId: 'iss_new',
      kind: 'pull-request',
      url: 'https://github.com/acme/web/pull/15',
      label: 'ENG-NEW: Fix race condition',
      externalId: '15',
      state: 'open',
      runId: null,
      executionId: null,
      repositoryId: 'repo_1',
      codePullRequestId: 'cpr_15',
      tier: 'closing',
      referenceSource: 'team-new',
      metadata: { source: 'github-webhook' },
      createdAt: 1700000000n,
      updatedAt: 1700000000n,
    })

    const prInput = {
      number: 15,
      url: 'https://github.com/acme/web/pull/15',
      title: 'ENG-NEW Fix race condition',
      state: 'open' as const,
      codePullRequestId: 'cpr_15',
      teamNewKeys: ['ENG'],
    }

    const first = await processTeamNewForPullRequest(CONNECTION, prInput)
    expect(first).toBe(1)
    expect(issuesMock.create).toHaveBeenCalledWith(
      'org_1',
      {
        title: 'Fix race condition',
        projectId: 'prj_1',
        teamId: 'team_eng',
      },
      {
        organizationId: 'org_1',
        actor: { type: 'system', id: 'integration:github' },
      }
    )
    expect(prismaMock.workItemDevelopmentLink.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          workItemId: 'iss_new',
          kind: 'pull-request',
          tier: 'closing',
          referenceSource: 'team-new',
        }),
      })
    )

    // Replay of the same PR does not create a duplicate Issue
    const second = await processTeamNewForPullRequest(CONNECTION, prInput)
    expect(second).toBe(0)
    expect(issuesMock.create).toHaveBeenCalledTimes(1)
  })
})

describe('linkDeploymentToPullRequestIssues', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  it('upserts kind: deployment link on PR-linked Issues and ignores out-of-order older statuses', async () => {
    prismaMock.codePullRequest.findMany.mockResolvedValue([{ id: 'cpr_1' }])
    prismaMock.workItemDevelopmentLink.findMany.mockResolvedValue([
      { workItemId: 'iss_1', codePullRequestId: 'cpr_1' },
    ])
    prismaMock.workItemDevelopmentLink.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'dl_dep',
        state: 'success',
        url: 'https://app-preview.vercel.app',
        metadata: {
          environment: 'Preview',
          status: 'success',
          url: 'https://app-preview.vercel.app',
          observedAt: 200,
        },
      })
    prismaMock.workItemDevelopmentLink.upsert.mockResolvedValue({})

    const count1 = await linkDeploymentToPullRequestIssues(CONNECTION, {
      deploymentId: 'dep_1',
      sha: 'c'.repeat(40),
      environment: 'Preview',
      state: 'success',
      provider: 'vercel',
      url: 'https://app-preview.vercel.app',
      updatedAt: 200,
    })

    expect(count1).toBe(1)
    expect(prismaMock.workItemDevelopmentLink.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          workItemId: 'iss_1',
          kind: 'deployment',
          externalId: 'repo_1:Preview',
          state: 'success',
          url: 'https://app-preview.vercel.app',
          metadata: expect.objectContaining({
            environment: 'Preview',
            status: 'success',
            url: 'https://app-preview.vercel.app',
            observedAt: 200,
          }),
        }),
      })
    )

    // Older out-of-order pending event (updatedAt: 150 < 200) is ignored
    const count2 = await linkDeploymentToPullRequestIssues(CONNECTION, {
      deploymentId: 'dep_1',
      sha: 'c'.repeat(40),
      environment: 'Preview',
      state: 'pending',
      provider: 'vercel',
      url: null,
      updatedAt: 150,
    })

    expect(count2).toBe(0)
    expect(prismaMock.workItemDevelopmentLink.upsert).toHaveBeenCalledTimes(1)
  })
})
