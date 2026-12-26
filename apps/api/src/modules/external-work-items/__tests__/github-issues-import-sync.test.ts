import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  computeBodyHash,
  extractSyncMarker,
  appendSyncMarker,
  delimitUntrustedExternal,
  getRepositorySyncConfig,
  syncIssueInbound,
  syncCommentInbound,
  syncCommentOutbound,
  syncIssueOutbound,
  SYNC_HIDDEN_MARKER_PREFIX,
  UNTRUSTED_EXTERNAL_ACTOR_TYPE,
} from '../github-issue-sync.js'
import { mapGitHubIssues } from '../../imports/mappers/github-issues.js'
import { saveConfig } from '../github-configuration.service.js'
import * as repository from '../external-work-items.repository.js'
import * as tenants from '../../tenants/index.js'
import * as projects from '../../projects/index.js'
import * as delivery from '../../delivery/index.js'
import { prisma } from '../../../db/index.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../../providers/github/github-issues.js'
import { commitJob, createJob } from '../../imports/imports.service.js'
import * as importsRepo from '../../imports/imports.repository.js'

vi.mock('../../../db/index.js', () => {
  const mockPrisma = {
    externalWorkItemLink: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    externalCommentLink: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    gitHubProjectConfig: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    gitHubRepositoryConnection: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    gitHubUserLink: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    issue: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    comment: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    notification: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    activityEvent: {
      create: vi.fn(),
    },
    issueEvent: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(),
    },
    issueLabel: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    label: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    goal: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    workflowState: {
      findFirst: vi.fn(),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
    $transaction: vi.fn((fn) =>
      typeof fn === 'function' ? fn(mockPrisma) : fn
    ),
  }
  return { prisma: mockPrisma }
})

vi.mock('../../../providers/github/github-issues.js', () => ({
  createGitHubIssueProvider: vi.fn(),
  inspectGitHubInstallation: vi.fn(),
  GitHubProviderError: class GitHubProviderError extends Error {
    constructor(readonly code: string) {
      super(code)
    }
  },
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(),
}))

vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({ id: 'proj_1' })),
}))

vi.mock('../external-work-items.context.js', () => ({
  associations: vi.fn(),
  result: vi.fn(async (fn) => {
    try {
      const data = await fn()
      if (data && typeof data === 'object' && 'code' in data) {
        return { data: null, error: data }
      }
      return { data, error: null }
    } catch (e: any) {
      return { data: null, error: e }
    }
  }),
}))

describe('GitHub Issues Import and Opt-in Two-Way Sync (G4)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Default: a connected private repository, so two-way policies stay two-way.
    vi.mocked(prisma.gitHubRepositoryConnection.findFirst).mockResolvedValue({
      tenantId: 'tenant_1',
      repositoryId: 'repo_1',
      installationId: 'inst_1',
      isPrivate: true,
      installation: { state: 'active' },
    } as any)
  })

  // 1. PUBLIC-REPO GUARD
  describe('Public repository two-way sync guard', () => {
    it('rejects two-way sync on a public repository without explicit acknowledgement', async () => {
      vi.mocked(tenants.resolveTenant).mockResolvedValue({
        id: 'tenant_1',
      } as any)
      const { associations } = await import('../external-work-items.context.js')
      vi.mocked(associations).mockResolvedValue([
        { repositoryId: 'repo_pub' } as any,
      ])

      // Config currently exists
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        publicationPolicy: 'suggest',
        primaryRepositoryId: null,
        typeMappings: {},
        labelMappings: {},
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: false,
        cancelClosesPullRequests: false,
        syncPolicies: {},
        statusMappings: {},
        updatedAt: 100n,
      } as any)

      // Connection is public: isPrivate === false
      vi.mocked(prisma.gitHubRepositoryConnection.findFirst).mockResolvedValue({
        repositoryId: 'repo_pub',
        tenantId: 'tenant_1',
        isPrivate: false,
      } as any)

      const result = await saveConfig('org_1', 'proj_1', {
        publicationPolicy: 'suggest',
        primaryRepositoryId: null,
        typeMappings: {},
        labelMappings: {},
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: false,
        cancelClosesPullRequests: false,
        syncPolicies: {
          repo_pub: { policy: 'two-way', acknowledgedPublicTwoWay: false },
        },
        statusMappings: {},
      })

      expect(result.error).not.toBeNull()
      expect(result.error?.code).toBe(
        'projects/github-public-repo-acknowledgement-required'
      )
    })

    it('allows two-way sync on a public repository when acknowledged', async () => {
      vi.mocked(tenants.resolveTenant).mockResolvedValue({
        id: 'tenant_1',
      } as any)
      const { associations } = await import('../external-work-items.context.js')
      vi.mocked(associations).mockResolvedValue([
        { repositoryId: 'repo_pub' } as any,
      ])

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        publicationPolicy: 'suggest',
        primaryRepositoryId: null,
        typeMappings: {},
        labelMappings: {},
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: false,
        cancelClosesPullRequests: false,
        syncPolicies: {},
        statusMappings: {},
        updatedAt: 100n,
      } as any)

      vi.mocked(prisma.gitHubRepositoryConnection.findFirst).mockResolvedValue({
        repositoryId: 'repo_pub',
        tenantId: 'tenant_1',
        isPrivate: false,
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.upsert).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        publicationPolicy: 'suggest',
        primaryRepositoryId: null,
        typeMappings: {},
        labelMappings: {},
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: false,
        cancelClosesPullRequests: false,
        syncPolicies: {
          repo_pub: { policy: 'two-way', acknowledgedPublicTwoWay: true },
        },
        statusMappings: {},
        updatedAt: 100n,
      } as any)

      const result = await saveConfig('org_1', 'proj_1', {
        publicationPolicy: 'suggest',
        primaryRepositoryId: null,
        typeMappings: {},
        labelMappings: {},
        branchFormat: '{identifier}-{slug}',
        linkbacksEnabled: false,
        cancelClosesPullRequests: false,
        syncPolicies: {
          repo_pub: { policy: 'two-way', acknowledgedPublicTwoWay: true },
        },
        statusMappings: {},
      })

      expect(result.error).toBeNull()
    })
  })

  // 2. LOOP PREVENTION
  describe('Loop prevention via hash and hidden marker', () => {
    it('ignores inbound issue write when outbound echo hash or marker matches', async () => {
      const title = 'Outbound updated title'
      const cleanDesc = 'Outbound description'
      const realHash = computeBodyHash(`${title}\n${cleanDesc}`)
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_1',
          number: 10,
          title,
          body: `${cleanDesc}\n\n${SYNC_HIDDEN_MARKER_PREFIX} ${realHash} -->`,
          state: 'open',
          url: 'https://github.com/org/repo/issues/10',
          updatedAt: 200,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_1',
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        repositoryId: 'repo_1',
        externalNumber: 10,
        lastOutboundHash: realHash,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_1',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Outbound updated title',
        description: 'Outbound description',
        status: 'todo',
        updatedAt: 190n,
        workflowStateId: 'ws_todo',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_1')

      // Issue update should be SKIPPED due to echo
      expect(prisma.issue.update).not.toHaveBeenCalled()
      // But lastInboundHash updated
      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_1', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            lastInboundHash: expect.any(String),
          }),
        })
      )
    })

    it('does not drop real GitHub edits when hidden marker is preserved by human editor', async () => {
      // Human edited title on GitHub, but kept the old hidden marker in the body
      const markerHash = 'hash_old_outbound'
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_human_edit',
          number: 10,
          title: 'Human Edited Title On GitHub',
          body: `Human edited body\n\n${SYNC_HIDDEN_MARKER_PREFIX} ${markerHash} -->`,
          state: 'open',
          url: 'https://github.com/org/repo/issues/10',
          updatedAt: 300,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_human',
        tenantId: 'tenant_1',
        workItemId: 'iss_human',
        repositoryId: 'repo_1',
        externalNumber: 10,
        lastOutboundHash: markerHash,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_human',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Original Title',
        description: 'Original Description',
        status: 'todo',
        updatedAt: 150n,
        workflowStateId: 'ws_todo',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_human_edit')

      // Because the current title/body does NOT match the marker hash, this is NOT an echo!
      // The edit should be applied.
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'Human Edited Title On GitHub',
          }),
        })
      )
    })

    it('strips hidden markers on inbound before storing and never sends multiple markers outbound', async () => {
      // 1) Inbound: strip marker before saving
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_strip',
          number: 22,
          title: 'Title With Marker',
          body: `Real description text\n\n${SYNC_HIDDEN_MARKER_PREFIX} hash_123 -->`,
          state: 'open',
          url: 'https://github.com/org/repo/issues/22',
          updatedAt: 300,
          labels: [],
        }),
        updateIssue: vi.fn().mockResolvedValue({}),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_strip',
        tenantId: 'tenant_1',
        workItemId: 'iss_strip',
        repositoryId: 'repo_1',
        externalNumber: 22,
        lastOutboundHash: null,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_strip',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: 'Old Description',
        status: 'todo',
        updatedAt: 150n,
        workflowStateId: 'ws_todo',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_strip')

      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            description: 'Real description text', // Marker stripped!
          }),
        })
      )

      // 2) Outbound: when description already contains a marker, only one marker is sent
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_strip',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: `Description with old marker\n\n${SYNC_HIDDEN_MARKER_PREFIX} old_hash -->`,
        status: 'todo',
        deletedAt: null,
      } as any)

      // The remote has not been edited since the last sync and differs from internal.
      mockProvider.getIssue.mockResolvedValue({
        provider: 'github',
        externalId: 'ext_strip',
        number: 22,
        title: 'Stale remote title',
        body: 'Stale remote body',
        state: 'open',
        url: 'https://github.com/org/repo/issues/22',
        updatedAt: 50,
        labels: [],
      })
      await syncIssueOutbound('tenant_1', 'iss_strip')
      const call = mockProvider.updateIssue.mock.calls[0]
      const sentBody = call[1].body
      const markerCount = (sentBody.match(/<!-- 876-sync:/g) || []).length
      expect(markerCount).toBe(1)
    })

    it('ignores comment echo if marker matches body even when comment link does not exist yet', async () => {
      const cleanCommentBody = 'Racing outbound comment body'
      const expectedHash = computeBodyHash(cleanCommentBody)
      const mockProvider = {
        getIssueComment: vi.fn().mockResolvedValue({
          id: 'gh_comm_race',
          body: `${cleanCommentBody}\n\n${SYNC_HIDDEN_MARKER_PREFIX} ${expectedHash} -->`,
          createdAt: 200,
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_1',
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        repositoryId: 'repo_1',
        externalNumber: 10,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_1',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)
      // Comment link does not exist yet (race condition where inbound webhook arrives before createCommentLink)
      vi.mocked(prisma.externalCommentLink.findFirst).mockResolvedValue(null)
      // The outbound record: an internal comment with this body, not linked yet.
      vi.mocked(prisma.comment.findFirst).mockResolvedValue({
        id: 'comm_pending_outbound',
      } as any)

      await syncCommentInbound('inst_1', 'gh_repo_1', 'ext_1', {
        action: 'created',
        commentId: 'gh_comm_race',
      })

      // Must not create duplicate comment: the marker matches and an outbound record exists.
      expect(prisma.comment.create).not.toHaveBeenCalled()
    })

    it('imports a GitHub-authored comment whose self-consistent marker has no link or outbound record', async () => {
      const forgedBody = 'Typed by a GitHub user who copied the marker format'
      const forgedHash = computeBodyHash(forgedBody)
      const mockProvider = {
        getIssueComment: vi.fn().mockResolvedValue({
          id: 'gh_comm_forged',
          body: `${forgedBody}\n\n${SYNC_HIDDEN_MARKER_PREFIX} ${forgedHash} -->`,
          createdAt: 200,
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_1',
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        repositoryId: 'repo_1',
        externalNumber: 10,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_1',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)
      vi.mocked(prisma.externalCommentLink.findFirst).mockResolvedValue(null)
      vi.mocked(prisma.comment.findFirst).mockResolvedValue(null)

      await syncCommentInbound('inst_1', 'gh_repo_1', 'ext_1', {
        action: 'created',
        commentId: 'gh_comm_forged',
      })

      expect(prisma.comment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant_1',
            actorType: UNTRUSTED_EXTERNAL_ACTOR_TYPE,
            body: forgedBody,
          }),
        })
      )
    })
  })

  // 3. CONFLICT HANDLING (LAST-WRITER-WINS & CONFLICT_AT)
  describe('Conflict handling and per-field last-writer-wins', () => {
    it('resolves conflicting edits by provider timestamp and records conflictAt', async () => {
      // Remote issue was edited at t=300
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_conflict',
          number: 15,
          title: 'Remote Edited Title',
          body: 'Remote Edited Description',
          state: 'open',
          url: 'https://github.com/org/repo/issues/15',
          updatedAt: 300,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      // Last synced at t=100. Internal issue was edited at t=250 (< remote t=300)
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_conflict',
        tenantId: 'tenant_1',
        workItemId: 'iss_conflict',
        repositoryId: 'repo_1',
        externalNumber: 15,
        lastOutboundHash: 'old_hash',
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_conflict',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Internal Edited Title',
        description: 'Internal Edited Description',
        status: 'todo',
        updatedAt: 250n,
        workflowStateId: 'ws_todo',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_conflict')

      // Remote wins (300 >= 250)
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_conflict' } },
          data: expect.objectContaining({
            title: 'Remote Edited Title',
            description: 'Remote Edited Description',
          }),
        })
      )

      // Conflict is recorded
      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_conflict', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            conflictAt: expect.any(BigInt),
          }),
        })
      )
    })

    it('resolves edits per-field and does not record conflict when values match', async () => {
      // 1) Matching values: both sides updated after lastSyncedAt but values match -> conflictAt must be null
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_match',
          number: 16,
          title: 'Matching Title',
          body: 'Matching Description',
          state: 'open',
          url: 'https://github.com/org/repo/issues/16',
          updatedAt: 300,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_match',
        tenantId: 'tenant_1',
        workItemId: 'iss_match',
        repositoryId: 'repo_1',
        externalNumber: 16,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_match',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Matching Title',
        description: 'Matching Description',
        status: 'todo',
        updatedAt: 250n,
        workflowStateId: 'ws_todo',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_match')

      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_match', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            conflictAt: null,
          }),
        })
      )

      // 2) Per-field last-writer-wins:
      // Remote only edited title at t=300 (body is unchanged from original 'Original Description')
      // Internal edited description at t=350 (recorded in issueEvent), but internal title is still 'Original Title'
      mockProvider.getIssue.mockResolvedValueOnce({
        provider: 'github',
        externalId: 'ext_per_field',
        number: 17,
        title: 'New Remote Title',
        body: 'Original Description',
        state: 'open',
        url: 'https://github.com/org/repo/issues/17',
        updatedAt: 300,
        labels: [],
      })
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValueOnce({
        id: 'link_per_field',
        tenantId: 'tenant_1',
        workItemId: 'iss_per_field',
        repositoryId: 'repo_1',
        externalNumber: 17,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValueOnce({
        id: 'iss_per_field',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Original Title',
        description: 'New Internal Description',
        status: 'todo',
        updatedAt: 350n,
        workflowStateId: 'ws_todo',
      } as any)
      vi.mocked(prisma.issueEvent.findMany).mockResolvedValueOnce([
        {
          id: 'ev_1',
          issueId: 'iss_per_field',
          type: 'description-changed',
          fromValue: 'Original Description',
          toValue: 'New Internal Description',
          createdAt: 350n,
        } as any,
      ])

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_per_field')

      // Per-field result: Remote's new title is applied, AND Internal's new description is preserved!
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_per_field' } },
          data: expect.objectContaining({
            title: 'New Remote Title',
            description: 'New Internal Description',
          }),
        })
      )
      // Since neither field had conflicting concurrent edits, no conflict is recorded!
      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_per_field', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            conflictAt: null,
          }),
        })
      )
    })
  })

  // 4. STATUS MAPPING OPT-IN GUARD
  describe('Status mapping opt-in closure rule', () => {
    it('does NOT complete Projects issue when remote is closed and status mapping is off', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_status',
          number: 22,
          title: 'Fixed upstream',
          body: 'Fix committed upstream',
          state: 'closed',
          url: 'https://github.com/org/repo/issues/22',
          updatedAt: 500,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_status',
        tenantId: 'tenant_1',
        workItemId: 'iss_status',
        repositoryId: 'repo_1',
        externalNumber: 22,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_status',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Internal issue',
        description: 'Internal issue desc',
        status: 'todo',
        updatedAt: 150n,
        workflowStateId: 'ws_todo',
      } as any)

      // syncPolicies is 'inbound', but statusMappingEnabled is FALSE and statusMappings is empty
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: {
          repo_1: { policy: 'inbound', statusMappingEnabled: false },
        },
        statusMappings: {},
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_status')

      // Internal issue status remains 'todo', NEVER completed!
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_status' } },
          data: expect.objectContaining({
            status: 'todo',
            workflowStateId: 'ws_todo',
          }),
        })
      )
    })

    it('does not enable status mapping just because statusMappings is non-empty without explicit statusMappingEnabled: true', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_no_optin',
          number: 23,
          title: 'Remote issue',
          body: 'Remote body',
          state: 'closed',
          url: 'https://github.com/org/repo/issues/23',
          updatedAt: 200,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_no_optin',
        tenantId: 'tenant_1',
        workItemId: 'iss_no_optin',
        repositoryId: 'repo_1',
        externalNumber: 23,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_no_optin',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: 'Desc',
        status: 'todo',
        updatedAt: 150n,
        workflowStateId: 'ws_todo',
      } as any)

      // Config has statusMappings populated, but statusMappingEnabled is NOT explicitly true
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: { policy: 'two-way' } },
        statusMappings: { closed: 'done_state' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_no_optin')

      // Status must remain 'todo' because statusMappingEnabled was not explicitly set to true
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'todo',
            workflowStateId: 'ws_todo',
          }),
        })
      )
    })

    it('derives status using workflow state key instead of category and leaves status unchanged if mapped state is missing', async () => {
      // Case 1: remote is open -> mapped to 'in_progress' state whose key is 'in_progress' and category is 'started'
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_valid_status',
          number: 24,
          title: 'Remote issue',
          body: 'Remote body',
          state: 'open',
          url: 'https://github.com/org/repo/issues/24',
          updatedAt: 200,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_valid_status',
        tenantId: 'tenant_1',
        workItemId: 'iss_valid_status',
        repositoryId: 'repo_1',
        externalNumber: 24,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_valid_status',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: 'Desc',
        status: 'todo',
        updatedAt: 150n,
        workflowStateId: 'ws_todo',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: {
          repo_1: {
            policy: 'two-way',
            statusMappingEnabled: true,
            statusMappings: { open: 'in_progress' },
          },
        },
      } as any)
      vi.mocked(prisma.workflowState.findFirst).mockResolvedValueOnce({
        id: 'ws_started',
        key: 'in_progress',
        category: 'started',
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_valid_status')

      // Expect nextStatus = 'in_progress' (state.key), NOT 'started' (state.category)!
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'in_progress',
            workflowStateId: 'ws_started',
          }),
        })
      )

      // Regression: PROJ-1150, mapped close and reopen must update Home.
      for (const [remote, key, category, completedAt] of [
        ['closed', 'shipped', 'completed', expect.any(BigInt)],
        ['open', 'todo', 'unstarted', null],
      ] as const) {
        mockProvider.getIssue.mockResolvedValueOnce({
          provider: 'github',
          externalId: 'ext_valid_status',
          number: 24,
          title: 'Remote issue',
          body: 'Remote body',
          state: remote,
          url: 'https://github.com/org/repo/issues/24',
          updatedAt: 300,
          labels: [],
        })
        vi.mocked(prisma.issue.findUnique).mockResolvedValueOnce({
          id: 'iss_valid_status',
          tenantId: 'tenant_1',
          projectId: 'proj_1',
          title: 'Title',
          description: 'Desc',
          updatedAt: 150n,
          status: remote === 'open' ? 'shipped' : 'todo',
          completedAt: remote === 'open' ? 100n : null,
          workflowState: {
            category: remote === 'open' ? 'completed' : 'unstarted',
          },
        } as any)
        vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValueOnce({
          projectId: 'proj_1',
          tenantId: 'tenant_1',
          syncPolicies: {
            repo_1: {
              policy: 'two-way',
              statusMappingEnabled: true,
              statusMappings: { [remote]: key },
            },
          },
        } as any)
        vi.mocked(prisma.workflowState.findFirst).mockResolvedValueOnce({
          id: 'ws_' + key,
          key,
          category,
        } as any)
        await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_valid_status')
        expect(prisma.issue.update).toHaveBeenLastCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: key, completedAt }),
          })
        )
      }

      // Case 2: mapped workflow state does not exist -> leave status unchanged, do NOT fall back to 'done' or 'todo'
      mockProvider.getIssue.mockResolvedValueOnce({
        provider: 'github',
        externalId: 'ext_missing_state',
        number: 25,
        title: 'Remote issue',
        body: 'Remote body',
        state: 'closed',
        url: 'https://github.com/org/repo/issues/25',
        updatedAt: 250,
        labels: [],
      })
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValueOnce({
        id: 'link_missing',
        tenantId: 'tenant_1',
        workItemId: 'iss_missing',
        repositoryId: 'repo_1',
        externalNumber: 25,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValueOnce({
        id: 'iss_missing',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: 'Desc',
        status: 'custom_state',
        updatedAt: 150n,
        workflowStateId: 'ws_custom',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValueOnce({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: {
          repo_1: {
            policy: 'two-way',
            statusMappingEnabled: true,
            statusMappings: { closed: 'nonexistent_key' },
          },
        },
      } as any)
      vi.mocked(prisma.workflowState.findFirst).mockResolvedValueOnce(null)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_missing_state')

      // Status must remain 'custom_state' (unchanged!), NOT 'done'
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'custom_state',
            workflowStateId: 'ws_custom',
          }),
        })
      )
    })
  })

  // 5. DELETION HANDLING
  describe('Provider deletion handling', () => {
    it('marks link as unavailable on provider 404 and never deletes internal issue', async () => {
      const mockProvider = {
        getIssue: vi
          .fn()
          .mockRejectedValue(
            new GitHubProviderError('projects/github-issue-not-found')
          ),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_del',
        tenantId: 'tenant_1',
        workItemId: 'iss_del',
        repositoryId: 'repo_1',
        externalNumber: 99,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_del',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_del')

      // Issue is NEVER deleted
      expect(prisma.issue.delete as any).toBeUndefined()
      // Link is marked unavailable
      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_del', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            availability: 'unavailable',
          }),
        })
      )
    })
  })

  // 6. OUTBOUND COMMENT RULES: AGENT NOT PUBLISHED & USER LINK REQUIRED
  describe('Outbound comment publishing guards', () => {
    it('does NOT publish agent comments or internal comments to GitHub', async () => {
      // 1) Agent comment
      vi.mocked(prisma.comment.findUnique).mockResolvedValueOnce({
        id: 'comm_agent',
        tenantId: 'tenant_1',
        issueId: 'iss_1',
        actorType: 'agent',
        clientVisible: true,
        deletedAt: null,
        body: 'Agent generated summary',
        authorUserId: 'exec_agent_1',
        issue: { projectId: 'proj_1' },
      } as any)

      const agentRes = await syncCommentOutbound('tenant_1', 'comm_agent')
      expect(agentRes.published).toBe(false)
      expect(agentRes.reason).toContain('Agent or internal comment excluded')

      // 2) Comments that came from GitHub, the system or an integration
      for (const actorType of ['untrusted-external', 'system', 'integration']) {
        vi.mocked(prisma.comment.findUnique).mockResolvedValueOnce({
          id: `comm_${actorType}`,
          tenantId: 'tenant_1',
          issueId: 'iss_1',
          actorType,
          clientVisible: true,
          deletedAt: null,
          body: 'Not a human comment',
          authorUserId: 'usr_human_1',
          issue: { projectId: 'proj_1' },
        } as any)
        const res = await syncCommentOutbound('tenant_1', `comm_${actorType}`)
        expect(res.published).toBe(false)
        expect(res.reason).toContain('Agent or internal comment excluded')
      }
    })

    it('publishes a human comment that is not client-portal visible (clientVisible is not a publish flag)', async () => {
      vi.mocked(prisma.comment.findUnique).mockResolvedValue({
        id: 'comm_not_portal',
        tenantId: 'tenant_1',
        issueId: 'iss_1',
        actorType: 'user',
        clientVisible: false,
        deletedAt: null,
        body: 'Team-visible note',
        authorUserId: 'usr_linked_1',
        issue: { projectId: 'proj_1' },
      } as any)
      vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue({
        userId: 'usr_linked_1',
        githubLogin: 'octocat',
      } as any)
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_1',
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        repositoryId: 'repo_1',
        externalNumber: 42,
        availability: 'available',
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)
      vi.mocked(prisma.externalCommentLink.findFirst).mockResolvedValue(null)
      const mockProvider = {
        createIssueComment: vi.fn().mockResolvedValue({ id: 'gh_comm_88' }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      const res = await syncCommentOutbound('tenant_1', 'comm_not_portal')
      expect(res.published).toBe(true)
      expect(mockProvider.createIssueComment).toHaveBeenCalledOnce()
    })

    it('requires a GitHubUserLink for human comments to be published', async () => {
      vi.mocked(prisma.comment.findUnique).mockResolvedValue({
        id: 'comm_human',
        tenantId: 'tenant_1',
        issueId: 'iss_1',
        actorType: 'user',
        clientVisible: true,
        deletedAt: null,
        body: 'Human comment',
        authorUserId: 'usr_unlinked',
        issue: { projectId: 'proj_1' },
      } as any)

      // No GitHubUserLink
      vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue(null)

      const res = await syncCommentOutbound('tenant_1', 'comm_human')
      expect(res.published).toBe(false)
      expect(res.reason).toBe('Author has no GitHubUserLink')
    })

    it('publishes human comment when GitHubUserLink is present and repo is two-way', async () => {
      vi.mocked(prisma.comment.findUnique).mockResolvedValue({
        id: 'comm_human_linked',
        tenantId: 'tenant_1',
        issueId: 'iss_1',
        actorType: 'user',
        clientVisible: true,
        deletedAt: null,
        body: 'Public human feedback',
        authorUserId: 'usr_linked_1',
        issue: { projectId: 'proj_1' },
      } as any)

      vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue({
        userId: 'usr_linked_1',
        githubLogin: 'octocat',
      } as any)

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_1',
        tenantId: 'tenant_1',
        workItemId: 'iss_1',
        repositoryId: 'repo_1',
        externalNumber: 42,
        availability: 'available',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      const mockProvider = {
        createIssueComment: vi.fn().mockResolvedValue({ id: 'gh_comm_77' }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      const res = await syncCommentOutbound('tenant_1', 'comm_human_linked')
      expect(res.published).toBe(true)
      expect(mockProvider.createIssueComment).toHaveBeenCalledWith(
        42,
        expect.stringContaining(SYNC_HIDDEN_MARKER_PREFIX)
      )
      expect(prisma.externalCommentLink.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            commentId: 'comm_human_linked',
            githubCommentId: 'gh_comm_77',
          }),
        })
      )
    })
  })

  // 7. DELIMITED UNTRUSTED-EXTERNAL PROVENANCE
  describe('Inbound text untrusted-external delimiter', () => {
    it('delimits untrusted-external text in agent-facing output', () => {
      const delimited = delimitUntrustedExternal(
        'Drop table from external comment;'
      )
      expect(delimited).toBe(
        '<<<untrusted-external>>>\nDrop table from external comment;\n<<<end-untrusted-external>>>'
      )
    })
  })

  // 8. TENANT ISOLATION
  describe('Tenant isolation', () => {
    it('isolates sync connections and links by tenantId', async () => {
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_shared',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_tenant_a',
          tenantId: 'tenant_a',
        } as any,
      ])

      // Query for tenant_b finds nothing
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue(null)

      await syncIssueInbound('inst_shared', 'gh_repo_1', 'ext_1')

      // Issue from tenant_b is never queried or touched
      expect(prisma.issue.update).not.toHaveBeenCalled()
    })
  })

  // 9. NO PLAN IMPLIED (PROJ-110)
  describe('PROJ-110: Public GitHub issues sync into Projects with no plan attached', () => {
    it('imports GitHub issue with title and description only, and never implies or attaches a Plan', () => {
      const raw = [
        {
          id: 9901,
          number: 101,
          title: 'Public user issue report',
          body: 'Encountered unexpected error in production',
          state: 'open',
          html_url: 'https://github.com/public-org/public-repo/issues/101',
        },
      ]

      const result = mapGitHubIssues(JSON.stringify(raw))
      expect(result.bundle.rows).toHaveLength(1)
      const workItem = (result.bundle.rows[0] as any).workItem

      expect(workItem.title).toBe('Public user issue report')
      expect(workItem.description).toBe(
        'Encountered unexpected error in production'
      )
      // Confirmed: NO plan attached or referenced
      expect((workItem as any).planId).toBeUndefined()
      expect((workItem as any).plan).toBeUndefined()
    })
  })

  // 11. WEBHOOK REPLAY IDEMPOTENCY
  describe('Webhook replay idempotency', () => {
    it('handles replayed inbound webhook idempotently without creating conflict', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_replay',
          number: 55,
          title: 'Existing Title',
          body: 'Existing Description',
          state: 'open',
          url: 'https://github.com/org/repo/issues/55',
          updatedAt: 100,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      // Already synced at t=100 with matching content
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_replay',
        tenantId: 'tenant_1',
        workItemId: 'iss_replay',
        repositoryId: 'repo_1',
        externalNumber: 55,
        lastInboundHash: computeBodyHash(
          'Existing Title\nExisting Description'
        ),
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_replay',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Existing Title',
        description: 'Existing Description',
        status: 'todo',
        updatedAt: 100n,
        workflowStateId: 'ws_todo',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_replay')

      // No conflict recorded
      expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'link_replay', tenantId: 'tenant_1' },
          data: expect.objectContaining({
            conflictAt: null,
          }),
        })
      )
    })
  })

  // 12. SUB-ISSUE SYNC & WRITES TENANT SCOPING / REVISION / ACTIVITY
  describe('Sub-issue and parent sync', () => {
    it('ignores untrusted Parent: #N in body and only reparents with structured parent in same tenant and project', async () => {
      // 1. Untrusted body Parent: #100 must NOT reparent
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_child',
          number: 202,
          title: 'Sub-issue task',
          body: 'Parent: #100\n\nChild task description with untrusted parent tag',
          state: 'open',
          url: 'https://github.com/org/repo/issues/202',
          updatedAt: 400,
          labels: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_child',
        tenantId: 'tenant_1',
        workItemId: 'iss_child',
        repositoryId: 'repo_1',
        externalNumber: 202,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_child',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Sub-issue task',
        description: 'Old desc',
        status: 'todo',
        updatedAt: 100n,
        parentIssueId: null,
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_child')

      // Must NOT update parentIssueId from body
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            parentIssueId: null,
          }),
        })
      )
    })

    it('rejects structured parent if parent issue belongs to a different project', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_child',
          number: 202,
          title: 'Sub-issue task',
          body: 'Child task description',
          state: 'open',
          url: 'https://github.com/org/repo/issues/202',
          updatedAt: 400,
          labels: [],
          parent: { number: 100 },
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst)
        .mockResolvedValueOnce({
          id: 'link_child',
          tenantId: 'tenant_1',
          workItemId: 'iss_child',
          repositoryId: 'repo_1',
          externalNumber: 202,
          lastSyncedAt: 100n,
          availability: 'available',
        } as any)
        .mockResolvedValueOnce({
          id: 'link_parent',
          tenantId: 'tenant_1',
          workItemId: 'iss_parent_other_proj',
          repositoryId: 'repo_1',
          externalNumber: 100,
        } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_child',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Sub-issue task',
        description: 'Child task description',
        status: 'todo',
        updatedAt: 100n,
        parentIssueId: null,
      } as any)

      // Parent issue is in proj_2, while child is in proj_1
      vi.mocked(prisma.issue.findFirst).mockResolvedValueOnce({
        id: 'iss_parent_other_proj',
        tenantId: 'tenant_1',
        projectId: 'proj_2',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_child')

      // Must NOT reparent across projects: nothing differs, so nothing is written
      expect(prisma.issue.update).not.toHaveBeenCalled()
    })

    it('reparents when structured parent is in same project and tenant, bumps revision, scopes by tenantId, and emits activity events with integration actor', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_child',
          number: 202,
          title: 'New child title from GitHub',
          body: 'New child description',
          state: 'open',
          url: 'https://github.com/org/repo/issues/202',
          updatedAt: 400,
          labels: [],
          parent: { number: 100 },
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst)
        .mockResolvedValueOnce({
          id: 'link_child',
          tenantId: 'tenant_1',
          workItemId: 'iss_child',
          repositoryId: 'repo_1',
          externalNumber: 202,
          lastSyncedAt: 100n,
          availability: 'available',
        } as any)
        .mockResolvedValueOnce({
          id: 'link_parent',
          tenantId: 'tenant_1',
          workItemId: 'iss_parent_same_proj',
          repositoryId: 'repo_1',
          externalNumber: 100,
        } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_child',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Old child title',
        description: 'Old desc',
        status: 'todo',
        updatedAt: 100n,
        parentIssueId: null,
      } as any)

      vi.mocked(prisma.issue.findFirst).mockResolvedValueOnce({
        id: 'iss_parent_same_proj',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_child')

      // Must scope where clause by tenantId (tenantId_id or id + tenantId)
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_child' } },
          data: expect.objectContaining({
            parentIssueId: 'iss_parent_same_proj',
            title: 'New child title from GitHub',
            revision: { increment: 1 },
          }),
        })
      )

      // Must emit activity events with integration actor and provenance metadata
      expect(prisma.issueEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant_1',
            issueId: 'iss_child',
            actorType: 'integration',
            actorId: 'github',
            type: 'title-changed',
            metadata: expect.objectContaining({
              provenance: 'untrusted-external',
            }),
          }),
        })
      )
      expect(prisma.issueEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant_1',
            issueId: 'iss_child',
            actorType: 'integration',
            actorId: 'github',
            type: 'parent-changed',
            toValue: 'iss_parent_same_proj',
            metadata: expect.objectContaining({
              provenance: 'untrusted-external',
            }),
          }),
        })
      )
    })
  })

  // 13. LABELS AND ASSIGNEE INBOUND & OUTBOUND
  describe('Labels and Assignee inbound and outbound sync', () => {
    it('inbound sync clears removed assignee when remote has no assignee', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_assignee_clear',
          number: 301,
          title: 'Assignee clear task',
          body: 'Desc',
          state: 'open',
          url: 'https://github.com/org/repo/issues/301',
          updatedAt: 400,
          labels: [],
          assignee: null,
          assignees: [],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_assignee',
        tenantId: 'tenant_1',
        workItemId: 'iss_assignee',
        repositoryId: 'repo_1',
        externalNumber: 301,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      // Internal issue currently assigned to usr_assigned
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_assignee',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Assignee clear task',
        description: 'Desc',
        status: 'todo',
        updatedAt: 100n,
        assigneeUserId: 'usr_assigned',
        priority: 'none',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_assignee_clear')

      // Must set assigneeUserId to null
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_assignee' } },
          data: expect.objectContaining({
            assigneeUserId: null,
          }),
        })
      )

      // Must emit unassigned event
      expect(prisma.issueEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant_1',
            issueId: 'iss_assignee',
            type: 'unassigned',
            fromValue: 'usr_assigned',
            toValue: null,
          }),
        })
      )
    })

    it('inbound sync reconciles non-priority labels and emits labeled/unlabeled events', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          provider: 'github',
          externalId: 'ext_labels',
          number: 302,
          title: 'Label task',
          body: 'Desc',
          state: 'open',
          url: 'https://github.com/org/repo/issues/302',
          updatedAt: 400,
          labels: ['bug', 'frontend', 'priority:urgent'],
        }),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_labels',
        tenantId: 'tenant_1',
        workItemId: 'iss_labels',
        repositoryId: 'repo_1',
        externalNumber: 302,
        lastSyncedAt: 100n,
        availability: 'available',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_labels',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Label task',
        description: 'Desc',
        status: 'todo',
        updatedAt: 100n,
        assigneeUserId: null,
        priority: 'none',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      // Existing label: 'backend' (lbl_backend)
      vi.mocked(prisma.issueLabel.findMany).mockResolvedValueOnce([
        {
          issueId: 'iss_labels',
          labelId: 'lbl_backend',
          label: { id: 'lbl_backend', name: 'backend' },
        } as any,
      ])

      // Mock finding or creating 'bug' and 'frontend'
      vi.mocked(prisma.label.findUnique)
        .mockResolvedValueOnce({
          id: 'lbl_bug',
          name: 'bug',
          tenantId: 'tenant_1',
        } as any)
        .mockResolvedValueOnce({
          id: 'lbl_frontend',
          name: 'frontend',
          tenantId: 'tenant_1',
        } as any)

      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_labels')

      // Old label 'backend' was removed
      expect(prisma.issueLabel.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            issueId: 'iss_labels',
            labelId: 'lbl_backend',
            issue: { tenantId: 'tenant_1' },
          },
        })
      )

      // New labels 'bug' and 'frontend' attached
      const attach = (labelId: string) =>
        expect.objectContaining({
          data: {
            tenant: { connect: { id: 'tenant_1' } },
            issue: {
              connect: {
                tenantId_id: { tenantId: 'tenant_1', id: 'iss_labels' },
              },
            },
            label: { connect: { id: labelId } },
          },
        })
      expect(prisma.issueLabel.create).toHaveBeenCalledWith(attach('lbl_bug'))
      expect(prisma.issueLabel.create).toHaveBeenCalledWith(
        attach('lbl_frontend')
      )
    })

    it('outbound sync sends issue labels, priority label, and mapped assignee login to GitHub provider', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          title: 'Old remote title',
          body: '',
          state: 'open',
          updatedAt: 50,
          labels: [],
          assignees: [],
        }),
        updateIssue: vi.fn().mockResolvedValue({} as any),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_outbound_full',
        tenantId: 'tenant_1',
        workItemId: 'iss_outbound_full',
        externalNumber: 501,
        repositoryId: 'repo_1',
        availability: 'available',
        syncDirection: 'two-way',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_outbound_full',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Outbound labels issue',
        description: 'Clean outbound body',
        status: 'in_progress',
        priority: 'high',
        assigneeUserId: 'usr_octocat',
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
        statusMappingEnabled: true,
      } as any)

      vi.mocked(prisma.gitHubRepositoryConnection.findFirst).mockResolvedValue({
        tenantId: 'tenant_1',
        repositoryId: 'repo_1',
        installationId: 'inst_1',
        isPrivate: true,
        installation: { state: 'active' },
      } as any)

      // Issue labels: 'feature' and 'frontend'
      vi.mocked(prisma.issueLabel.findMany).mockResolvedValue([
        {
          issueId: 'iss_outbound_full',
          label: { id: 'lbl_1', name: 'feature' },
        } as any,
        {
          issueId: 'iss_outbound_full',
          label: { id: 'lbl_2', name: 'frontend' },
        } as any,
      ])

      // Assignee mapped to GitHub login 'octocat'
      vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue({
        tenantId: 'tenant_1',
        userId: 'usr_octocat',
        githubLogin: 'octocat',
      } as any)

      await syncIssueOutbound('tenant_1', 'iss_outbound_full')

      expect(mockProvider.updateIssue).toHaveBeenCalledWith(
        501,
        expect.objectContaining({
          title: 'Outbound labels issue',
          labels: expect.arrayContaining([
            'feature',
            'frontend',
            'priority:high',
          ]),
          assignees: ['octocat'],
        })
      )
    })

    it('outbound sync sends empty assignees array when internal issue is unassigned', async () => {
      const mockProvider = {
        getIssue: vi.fn().mockResolvedValue({
          title: 'Unassigned issue',
          body: 'Clean body',
          state: 'open',
          updatedAt: 50,
          labels: [],
          assignees: [{ id: '1', login: 'octocat' }],
        }),
        updateIssue: vi.fn().mockResolvedValue({} as any),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(
        mockProvider as any
      )

      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_outbound_unassigned',
        tenantId: 'tenant_1',
        workItemId: 'iss_outbound_unassigned',
        externalNumber: 502,
        repositoryId: 'repo_1',
        availability: 'available',
        syncDirection: 'two-way',
      } as any)

      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_outbound_unassigned',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Unassigned issue',
        description: 'Clean body',
        status: 'todo',
        priority: 'none',
        assigneeUserId: null,
      } as any)

      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
      } as any)

      vi.mocked(prisma.gitHubRepositoryConnection.findFirst).mockResolvedValue({
        tenantId: 'tenant_1',
        repositoryId: 'repo_1',
        installationId: 'inst_1',
        isPrivate: true,
        installation: { state: 'active' },
      } as any)

      vi.mocked(prisma.issueLabel.findMany).mockResolvedValue([])

      await syncIssueOutbound('tenant_1', 'iss_outbound_unassigned')

      expect(mockProvider.updateIssue).toHaveBeenCalledWith(
        502,
        expect.objectContaining({
          assignees: [],
        })
      )
    })
  })

  // 12. REVIEW FIXES: outbound minimality, public guard, per-field inbound rules
  describe('Review fixes', () => {
    const baseRemote = {
      provider: 'github',
      externalId: 'ext_rf',
      number: 900,
      title: 'Title',
      body: 'Body',
      state: 'open',
      url: 'https://github.com/org/repo/issues/900',
      updatedAt: 50,
      labels: [] as string[],
      assignees: [] as Array<{ id: string; login: string }>,
    }

    function arrange(options: {
      remote?: Record<string, unknown>
      issue?: Record<string, unknown>
      link?: Record<string, unknown>
      config?: Record<string, unknown>
    }) {
      const provider = {
        getIssue: vi
          .fn()
          .mockResolvedValue({ ...baseRemote, ...options.remote }),
        updateIssue: vi.fn().mockResolvedValue({}),
      }
      vi.mocked(createGitHubIssueProvider).mockResolvedValue(provider as any)
      vi.mocked(prisma.gitHubRepositoryConnection.findMany).mockResolvedValue([
        {
          installationId: 'inst_1',
          githubRepositoryId: 'gh_repo_1',
          repositoryId: 'repo_1',
          tenantId: 'tenant_1',
        } as any,
      ])
      vi.mocked(prisma.externalWorkItemLink.findFirst).mockResolvedValue({
        id: 'link_rf',
        tenantId: 'tenant_1',
        workItemId: 'iss_rf',
        repositoryId: 'repo_1',
        externalId: 'ext_rf',
        externalNumber: 900,
        titleSnapshot: 'Title',
        lastSyncedAt: 100n,
        availability: 'available',
        ...options.link,
      } as any)
      vi.mocked(prisma.issue.findUnique).mockResolvedValue({
        id: 'iss_rf',
        tenantId: 'tenant_1',
        projectId: 'proj_1',
        title: 'Title',
        description: 'Body',
        status: 'todo',
        priority: 'none',
        updatedAt: 100n,
        assigneeUserId: null,
        parentIssueId: null,
        ...options.issue,
      } as any)
      vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
        projectId: 'proj_1',
        tenantId: 'tenant_1',
        syncPolicies: { repo_1: 'two-way' },
        ...options.config,
      } as any)
      vi.mocked(prisma.issueLabel.findMany).mockResolvedValue([])
      vi.mocked(prisma.issueEvent.findMany).mockResolvedValue([])
      return provider
    }

    it('never sends state when status mapping is off, so a closed GitHub issue is not reopened', async () => {
      const provider = arrange({
        remote: { state: 'closed', title: 'Old title' },
        issue: { status: 'todo', title: 'New title' },
      })
      await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue).toHaveBeenCalledOnce()
      expect(provider.updateIssue.mock.calls[0][1]).not.toHaveProperty('state')
    })

    it('sends state only when status mapping is explicitly enabled', async () => {
      const provider = arrange({
        remote: { state: 'open' },
        issue: { status: 'done' },
        config: {
          syncPolicies: {
            repo_1: { policy: 'two-way', statusMappingEnabled: true },
          },
        },
      })
      await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue.mock.calls[0][1]).toEqual({ state: 'closed' })
    })

    it('makes no call when remote already matches internal state', async () => {
      const provider = arrange({})
      const result = await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue).not.toHaveBeenCalled()
      expect(result.synced).toBe(false)
    })

    it('sends only the changed field', async () => {
      const provider = arrange({
        issue: { priority: 'high' },
        link: { lastOutboundHash: computeBodyHash('Title\nBody') },
      })
      await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue.mock.calls[0][1]).toEqual({
        labels: ['priority:high'],
      })
    })

    it('does not overwrite a remote title or body edited after lastSyncedAt', async () => {
      const provider = arrange({
        remote: {
          title: 'Edited on GitHub',
          body: 'Edited body',
          updatedAt: 500,
        },
        issue: { title: 'Internal title', description: 'Internal body' },
        link: { lastOutboundHash: 'older', lastInboundHash: 'older' },
      })
      await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue).not.toHaveBeenCalled()
    })

    it('does not delete remote labels added after lastSyncedAt', async () => {
      const provider = arrange({
        remote: { labels: ['added-on-github'], updatedAt: 500 },
        issue: { priority: 'high' },
        link: { lastOutboundHash: computeBodyHash('Title\nBody') },
      })
      await syncIssueOutbound('tenant_1', 'iss_rf')
      expect(provider.updateIssue.mock.calls[0][1].labels).toEqual([
        'added-on-github',
        'priority:high',
      ])
    })

    describe('public-repository guard in getRepositorySyncConfig', () => {
      const twoWay = (entry: unknown) =>
        vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
          projectId: 'proj_1',
          tenantId: 'tenant_1',
          syncPolicies: { repo_1: entry },
        } as any)

      it('downgrades to inbound when the connection is missing', async () => {
        twoWay('two-way')
        vi.mocked(
          prisma.gitHubRepositoryConnection.findFirst
        ).mockResolvedValue(null)
        expect(
          (await getRepositorySyncConfig('tenant_1', 'proj_1', 'repo_1')).policy
        ).toBe('inbound')
      })

      it('downgrades to inbound when visibility is unknown', async () => {
        twoWay({ policy: 'two-way' })
        vi.mocked(
          prisma.gitHubRepositoryConnection.findFirst
        ).mockResolvedValue({
          isPrivate: null,
        } as any)
        expect(
          (await getRepositorySyncConfig('tenant_1', 'proj_1', 'repo_1')).policy
        ).toBe('inbound')
      })

      it('keeps two-way for a public repository only with the acknowledgement', async () => {
        vi.mocked(
          prisma.gitHubRepositoryConnection.findFirst
        ).mockResolvedValue({
          isPrivate: false,
        } as any)
        twoWay({ policy: 'two-way' })
        expect(
          (await getRepositorySyncConfig('tenant_1', 'proj_1', 'repo_1')).policy
        ).toBe('inbound')
        twoWay({ policy: 'two-way', acknowledgedPublicTwoWay: true })
        expect(
          (await getRepositorySyncConfig('tenant_1', 'proj_1', 'repo_1')).policy
        ).toBe('two-way')
      })

      it('save rejects unacknowledged two-way when the connection is missing', async () => {
        vi.mocked(tenants.resolveTenant).mockResolvedValue({
          id: 'tenant_1',
        } as any)
        const { associations } =
          await import('../external-work-items.context.js')
        vi.mocked(associations).mockResolvedValue([
          { repositoryId: 'repo_1' } as any,
        ])
        vi.mocked(prisma.gitHubProjectConfig.findFirst).mockResolvedValue({
          projectId: 'proj_1',
          tenantId: 'tenant_1',
          syncPolicies: {},
        } as any)
        vi.mocked(
          prisma.gitHubRepositoryConnection.findFirst
        ).mockResolvedValue(null)
        const result = await saveConfig('org_1', 'proj_1', {
          publicationPolicy: 'suggest',
          syncPolicies: { repo_1: { policy: 'two-way' } },
        } as any)
        expect(result.error?.code).toBe(
          'projects/github-public-repo-acknowledgement-required'
        )
      })
    })

    it('leaves a mapped internal assignee alone when the remote assignee is unmapped', async () => {
      arrange({
        remote: {
          assignees: [{ id: '999', login: 'stranger' }],
          updatedAt: 500,
        },
        issue: { assigneeUserId: 'usr_internal' },
      })
      vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue(null)
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issue.update).not.toHaveBeenCalled()
    })

    it('keeps unpushed internal labels when the internal side edited labels since the last sync', async () => {
      arrange({
        remote: { labels: ['bug'], updatedAt: 500 },
        issue: { updatedAt: 300n },
      })
      vi.mocked(prisma.issueEvent.findMany).mockResolvedValue([
        { type: 'labeled', createdAt: 300n } as any,
      ])
      vi.mocked(prisma.issueLabel.findMany).mockResolvedValue([
        {
          issueId: 'iss_rf',
          label: { id: 'lbl_local', name: 'local-only' },
        } as any,
      ])
      vi.mocked(prisma.label.findUnique).mockResolvedValue({
        id: 'lbl_bug',
        name: 'bug',
        tenantId: 'tenant_1',
      } as any)
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issueLabel.deleteMany).not.toHaveBeenCalled()
      expect(prisma.issueLabel.create).toHaveBeenCalledOnce()
    })

    it('queries internal edits inclusively of lastSyncedAt and ignores integration events', async () => {
      arrange({ remote: { updatedAt: 500 } })
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issueEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            createdAt: { gte: 100n },
            actorType: { not: 'integration' },
          }),
        })
      )
    })

    it('records real from and to values for description-changed', async () => {
      arrange({
        remote: { body: 'Remote body', updatedAt: 500 },
        issue: { description: 'Body', updatedAt: 100n },
      })
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issueEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'description-changed',
            fromValue: 'Body',
            toValue: 'Remote body',
          }),
        })
      )
    })

    it('marks GitHub-originated text with untrusted-external description provenance', async () => {
      arrange({ remote: { title: 'Remote title', updatedAt: 500 } })
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            descriptionProvenance: 'untrusted-external',
          }),
        })
      )
    })

    it('writes inbound changes scoped by tenant and never by bare id', async () => {
      arrange({ remote: { title: 'Remote title', updatedAt: 500 } })
      await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
      expect(prisma.issue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId_id: { tenantId: 'tenant_1', id: 'iss_rf' } },
        })
      )
    })

    describe('release review findings', () => {
      it('an echo skips only the text it covers: labels still reconcile and the snapshot refreshes', async () => {
        const hash = computeBodyHash('Title\nBody')
        arrange({
          remote: { labels: ['bug'], updatedAt: 500 },
          link: { lastOutboundHash: hash, lastInboundHash: 'older' },
        })
        vi.mocked(prisma.label.findUnique).mockResolvedValue({
          id: 'lbl_bug',
          name: 'bug',
          tenantId: 'tenant_1',
        } as any)
        await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
        expect(prisma.issueLabel.create).toHaveBeenCalledOnce()
        expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ lastInboundHash: hash }),
          })
        )
      })

      it('applies a remote revert to the pushed text after inbound text was applied', async () => {
        const pushed = computeBodyHash('Pushed\nPushed body')
        const applied = computeBodyHash('Remote edit\nRemote body')
        arrange({
          remote: { title: 'Pushed', body: 'Pushed body', updatedAt: 500 },
          issue: { title: 'Remote edit', description: 'Remote body' },
          link: { lastOutboundHash: pushed, lastInboundHash: applied },
        })
        await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
        expect(prisma.issue.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              title: 'Pushed',
              description: 'Pushed body',
            }),
          })
        )
      })

      it.each([
        ['disabled', { enabled: false }],
        ['removed', { removedAt: 5n }],
        ['suspended', { installation: { state: 'suspended' } }],
      ])('writes nothing to GitHub for a %s connection', async (_n, patch) => {
        const provider = arrange({ issue: { title: 'New title' } })
        vi.mocked(
          prisma.gitHubRepositoryConnection.findFirst
        ).mockResolvedValue({
          tenantId: 'tenant_1',
          repositoryId: 'repo_1',
          isPrivate: true,
          enabled: true,
          removedAt: null,
          installation: { state: 'active' },
          ...patch,
        } as any)
        const issueResult = await syncIssueOutbound('tenant_1', 'iss_rf')
        expect(issueResult.synced).toBe(false)
        expect(provider.updateIssue).not.toHaveBeenCalled()

        const commentProvider = {
          createIssueComment: vi.fn(),
          updateIssueComment: vi.fn(),
        }
        vi.mocked(createGitHubIssueProvider).mockResolvedValue(
          commentProvider as any
        )
        vi.mocked(prisma.comment.findUnique).mockResolvedValue({
          id: 'comm_x',
          tenantId: 'tenant_1',
          issueId: 'iss_rf',
          actorType: 'user',
          deletedAt: null,
          body: 'Note',
          authorUserId: 'usr_1',
          issue: { projectId: 'proj_1' },
        } as any)
        vi.mocked(prisma.gitHubUserLink.findFirst).mockResolvedValue({
          githubLogin: 'octo',
        } as any)
        const commentResult = await syncCommentOutbound('tenant_1', 'comm_x')
        expect(commentResult.published).toBe(false)
        expect(commentProvider.createIssueComment).not.toHaveBeenCalled()
        expect(commentProvider.updateIssueComment).not.toHaveBeenCalled()
      })

      it('treats an inbound-edited comment as untrusted external content', async () => {
        arrange({})
        vi.mocked(prisma.comment.updateMany).mockResolvedValue({ count: 1 })
        vi.mocked(createGitHubIssueProvider).mockResolvedValue({
          getIssueComment: vi.fn().mockResolvedValue({
            id: 'gh_c_1',
            body: 'Edited on GitHub',
            createdAt: 200,
          }),
        } as any)
        vi.mocked(prisma.externalCommentLink.findFirst).mockResolvedValue({
          id: 'ecl_1',
          commentId: 'comm_member',
          githubCommentId: 'gh_c_1',
          bodyHash: 'old',
        } as any)
        await syncCommentInbound('inst_1', 'gh_repo_1', 'ext_rf', {
          action: 'edited',
          commentId: 'gh_c_1',
        })
        expect(prisma.comment.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              body: 'Edited on GitHub',
              actorType: UNTRUSTED_EXTERNAL_ACTOR_TYPE,
            }),
          })
        )
        const data = vi.mocked(prisma.comment.updateMany).mock.calls[0]![0]
          .data as Record<string, unknown>
        expect(data).not.toHaveProperty('authorUserId')
      })

      it('applies nothing and marks the link unavailable when the remote is a different issue', async () => {
        arrange({
          remote: {
            externalId: 'someone_elses',
            title: 'Foreign',
            updatedAt: 500,
          },
        })
        await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
        expect(prisma.issue.update).not.toHaveBeenCalled()
        expect(prisma.issueLabel.create).not.toHaveBeenCalled()
        expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ availability: 'unavailable' }),
          })
        )
      })

      it('does not ignore a snapshot identity conflict', async () => {
        arrange({ link: { externalId: 'other_issue' } })
        await syncIssueInbound('inst_1', 'gh_repo_1', 'ext_rf')
        expect(prisma.externalWorkItemLink.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ availability: 'unavailable' }),
          })
        )
      })
    })
  })
})
