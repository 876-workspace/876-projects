import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  prismaMock,
  tenantsMock,
  commentsMock,
  timeMock,
  issuesMock,
  membershipMock,
  identityMock,
  teamsMock,
} = vi.hoisted(() => ({
  prismaMock: {
    gitHubUserLink: { findUnique: vi.fn(), findMany: vi.fn() },
    gitHubProjectConfig: { findFirst: vi.fn() },
    gitHubSmartCommitExecution: { createMany: vi.fn(), deleteMany: vi.fn() },
    gitHubTeamNewClaim: {
      createMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    projectRepository: { findFirst: vi.fn() },
    team: { findFirst: vi.fn() },
    project: { findFirst: vi.fn() },
    projectMember: { findFirst: vi.fn() },
    projectTeam: { findMany: vi.fn() },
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
  membershipMock: { isWorkspaceMember: vi.fn() },
  identityMock: {
    loadCoreTeamPeople: vi.fn(),
    resolveTeamFlags: vi.fn(),
    teamPrincipal: vi.fn((tenantId: string) => ({ tenantId })),
  },
  teamsMock: {
    canReadTeamIssue: vi.fn(),
    canCommentTeamIssue: vi.fn(),
    canEditTeamIssue: vi.fn(),
    canCreateIssueForTeam: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: prismaMock,
}))
vi.mock('../../tenants/index.js', () => tenantsMock)
vi.mock('../../comments/index.js', () => commentsMock)
vi.mock('../../time/index.js', () => timeMock)
vi.mock('../../issues/index.js', () => issuesMock)
// Core is the data source: membership, permissions and Team flags. The
// authorization code under test (authorizeIssueMutation, canRunSmartCommit) is real.
vi.mock('../../../platform/workspace-membership.js', async (original) => ({
  ...(await original<
    typeof import('../../../platform/workspace-membership.js')
  >()),
  ...membershipMock,
}))
vi.mock('../../../platform/team-identity.js', async (original) => ({
  ...(await original<typeof import('../../../platform/team-identity.js')>()),
  ...identityMock,
}))
vi.mock('../../teams/index.js', async (original) => ({
  ...(await original<typeof import('../../teams/index.js')>()),
  ...teamsMock,
}))

import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'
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

  it('keeps a comment whole when it mentions another issue key', () => {
    expect(
      parseSmartCommitCommands('PROJ-1 #comment see PROJ-2 for context')
    ).toEqual([
      {
        issueIdentifier: 'PROJ-1',
        action: 'comment',
        text: 'see PROJ-2 for context',
      },
    ])
    expect(
      parseSmartCommitCommands(
        'PROJ-1 #comment blocked by PROJ-2, PROJ-3 and more #time 1h'
      )
    ).toEqual([
      {
        issueIdentifier: 'PROJ-1',
        action: 'comment',
        text: 'blocked by PROJ-2, PROJ-3 and more',
      },
      { issueIdentifier: 'PROJ-1', action: 'time', minutes: 60 },
    ])
    // A key directly followed by a command still opens its own group.
    expect(parseSmartCommitCommands('PROJ-1 #done PROJ-2 #done')).toEqual([
      { issueIdentifier: 'PROJ-1', action: 'done' },
      { issueIdentifier: 'PROJ-2', action: 'done' },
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
  const ALL = [
    'issues.edit',
    'comments.create',
    'projects.edit',
    'issues.create',
  ]
  const person = (permissions: string[], overrides = {}) => ({
    membershipId: 'mem_1',
    userId: 'usr_1',
    organizationRole: 'member',
    status: 'active',
    memberType: 'member',
    projectsAccess: true,
    permissions,
    ...overrides,
  })
  const issueRow = {
    candidate: 'PROJ-1',
    id: 'iss_1',
    identifier: 'PROJ-1',
    project_id: 'prj_1',
    team_id: 'team_1',
  }
  const push = (overrides: Record<string, unknown> = {}) => ({
    id: 'b'.repeat(40),
    authorGithubUserId: '42',
    pusherGithubUserId: '42',
    ...overrides,
  })
  const claims = () =>
    prismaMock.gitHubSmartCommitExecution.createMany.mock.calls.map(
      (call) => call[0].data[0].command
    )

  beforeEach(() => {
    vi.resetAllMocks()
    completeProjectAccessPrisma(prismaMock, {
      organizationForTenant: (tenantId) =>
        tenantId === 'ten_1' ? 'org_1' : null,
    })
    tenantsMock.resolveOrganizationId.mockResolvedValue('org_1')
    membershipMock.isWorkspaceMember.mockResolvedValue(true)
    identityMock.teamPrincipal.mockImplementation((tenantId: string) => ({
      tenantId,
    }))
    identityMock.loadCoreTeamPeople.mockResolvedValue([person(ALL)])
    identityMock.resolveTeamFlags.mockResolvedValue(new Set())
    teamsMock.canReadTeamIssue.mockResolvedValue(true)
    teamsMock.canCommentTeamIssue.mockResolvedValue(true)
    teamsMock.canEditTeamIssue.mockResolvedValue(true)
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue({ userId: 'usr_1' })
    prismaMock.$queryRaw.mockResolvedValue([issueRow])
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValue({
      smartCommitsEnabled: true,
    })
    prismaMock.project.findFirst.mockResolvedValue({
      id: 'prj_1',
      tenantId: 'ten_1',
      visibility: 'organization',
    })
    prismaMock.projectMember.findFirst.mockResolvedValue(null)
    prismaMock.projectTeam.findMany.mockResolvedValue([])
    prismaMock.projectRepository.findFirst.mockResolvedValue({ id: 'pr_1' })
    prismaMock.gitHubSmartCommitExecution.createMany.mockResolvedValue({
      count: 1,
    })
    prismaMock.gitHubSmartCommitExecution.deleteMany.mockResolvedValue({
      count: 1,
    })
    commentsMock.create.mockResolvedValue({ data: { id: 'c1' }, error: null })
    timeMock.createTimeEntry.mockResolvedValue({
      data: { id: 't1' },
      error: null,
    })
    issuesMock.update.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  const all = parseSmartCommitCommands('PROJ-1 #comment note #time 1h #done')

  it('ignores commits from unlinked GitHub authors (no anonymous execution)', async () => {
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue(null)
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({ smartCommands: all })
    )
    expect(executed).toBe(0)
    expect(issuesMock.update).not.toHaveBeenCalled()
    expect(commentsMock.create).not.toHaveBeenCalled()
    expect(timeMock.createTimeEntry).not.toHaveBeenCalled()
  })

  it('does nothing for a linked user without a Projects assignment', async () => {
    identityMock.loadCoreTeamPeople.mockResolvedValue([
      person(ALL, { projectsAccess: false }),
    ])
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(0)
    identityMock.loadCoreTeamPeople.mockResolvedValue([])
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(0)
    expect(
      prismaMock.gitHubSmartCommitExecution.createMany
    ).not.toHaveBeenCalled()
  })

  it('a viewer with a GitHub link cannot comment, log time or complete Issues', async () => {
    identityMock.loadCoreTeamPeople.mockResolvedValue([
      person(['projects.view', 'issues.view', 'comments.view']),
    ])
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({ smartCommands: all })
    )
    expect(executed).toBe(0)
    expect(commentsMock.create).not.toHaveBeenCalled()
    expect(timeMock.createTimeEntry).not.toHaveBeenCalled()
    expect(issuesMock.update).not.toHaveBeenCalled()
    expect(
      prismaMock.gitHubSmartCommitExecution.createMany
    ).not.toHaveBeenCalled()
  })

  it.each([
    ['comments.create', { comment: 1, time: 0, done: 0 }],
    ['projects.edit', { comment: 0, time: 1, done: 0 }],
    ['issues.edit', { comment: 0, time: 0, done: 1 }],
  ])(
    'needs the route permission for each command: only %s',
    async (permission, expected) => {
      identityMock.loadCoreTeamPeople.mockResolvedValue([person([permission])])
      const executed = await executeSmartCommitsForPush(
        CONNECTION,
        push({ smartCommands: all })
      )
      expect(executed).toBe(1)
      expect(commentsMock.create).toHaveBeenCalledTimes(expected.comment)
      expect(timeMock.createTimeEntry).toHaveBeenCalledTimes(expected.time)
      expect(issuesMock.update).toHaveBeenCalledTimes(expected.done)
    }
  )

  it('respects project and Team visibility unconditionally (no flag)', async () => {
    teamsMock.canReadTeamIssue.mockResolvedValue(false)
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(0)
    expect(commentsMock.create).not.toHaveBeenCalled()

    teamsMock.canReadTeamIssue.mockResolvedValue(true)
    teamsMock.canEditTeamIssue.mockResolvedValue(false)
    teamsMock.canCommentTeamIssue.mockResolvedValue(true)
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(2)
    expect(issuesMock.update).not.toHaveBeenCalled()

    // An Issue in a private project is blocked for a non-member even without a Team.
    prismaMock.$queryRaw.mockResolvedValue([{ ...issueRow, team_id: null }])
    prismaMock.project.findFirst.mockResolvedValue({
      id: 'prj_1',
      tenantId: 'ten_1',
      visibility: 'private',
    })
    commentsMock.create.mockClear()
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(0)
  })

  it('does not use the pusher when the commit has no author data', async () => {
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({
        authorGithubUserId: null,
        authorGithubLogin: null,
        smartCommands: all,
      })
    )
    expect(executed).toBe(0)
    expect(prismaMock.gitHubUserLink.findUnique).not.toHaveBeenCalled()
    expect(commentsMock.create).not.toHaveBeenCalled()
  })

  it("does not run another person's commit for a linked pusher", async () => {
    // Alice authored; Bob (linked, id 42) pushed.
    prismaMock.gitHubUserLink.findMany.mockResolvedValue([
      { userId: 'usr_alice', githubUserId: '7' },
    ])
    const byLogin = await executeSmartCommitsForPush(
      CONNECTION,
      push({
        authorGithubUserId: null,
        authorGithubLogin: 'alice',
        smartCommands: all,
      })
    )
    expect(byLogin).toBe(0)
    const byId = await executeSmartCommitsForPush(
      CONNECTION,
      push({ authorGithubUserId: '7', smartCommands: all })
    )
    expect(byId).toBe(0)
    expect(commentsMock.create).not.toHaveBeenCalled()
    expect(issuesMock.update).not.toHaveBeenCalled()
  })

  it('resolves a login-only author when that author is also the pusher', async () => {
    prismaMock.gitHubUserLink.findMany.mockResolvedValue([
      { userId: 'usr_1', githubUserId: '42' },
    ])
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({
        authorGithubUserId: null,
        authorGithubLogin: 'Bob',
        smartCommands: all,
      })
    )
    expect(executed).toBe(3)
    expect(prismaMock.gitHubUserLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          githubLogin: { equals: 'Bob', mode: 'insensitive' },
        }),
      })
    )
  })

  it('requires the pushing repository to be connected to the Issue Project', async () => {
    prismaMock.projectRepository.findFirst.mockResolvedValue(null)
    expect(
      await executeSmartCommitsForPush(CONNECTION, push({ smartCommands: all }))
    ).toBe(0)
    expect(prismaMock.projectRepository.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'ten_1',
          projectId: 'prj_1',
          repositoryId: 'repo_1',
        },
      })
    )
    expect(commentsMock.create).not.toHaveBeenCalled()
  })

  it('enforces cross-tenant isolation and smartCommitsEnabled opt-in', async () => {
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValue({
      smartCommitsEnabled: false,
    })
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({
        smartCommands: [
          { issueIdentifier: 'FOREIGN-1', action: 'done' },
          { issueIdentifier: 'PROJ-1', action: 'done' },
        ],
      })
    )
    expect(executed).toBe(0)
    expect(issuesMock.update).not.toHaveBeenCalled()
  })

  it('executes as the linked user with their permissions, and deduplicates on replay', async () => {
    prismaMock.gitHubSmartCommitExecution.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 })
    const commands = parseSmartCommitCommands(
      'PROJ-1 #comment Shipped fix #time 1h 30m #done'
    )
    const first = await executeSmartCommitsForPush(
      CONNECTION,
      push({ smartCommands: commands })
    )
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
        permissions: ALL,
      }
    )
    const replay = await executeSmartCommitsForPush(
      CONNECTION,
      push({ smartCommands: [{ issueIdentifier: 'PROJ-1', action: 'done' }] })
    )
    expect(replay).toBe(0)
    expect(issuesMock.update).toHaveBeenCalledTimes(1)
  })

  it('runs two #time commands in one commit, each under its own claim', async () => {
    const commands = parseSmartCommitCommands(
      'PROJ-1 #time 1h\nPROJ-1 #time 30m'
    )
    expect(commands).toHaveLength(2)
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({ smartCommands: commands })
    )
    expect(executed).toBe(2)
    expect(claims()).toEqual(['time:0', 'time:1'])
    expect(timeMock.createTimeEntry).toHaveBeenCalledTimes(2)
    // Replaying the same commit hits the same two keys.
    prismaMock.gitHubSmartCommitExecution.createMany.mockResolvedValue({
      count: 0,
    })
    expect(
      await executeSmartCommitsForPush(
        CONNECTION,
        push({ smartCommands: commands })
      )
    ).toBe(0)
    expect(claims().slice(2)).toEqual(['time:0', 'time:1'])
    expect(timeMock.createTimeEntry).toHaveBeenCalledTimes(2)
  })

  it('releases the claim and does not count a command whose service returned an error', async () => {
    commentsMock.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found' },
    })
    const executed = await executeSmartCommitsForPush(
      CONNECTION,
      push({
        smartCommands: [
          { issueIdentifier: 'PROJ-1', action: 'comment', text: 'hi' },
        ],
      })
    )
    expect(executed).toBe(0)
    expect(
      prismaMock.gitHubSmartCommitExecution.deleteMany
    ).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        commitSha: 'b'.repeat(40),
        issueId: 'iss_1',
        command: 'comment:0',
      },
    })
  })

  it('releases the claim and rethrows when the action throws, so a retry can run it', async () => {
    timeMock.createTimeEntry.mockRejectedValue(new Error('db down'))
    await expect(
      executeSmartCommitsForPush(
        CONNECTION,
        push({
          smartCommands: [
            { issueIdentifier: 'PROJ-1', action: 'time', minutes: 5 },
          ],
        })
      )
    ).rejects.toThrow('db down')
    expect(
      prismaMock.gitHubSmartCommitExecution.deleteMany
    ).toHaveBeenCalledWith({
      where: expect.objectContaining({ command: 'time:0' }),
    })
  })
})

describe('PR-created Issues ({TEAM}-NEW)', () => {
  const claimRow = (issueId: string | null) => ({ id: 'ghtnc_1', issueId })
  const prInput = {
    number: 15,
    url: 'https://github.com/acme/web/pull/15',
    title: 'ENG-NEW Fix race condition',
    state: 'open' as const,
    codePullRequestId: 'cpr_15',
    teamNewKeys: ['ENG'],
    authorGithubUserId: '42',
  }

  beforeEach(() => {
    vi.resetAllMocks()
    completeProjectAccessPrisma(prismaMock, {
      organizationForTenant: (tenantId) =>
        tenantId === 'ten_1' ? 'org_1' : null,
    })
    tenantsMock.resolveOrganizationId.mockResolvedValue('org_1')
    identityMock.teamPrincipal.mockImplementation((tenantId: string) => ({
      tenantId,
    }))
    identityMock.loadCoreTeamPeople.mockResolvedValue([
      {
        membershipId: 'mem_1',
        userId: 'usr_1',
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: ['issues.create'],
      },
    ])
    identityMock.resolveTeamFlags.mockResolvedValue(new Set())
    teamsMock.canReadTeamIssue.mockResolvedValue(true)
    teamsMock.canCreateIssueForTeam.mockResolvedValue(true)
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue({ userId: 'usr_1' })
    prismaMock.team.findFirst.mockResolvedValue({
      id: 'team_eng',
      projectTeams: [{ projectId: 'prj_1' }],
    })
    prismaMock.project.findFirst.mockImplementation(
      async ({ where }: { where?: { id?: string; key?: unknown } }) =>
        where?.id === 'prj_1'
          ? { id: 'prj_1', tenantId: 'ten_1', visibility: 'organization' }
          : null
    )
    prismaMock.gitHubProjectConfig.findFirst.mockResolvedValue({
      teamNewEnabled: true,
    })
    // The repository belongs to the Team's Project.
    prismaMock.projectMember.findFirst.mockResolvedValue(null)
    prismaMock.projectTeam.findMany.mockResolvedValue([])
    prismaMock.projectRepository.findFirst.mockResolvedValue({ id: 'pr_1' })
    prismaMock.gitHubTeamNewClaim.createMany.mockResolvedValue({ count: 1 })
    prismaMock.gitHubTeamNewClaim.updateMany.mockResolvedValue({ count: 1 })
    prismaMock.gitHubTeamNewClaim.deleteMany.mockResolvedValue({ count: 1 })
    prismaMock.workItemDevelopmentLink.findUnique.mockResolvedValue(null)
    prismaMock.workItemDevelopmentLink.upsert.mockResolvedValue({
      id: 'dl_1',
      tenantId: 'ten_1',
      workItemId: 'iss_new',
      kind: 'pull-request',
      url: prInput.url,
      label: 'x',
      externalId: '15',
      state: 'open',
      runId: null,
      executionId: null,
      repositoryId: 'repo_1',
      codePullRequestId: 'cpr_15',
      tier: 'closing',
      referenceSource: 'team-new',
      metadata: {},
      createdAt: 1n,
      updatedAt: 1n,
    })
    issuesMock.create.mockResolvedValue({
      data: { id: 'iss_new', identifier: 'ENG-10' },
      error: null,
    })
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

  it('claims the PR, creates the Issue from the sanitized title and links it as closing', async () => {
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(1)
    expect(prismaMock.gitHubTeamNewClaim.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            tenantId: 'ten_1',
            repositoryId: 'repo_1',
            pullRequestNumber: 15,
          }),
        ],
        skipDuplicates: true,
      })
    )
    expect(issuesMock.create).toHaveBeenCalledWith(
      'org_1',
      { title: 'Fix race condition', projectId: 'prj_1', teamId: 'team_eng' },
      {
        organizationId: 'org_1',
        actor: { type: 'system', id: 'integration:github' },
        createSource: 'integration',
      }
    )
    expect(prismaMock.gitHubTeamNewClaim.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { issueId: 'iss_new' } })
    )
    expect(prismaMock.workItemDevelopmentLink.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          workItemId: 'iss_new',
          tier: 'closing',
          referenceSource: 'team-new',
        }),
      })
    )
  })

  it('creates exactly one Issue per PR even with several keys', async () => {
    const executed = await processTeamNewForPullRequest(CONNECTION, {
      ...prInput,
      teamNewKeys: ['ENG', 'OPS', 'CORE'],
    })
    expect(executed).toBe(1)
    expect(issuesMock.create).toHaveBeenCalledTimes(1)
    expect(prismaMock.gitHubTeamNewClaim.createMany).toHaveBeenCalledTimes(1)
  })

  it('does not create a second Issue when the claim is already taken', async () => {
    prismaMock.gitHubTeamNewClaim.createMany.mockResolvedValue({ count: 0 })
    prismaMock.gitHubTeamNewClaim.findFirst.mockResolvedValue(
      claimRow('iss_new')
    )
    // Replay re-links the existing Issue but creates nothing.
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(issuesMock.create).not.toHaveBeenCalled()
    expect(prismaMock.workItemDevelopmentLink.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ workItemId: 'iss_new' }),
      })
    )

    // A live claim with no Issue yet belongs to a concurrent delivery.
    prismaMock.gitHubTeamNewClaim.findFirst.mockResolvedValue(claimRow(null))
    prismaMock.gitHubTeamNewClaim.updateMany.mockResolvedValue({ count: 0 })
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(issuesMock.create).not.toHaveBeenCalled()
  })

  it('releases the claim when Issue creation fails or throws', async () => {
    issuesMock.create.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/forbidden' },
    })
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(prismaMock.gitHubTeamNewClaim.deleteMany).toHaveBeenCalledTimes(1)
    issuesMock.create.mockRejectedValueOnce(new Error('boom'))
    await expect(
      processTeamNewForPullRequest(CONNECTION, prInput)
    ).rejects.toThrow('boom')
    expect(prismaMock.gitHubTeamNewClaim.deleteMany).toHaveBeenCalledTimes(2)
  })

  it('does not create an Issue in a Project the repository is not attached to', async () => {
    prismaMock.projectRepository.findFirst.mockResolvedValue(null)
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(prismaMock.gitHubTeamNewClaim.createMany).not.toHaveBeenCalled()
    expect(issuesMock.create).not.toHaveBeenCalled()
  })

  it('enforces Team access: no create without read and create rights on the Team', async () => {
    teamsMock.canReadTeamIssue.mockResolvedValue(true)
    teamsMock.canCreateIssueForTeam.mockResolvedValue(false)
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    teamsMock.canReadTeamIssue.mockResolvedValue(false)
    teamsMock.canCreateIssueForTeam.mockResolvedValue(true)
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(issuesMock.create).not.toHaveBeenCalled()

    teamsMock.canReadTeamIssue.mockResolvedValue(true)
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(1)
    expect(issuesMock.create).toHaveBeenCalledOnce()
  })

  it('does not let outside contributors create Issues', async () => {
    expect(
      await processTeamNewForPullRequest(CONNECTION, {
        ...prInput,
        authorGithubUserId: null,
      })
    ).toBe(0)
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue(null)
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    // Linked but without issues.create.
    prismaMock.gitHubUserLink.findUnique.mockResolvedValue({ userId: 'usr_1' })
    identityMock.loadCoreTeamPeople.mockResolvedValue([
      {
        membershipId: 'mem_1',
        userId: 'usr_1',
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: ['issues.view'],
      },
    ])
    expect(await processTeamNewForPullRequest(CONNECTION, prInput)).toBe(0)
    expect(prismaMock.gitHubTeamNewClaim.createMany).not.toHaveBeenCalled()
    expect(issuesMock.create).not.toHaveBeenCalled()
  })
})

describe('linkDeploymentToPullRequestIssues', () => {
  type Row = {
    id: string
    state: string
    url: string
    metadata: Record<string, unknown>
  }
  let stored: Row | null
  const current = () => stored as Row | null
  const events: string[] = []

  beforeEach(() => {
    vi.resetAllMocks()
    stored = null
    events.length = 0
    prismaMock.codePullRequest.findMany.mockResolvedValue([{ id: 'cpr_1' }])
    prismaMock.workItemDevelopmentLink.findMany.mockResolvedValue([
      { workItemId: 'iss_1', codePullRequestId: 'cpr_1' },
    ])
    prismaMock.$queryRaw.mockImplementation(async () => {
      events.push('lock')
      return [{ locked: true }]
    })
    prismaMock.workItemDevelopmentLink.findUnique.mockImplementation(
      async () => {
        events.push('read')
        return stored
      }
    )
    prismaMock.workItemDevelopmentLink.upsert.mockImplementation(
      async (args: { create: Row; update: Partial<Row> }) => {
        events.push('write')
        stored = stored
          ? ({ ...stored, ...args.update } as Row)
          : { ...args.create }
        return stored
      }
    )
    prismaMock.$transaction.mockImplementation(
      async (cb: (tx: typeof prismaMock) => Promise<unknown>) => cb(prismaMock)
    )
  })

  const deliver = (overrides: Record<string, unknown>) =>
    linkDeploymentToPullRequestIssues(CONNECTION, {
      deploymentId: 'dep_1',
      sha: 'c'.repeat(40),
      environment: 'Preview',
      state: 'success',
      provider: 'vercel',
      url: 'https://app-preview.vercel.app',
      updatedAt: 200,
      ...overrides,
    })

  it('serializes read and write behind a per-Issue lock', async () => {
    await deliver({})
    expect(events).toEqual(['lock', 'read', 'write'])
  })

  it('upserts a deployment link and ignores older out-of-order statuses', async () => {
    expect(await deliver({})).toBe(1)
    expect(current()?.metadata).toMatchObject({
      status: 'success',
      observedAt: 200,
    })
    expect(await deliver({ state: 'pending', updatedAt: 150, url: null })).toBe(
      0
    )
    expect(current()?.state).toBe('success')
  })

  it('does not stamp now on a missing timestamp, so an old replay cannot overwrite newer data', async () => {
    expect(await deliver({ updatedAt: 200 })).toBe(1)
    expect(await deliver({ state: 'failure', updatedAt: null })).toBe(0)
    expect(current()?.state).toBe('success')
    // A first sighting without a timestamp is recorded with observedAt 0 and superseded by any dated status.
    stored = null
    expect(await deliver({ state: 'pending', updatedAt: null })).toBe(1)
    expect(current()?.metadata).toMatchObject({ observedAt: 0 })
    expect(await deliver({ state: 'success', updatedAt: 5 })).toBe(1)
    expect(current()?.state).toBe('success')
  })

  it('orders equal timestamps deterministically regardless of arrival order', async () => {
    const final = async (order: Array<[string, string]>) => {
      stored = null
      for (const [state, deploymentId] of order)
        await deliver({ state, deploymentId, updatedAt: 300 })
      return stored as unknown as Row
    }
    const a = await final([
      ['success', 'dep_1'],
      ['failure', 'dep_2'],
      ['pending', 'dep_3'],
    ])
    const b = await final([
      ['pending', 'dep_3'],
      ['failure', 'dep_2'],
      ['success', 'dep_1'],
    ])
    const c = await final([
      ['failure', 'dep_2'],
      ['pending', 'dep_3'],
      ['success', 'dep_1'],
    ])
    expect(a.state).toBe('failure')
    expect(b.state).toBe('failure')
    expect(c.state).toBe('failure')
    // Same rank: the higher deployment id wins in either order.
    const d = await final([
      ['success', 'dep_1'],
      ['success', 'dep_9'],
    ])
    const e = await final([
      ['success', 'dep_9'],
      ['success', 'dep_1'],
    ])
    expect(d.metadata.deploymentId).toBe('dep_9')
    expect(e.metadata.deploymentId).toBe('dep_9')
  })

  it('uses the validated non-preview URL for the link', async () => {
    await deliver({
      provider: null,
      url: null,
      linkUrl: 'https://deploy.example.com/app',
    })
    expect(current()?.url).toBe('https://deploy.example.com/app')
  })
})
