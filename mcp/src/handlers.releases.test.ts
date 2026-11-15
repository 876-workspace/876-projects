import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { config, createClient, mockProject } from './handlers.test-fixtures.js'
import {
  handleChangeEntryCreate,
  handleDeploymentRecord,
  handleDeploymentRollback,
  handleReleaseCompare,
  handleReleaseGet,
  handleReleaseImpact,
  handleReleaseNotesContext,
  handleReleaseNotesUpdate,
  handleReleasePrepare,
  handleReleaseStatus,
  handleReleaseUnitsList,
  handleReleaseUpdate,
  handleReportDelivery,
  handleReportShipped,
} from './handlers.releases.js'
import { buildProjectsMcpServer } from './server.js'

const NOW = 1792800000

const mockUnit = {
  object: 'projects.release_unit' as const,
  id: 'runit_1',
  tenantId: 'tnt_123',
  projectId: 'prj_1',
  softwareEntityId: 'sent_1',
  repositoryId: 'repo_1',
  tagPrefix: 'billing',
  packageName: '@876/billing',
  distribution: 'netlify' as const,
  sourcePath: 'apps/billing',
  releasePolicy: 'manual' as const,
  deployConfig: null,
  notesTemplate: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const mockRelease = {
  object: 'projects.release' as const,
  id: 'rel_1',
  tenantId: 'tnt_123',
  projectId: 'prj_1',
  releaseUnitId: 'runit_1',
  name: '@876/billing 0.1.0',
  description: null,
  version: '0.1.0',
  channel: 'stable' as const,
  status: 'draft' as const,
  commitSha: null,
  tag: null,
  buildNumber: null,
  artifact: null,
  billOfMaterials: null,
  standardsSnapshot: null,
  notes: null,
  approvedByUserId: null,
  approvedAt: null,
  publishedAt: null,
  startDate: null,
  releaseDate: null,
  releasedAt: null,
  revision: 0,
  createdAt: NOW,
  updatedAt: NOW,
}

const mockReadiness = {
  state: 'advisories' as const,
  items: [
    {
      check: 'docs' as const,
      label: 'Documentation current',
      state: 'advisory' as const,
      detail: '1 stale doc unit',
    },
  ],
}

const mockChangeEntry = {
  object: 'projects.change_entry' as const,
  id: 'ce_1',
  releaseUnitId: 'runit_1',
  releaseId: null,
  summary: 'Fix tax rounding on partial credits',
  bump: 'patch' as const,
  category: 'fixed' as const,
  userVisible: true,
  breaking: false,
  migration: null,
  issueId: 'iss_1',
  executionId: 'exe_1',
  pullRequestUrl: null,
  commitSha: null,
  source: 'manual',
  createdByUserId: 'usr_1',
  createdByExecutionId: null,
  createdAt: NOW,
}

const mockDeployment = {
  object: 'projects.deployment' as const,
  id: 'dep_1',
  releaseId: 'rel_1',
  environment: 'staging' as const,
  edition: 'cloud' as const,
  provider: 'netlify' as const,
  providerDeployId: 'nf_123',
  url: 'https://staging.example.com',
  status: 'succeeded' as const,
  actorUserId: 'usr_1',
  actorExecutionId: null,
  replacesDeploymentId: null,
  startedAt: NOW,
  finishedAt: NOW,
  verificationId: null,
  createdAt: NOW,
  updatedAt: NOW,
}

function addReleaseMocks(client: ReturnType<typeof createClient>['client']) {
  client.projects = {
    ...client.projects,
    list: vi.fn().mockResolvedValue({
      data: { object: 'list', data: [mockProject], hasMore: false, totalCount: 1 },
      error: null,
    }),
  } as unknown as typeof client.projects

  client.releaseUnits = {
    list: vi.fn().mockResolvedValue({ data: { items: [mockUnit] }, error: null }),
    status: vi.fn().mockResolvedValue({
      data: {
        unit: mockUnit,
        readiness: mockReadiness,
        pending: [mockChangeEntry],
        proposedVersion: '0.1.1',
        consumers: [],
        current: [],
      },
      error: null,
    }),
    impact: vi.fn().mockResolvedValue({
      data: {
        unitId: 'runit_1',
        unit: '@876/billing',
        consumers: [
          {
            unitId: 'runit_2',
            unit: 'web',
            packageName: '@876/web',
            projectId: 'prj_1',
            projectName: 'Web App',
            depth: 1,
            productionVersion: '0.1.0',
            source: 'workspace',
          },
        ],
      },
      error: null,
    }),
    createImpactGoal: vi.fn().mockResolvedValue({
      data: {
        goalId: 'goal_1',
        issues: [
          {
            issueId: 'iss_10',
            identifier: 'BIL-10',
            unit: '@876/billing',
            projectId: 'prj_1',
            step: 1,
            of: 1,
          },
        ],
      },
      error: null,
    }),
    compare: vi.fn().mockResolvedValue({
      data: {
        unit: '@876/billing',
        from: '0.1.0',
        to: '0.2.0',
        entries: [
          {
            version: '0.2.0',
            category: 'changed',
            summary: 'Require v2 token',
            breaking: true,
            userVisible: true,
          },
        ],
        breaking: [
          {
            version: '0.2.0',
            category: 'changed',
            summary: 'Require v2 token',
            breaking: true,
            userVisible: true,
          },
        ],
        migrations: ['Rotate tokens before upgrade.'],
        billOfMaterials: [
          { package: '@876/core', change: 'version-changed', from: '0.1.0', to: '0.2.0' },
        ],
      },
      error: null,
    }),
    rollback: vi.fn().mockResolvedValue({
      data: {
        deployment: { ...mockDeployment, environment: 'production' },
        fromVersion: '0.2.0',
        toVersion: '0.1.0',
        rolledBackDeploymentId: 'dep_prev',
        withdrawn: true,
      },
      error: null,
    }),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  } as unknown as typeof client.releaseUnits

  client.releases = {
    prepare: vi.fn().mockResolvedValue({ data: mockRelease, error: null }),
    retrieve: vi.fn().mockResolvedValue({
      data: {
        ...mockRelease,
        readiness: mockReadiness,
        changeEntries: [mockChangeEntry],
        deployments: [mockDeployment],
      },
      error: null,
    }),
    update: vi.fn().mockResolvedValue({
      data: { ...mockRelease, version: '0.1.5', status: 'candidate', revision: 1 },
      error: null,
    }),
    remove: vi.fn().mockResolvedValue({ data: { id: 'rel_1', deleted: true }, error: null }),
    list: vi.fn(),
    notesContext: vi.fn().mockResolvedValue({
      data: {
        object: 'projects.release-notes-context' as const,
        views: ['changelog', 'internal', 'public', 'upgrade', 'store'],
        groupBy: 'capability' as const,
        release: {
          id: 'rel_1',
          projectId: 'prj_1',
          releaseUnitId: 'runit_1',
          unitKey: 'billing',
          unitName: '@876/billing',
          version: '0.1.0',
          channel: 'stable',
          status: 'draft',
          revision: 1,
          previousReleasedVersion: null,
          hasSucceededProductionDeployment: false,
        },
        notesTemplate: null,
        changeEntries: [],
        capabilityGroups: [],
        why: { approvalDecision: null, waiverNote: null },
        verification: [],
        billOfMaterialsDiff: [],
        previousNotes: null,
        settings: {
          style: 'plain',
          locales: ['en'],
          approval: 'none',
          genericStoreText: 'Bug fixes and improvements.',
          lintMode: 'warn',
        },
      },
      error: null,
    }),
    updateNotes: vi.fn().mockResolvedValue({
      data: {
        ...mockRelease,
        revision: 2,
        notes: { public: { body: 'In this release: faster login.', state: 'draft' } },
        warnings: [],
      },
      error: null,
    }),
    approveNotes: vi.fn(),
  } as unknown as typeof client.releases

  client.changeEntries = {
    create: vi.fn().mockResolvedValue({ data: mockChangeEntry, error: null }),
    list: vi.fn(),
  } as unknown as typeof client.changeEntries

  client.deployments = {
    record: vi.fn().mockResolvedValue({ data: mockDeployment, error: null }),
    current: vi.fn(),
    shipped: vi.fn().mockResolvedValue({
      data: {
        projects: [
          {
            projectId: 'prj_1',
            projectName: 'Billing',
            releases: [
              {
                releaseId: 'rel_1',
                unit: '@876/billing',
                version: '0.1.0',
                edition: 'cloud',
                shippedAt: NOW,
                entries: [
                  {
                    category: 'fixed',
                    summary: 'Fix tax rounding on partial credits',
                    breaking: false,
                  },
                ],
                highlight: 'Billing rounding fix',
              },
            ],
          },
        ],
      },
      error: null,
    }),
  } as unknown as typeof client.deployments

  client.reports = {
    ...(client.reports ?? {}),
    delivery: vi.fn().mockResolvedValue({
      data: {
        object: 'projects.delivery-report',
        period: { from: NOW - 1209600, to: NOW },
        deploymentFrequency: { value: 2.5, sampleSize: 5, reason: null },
        leadTimeSeconds: { value: 3600, sampleSize: 4, reason: null },
        changeFailureRate: { value: 0.2, sampleSize: 5, reason: null },
        timeToRestoreSeconds: {
          value: null,
          sampleSize: 1,
          reason: 'Not enough deployments yet',
        },
        weeklySeries: [{ weekStart: NOW - 1209600, deployments: 5, failures: 1 }],
      },
      error: null,
    }),
  } as unknown as typeof client.reports

  return client
}

describe('release MCP tool handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('release_units_list lists release units for a project', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleaseUnitsList(client, config, { projectId: 'prj_1' })
    expect(result.isError).toBeUndefined()
    expect(client.releaseUnits.list).toHaveBeenCalledWith(config.organizationId, 'prj_1')
    expect((result.content[0] as { text: string }).text).toContain('@876/billing')
  })

  it('release_status returns unit status including readiness', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleaseStatus(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
    })
    expect(result.isError).toBeUndefined()
    const text = (result.content[0] as { text: string }).text
    expect(text).toContain('Readiness: advisories')
    expect(text).toContain('Documentation current')
    expect((result.structuredContent as { readiness: typeof mockReadiness }).readiness).toEqual(
      mockReadiness
    )
  })

  it('release_prepare prepares a draft and applies explicit version via update', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleasePrepare(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
      version: '0.1.5-alpha.1',
      channel: 'alpha',
    })
    expect(result.isError).toBeUndefined()
    expect(client.releases.prepare).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      '@876/billing',
      { pre: 'alpha' }
    )
    expect(client.releases.update).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      'rel_1',
      { expectedRevision: 0, version: '0.1.5-alpha.1', channel: 'alpha' }
    )
  })

  it('release_get resolves project when omitted and includes readiness', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleaseGet(client, config, { releaseId: 'rel_1' })
    expect(result.isError).toBeUndefined()
    const text = (result.content[0] as { text: string }).text
    expect(text).toContain('Readiness: advisories')
    expect((result.structuredContent as { readiness: typeof mockReadiness }).readiness).toEqual(
      mockReadiness
    )
  })

  it('release_update updates release fields with expectedRevision', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleaseUpdate(client, config, {
      releaseId: 'rel_1',
      projectId: 'prj_1',
      expectedRevision: 0,
      status: 'candidate',
    })
    expect(result.isError).toBeUndefined()
    expect(client.releases.update).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      'rel_1',
      { expectedRevision: 0, status: 'candidate' }
    )
  })

  it('deployment_record records deployment for a release', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleDeploymentRecord(client, config, {
      releaseId: 'rel_1',
      projectId: 'prj_1',
      environment: 'staging',
      edition: 'cloud',
      provider: 'netlify',
      status: 'succeeded',
    })
    expect(result.isError).toBeUndefined()
    expect(client.deployments.record).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      'rel_1',
      {
        environment: 'staging',
        edition: 'cloud',
        provider: 'netlify',
        status: 'succeeded',
      }
    )
  })

  it('change_entry_create records a manual change entry', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleChangeEntryCreate(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
      summary: 'Fix tax rounding on partial credits',
      bump: 'patch',
      category: 'fixed',
      userVisible: true,
    })
    expect(result.isError).toBeUndefined()
    expect(client.changeEntries.create).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      '@876/billing',
      {
        summary: 'Fix tax rounding on partial credits',
        bump: 'patch',
        category: 'fixed',
        userVisible: true,
      }
    )
  })

  it('deployment_rollback rolls an environment back with reason', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleDeploymentRollback(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
      environment: 'production',
      reason: 'Elevated error rate',
      withdraw: true,
    })
    expect(result.isError).toBeUndefined()
    expect(client.releaseUnits.rollback).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      '@876/billing',
      { environment: 'production', reason: 'Elevated error rate', withdraw: true }
    )
  })

  it('release_impact inspects consumers and optionally opens a coordinated Goal', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const impactOnly = await handleReleaseImpact(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
    })
    expect(impactOnly.isError).toBeUndefined()
    expect((impactOnly.content[0] as { text: string }).text).toContain('Web App')

    const withGoal = await handleReleaseImpact(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
      createGoal: true,
    })
    expect(withGoal.isError).toBeUndefined()
    expect(client.releaseUnits.createImpactGoal).toHaveBeenCalledWith(
      config.organizationId,
      'prj_1',
      '@876/billing'
    )
    expect((withGoal.content[0] as { text: string }).text).toContain('BIL-10')
  })

  it('release_compare compares versions or environments for a unit', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReleaseCompare(client, config, {
      projectId: 'prj_1',
      unit: '@876/billing',
      from: '0.1.0',
      to: '0.2.0',
    })
    expect(result.isError).toBeUndefined()
    expect((result.content[0] as { text: string }).text).toContain('Rotate tokens')
  })

  it('report_shipped summarizes production releases in the date range', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReportShipped(client, config, {
      from: '2026-10-01T00:00:00Z',
      to: '2026-11-01T00:00:00Z',
      edition: 'cloud',
    })
    expect(result.isError).toBeUndefined()
    expect(client.deployments.shipped).toHaveBeenCalledWith(config.organizationId, {
      from: Math.floor(Date.parse('2026-10-01T00:00:00Z') / 1000),
      to: Math.floor(Date.parse('2026-11-01T00:00:00Z') / 1000),
      edition: 'cloud',
    })
    expect((result.content[0] as { text: string }).text).toContain('Billing rounding fix')
  })

  it('report_delivery forwards filters and formats delivery metrics', async () => {
    const { client } = createClient()
    addReleaseMocks(client)
    const result = await handleReportDelivery(client, config, {
      from: '2026-10-01T00:00:00Z',
      to: '2026-10-15T00:00:00Z',
      projectId: 'prj_1',
      unit: '@876/billing',
    })
    expect(result.isError).toBeUndefined()
    expect(client.reports.delivery).toHaveBeenCalledWith(config.organizationId, {
      from: Math.floor(Date.parse('2026-10-01T00:00:00Z') / 1000),
      to: Math.floor(Date.parse('2026-10-15T00:00:00Z') / 1000),
      projectId: 'prj_1',
      unit: '@876/billing',
    })
    expect((result.content[0] as { text: string }).text).toContain(
      'Deploys per week: 2.5/wk'
    )
    expect((result.content[0] as { text: string }).text).toContain(
      'Time to restore: Not enough deployments yet'
    )
  })
})

describe('release MCP profile visibility & authorization', () => {
  async function connectServer(overrides: Partial<typeof config>) {
    const { client: operatorClient } = createClient()
    addReleaseMocks(operatorClient)
    const server = buildProjectsMcpServer({ ...config, ...overrides }, operatorClient)
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)
    const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
    await mcpClient.connect(clientTransport)
    return {
      mcpClient,
      operatorClient,
      close: async () => {
        await mcpClient.close()
        await server.close()
      },
    }
  }

  it('exposes only release_status and release_get on agent profile, all 14 on full, none on worker', async () => {
    const agentConn = await connectServer({ profile: 'agent' })
    try {
      const names = (await agentConn.mcpClient.listTools()).tools
        .map((t) => t.name)
        .filter((n) => /^(release_|deployment_|change_entry_|report_shipped|report_delivery)/.test(n))
        .sort()
      expect(names).toEqual(['release_get', 'release_status'])
    } finally {
      await agentConn.close()
    }

    const fullConn = await connectServer({ profile: 'full' })
    try {
      const names = (await fullConn.mcpClient.listTools()).tools
        .map((t) => t.name)
        .filter((n) => /^(release_|deployment_|change_entry_|report_shipped|report_delivery)/.test(n))
      expect(names).toHaveLength(14)
    } finally {
      await fullConn.close()
    }

    const workerConn = await connectServer({ profile: 'worker' })
    try {
      const names = (await workerConn.mcpClient.listTools()).tools
        .map((t) => t.name)
        .filter((n) => /^(release_|deployment_|change_entry_|report_shipped|report_delivery)/.test(n))
      expect(names).toEqual([])
    } finally {
      await workerConn.close()
    }
  })

  it('enforces 06b permissions on release and deployment tools', async () => {
    const conn = await connectServer({
      profile: 'full',
      permissions: ['projects.view', 'projects.edit', 'releases.manage', 'deployments.record'],
    })
    try {
      const allowedStatus = await conn.mcpClient.callTool({
        name: 'release_status',
        arguments: { projectId: 'prj_1', unit: '@876/billing' },
      })
      expect(allowedStatus.isError).toBeFalsy()

      const allowedChangeEntry = await conn.mcpClient.callTool({
        name: 'change_entry_create',
        arguments: {
          projectId: 'prj_1',
          unit: '@876/billing',
          summary: 'Added retry jitter',
          bump: 'patch',
          category: 'fixed',
        },
      })
      expect(allowedChangeEntry.isError).toBeFalsy()

      const allowedPrepare = await conn.mcpClient.callTool({
        name: 'release_prepare',
        arguments: { projectId: 'prj_1', unit: '@876/billing' },
      })
      expect(allowedPrepare.isError).toBeFalsy()

      const allowedStaging = await conn.mcpClient.callTool({
        name: 'deployment_record',
        arguments: {
          releaseId: 'rel_1',
          projectId: 'prj_1',
          environment: 'staging',
          edition: 'cloud',
          provider: 'netlify',
          status: 'succeeded',
        },
      })
      expect(allowedStaging.isError).toBeFalsy()

      const deniedPublish = await conn.mcpClient.callTool({
        name: 'release_update',
        arguments: {
          releaseId: 'rel_1',
          projectId: 'prj_1',
          expectedRevision: 0,
          status: 'released',
        },
      })
      expect(deniedPublish.isError).toBe(true)
      expect((deniedPublish.content[0] as { text: string }).text).toContain('releases.publish')

      const deniedPromote = await conn.mcpClient.callTool({
        name: 'deployment_record',
        arguments: {
          releaseId: 'rel_1',
          projectId: 'prj_1',
          environment: 'production',
          edition: 'cloud',
          provider: 'netlify',
          status: 'succeeded',
        },
      })
      expect(deniedPromote.isError).toBe(true)
      expect((deniedPromote.content[0] as { text: string }).text).toContain(
        'deployments.promote'
      )

      const deniedRollback = await conn.mcpClient.callTool({
        name: 'deployment_rollback',
        arguments: {
          projectId: 'prj_1',
          unit: '@876/billing',
          environment: 'staging',
          reason: 'Regression',
        },
      })
      expect(deniedRollback.isError).toBe(true)
      expect((deniedRollback.content[0] as { text: string }).text).toContain(
        'deployments.promote'
      )
    } finally {
      await conn.close()
    }
  })

  it('requires releases.manage and write scope for release_impact with createGoal=true', async () => {
    const readOnlyScopeConn = await connectServer({
      profile: 'full',
      scopes: ['projects:read'],
      permissions: ['projects.view', 'releases.manage'],
    })
    try {
      const readRes = await readOnlyScopeConn.mcpClient.callTool({
        name: 'release_impact',
        arguments: { projectId: 'prj_1', unit: '@876/billing' },
      })
      expect(readRes.isError).toBeFalsy()

      const goalRes = await readOnlyScopeConn.mcpClient.callTool({
        name: 'release_impact',
        arguments: { projectId: 'prj_1', unit: '@876/billing', createGoal: true },
      })
      expect(goalRes.isError).toBe(true)
    } finally {
      await readOnlyScopeConn.close()
    }

    const noManageConn = await connectServer({
      profile: 'full',
      permissions: ['projects.view'],
    })
    try {
      const goalRes = await noManageConn.mcpClient.callTool({
        name: 'release_impact',
        arguments: { projectId: 'prj_1', unit: '@876/billing', createGoal: true },
      })
      expect(goalRes.isError).toBe(true)
      expect((goalRes.content[0] as { text: string }).text).toContain('releases.manage')
    } finally {
      await noManageConn.close()
    }
  })

  it('calls release_notes_context and release_notes_update with authorization', async () => {
    const { client } = createClient()
    addReleaseMocks(client)

    const ctxRes = await handleReleaseNotesContext(client, config, {
      releaseId: 'rel_1',
      views: ['public', 'store'],
    })
    expect(ctxRes.isError).toBeUndefined()
    expect(client.releases.notesContext).toHaveBeenCalledWith(
      config.organizationId,
      mockProject.id,
      'rel_1',
      { views: ['public', 'store'] }
    )

    const updateRes = await handleReleaseNotesUpdate(client, config, {
      releaseId: 'rel_1',
      expectedRevision: 1,
      notes: { public: { body: 'In this release: faster login.' } },
      genericStoreText: false,
    })
    expect(updateRes.isError).toBeUndefined()
    expect(client.releases.updateNotes).toHaveBeenCalledWith(
      config.organizationId,
      mockProject.id,
      'rel_1',
      {
        expectedRevision: 1,
        notes: { public: { body: 'In this release: faster login.' } },
        genericStoreText: false,
      }
    )

    const noManageConn = await connectServer({
      profile: 'full',
      permissions: ['projects.view'],
    })
    try {
      const denied = await noManageConn.mcpClient.callTool({
        name: 'release_notes_update',
        arguments: {
          projectId: 'prj_1',
          releaseId: 'rel_1',
          expectedRevision: 1,
          notes: { public: { body: 'Draft' } },
        },
      })
      expect(denied.isError).toBe(true)
      expect((denied.content[0] as { text: string }).text).toContain(
        'releases.manage'
      )
    } finally {
      await noManageConn.close()
    }
  })
})
