import { inspect } from 'node:util'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'

const { repository, shared, catalog, prefs } = vi.hoisted(() => ({
  catalog: { resolveCatalogModel: vi.fn() },
  prefs: { resolveForProject: vi.fn() },
  repository: {
    retrieveRun: vi.fn(),
    retrieveExecution: vi.fn(),
    retrieveExecutionWithContext: vi.fn(),
    retrieveLatestReport: vi.fn(),
    createExecutionNotice: vi.fn(),
    listExecutionNotices: vi.fn(),
    markExecutionNoticesSeen: vi.fn(),
    findOpenParentExecutionIds: vi.fn(),
    findRouteHealthByScopeKey: vi.fn(),
    upsertRouteHealth: vi.fn(),
  },
  shared: {
    resolveEnabledTenant: vi.fn(),
  },
}))

vi.mock('../delivery.repository.js', () => repository)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../../ai-catalog/index.js', () => catalog)
vi.mock('../../preferences/index.js', () => prefs)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import {
  formatResetTime,
  listExecutionNotices,
  markExecutionNoticesSeen,
  produceBudgetWarningNotice,
  produceChildConnectedNotice,
  produceChildExitedNotice,
  produceChildLostNotice,
  produceChildQuestionNotice,
  produceChildReportNotice,
  produceChildUnconfirmedNotice,
  producePolicyModelDeniedNotice,
  produceRouteHealthNotices,
  produceScopeViolationNotice,
} from '../delivery.notice-service.js'

describe('ExecutionNotice producers and endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    shared.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tnt_1', organizationId: 'org_1' },
      error: null,
    })
    repository.retrieveExecution.mockResolvedValue({
      id: 'exec_parent',
      tenantId: 'tnt_1',
      runId: 'run_1',
      status: 'running',
    })
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
  })

  describe('subject formatting and helpers', () => {
    it('formats reset time as UTC string', () => {
      // 1700087700 seconds = 2023-11-15T22:35:00.000Z
      expect(formatResetTime(1700087700n)).toBe('22:35 UTC')
      expect(formatResetTime(null)).toBeNull()
    })
  })

  describe('notice producers', () => {
    const childExecution = {
      id: 'exec_child',
      parentExecutionId: 'exec_parent',
      taskId: 'itask_1',
      briefId: 'brf_1',
      harnessKey: 'agy',
      modelKey: 'claude-3-5-sonnet',
      canonicalModelKey: 'claude-3-5-sonnet',
      brief: { key: 'P2' },
      runtimeBinding: { harness: 'agy', model: 'claude-3-5-sonnet' },
    }

    it('produces child.connected notice with dedupeKey connected:<child>', async () => {
      repository.createExecutionNotice.mockResolvedValueOnce({
        id: 'exntc_1',
        dedupeKey: 'connected:exec_child',
      })

      await produceChildConnectedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith({
        id: expect.stringMatching(/^exntc_/),
        tenantId: 'tnt_1',
        recipientExecutionId: 'exec_parent',
        subjectExecutionId: 'exec_child',
        kind: 'child.connected',
        summary:
          'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): connected and working.',
        payload: {
          childExecutionId: 'exec_child',
          runtimeStatus: 'connected',
        },
        dedupeKey: 'connected:exec_child',
        createdAt: 1700000000n,
      })
    })

    it('names the Issue and Brief in an ended worker notice (PROJ-341)', async () => {
      await produceChildExitedNotice({
        tenantId: 'tnt_1',
        execution: {
          ...childExecution,
          run: { issue: { identifier: 'PROJ-9', creatorActorId: 'usr_1' } },
        },
        status: 'cancelled',
        endNotice: '876-ended: ok run=r\nexecution: exec_child\nwork: done',
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith(
        expect.objectContaining({
          summary:
            '876-ended: ok run=r\nissue: PROJ-9 brief: P2\nexecution: exec_child\nwork: done',
        })
      )
    })

    it('produces child.exited notice for finished report with dedupeKey terminal:<child>', async () => {
      repository.createExecutionNotice.mockResolvedValueOnce({
        id: 'exntc_2',
        dedupeKey: 'terminal:exec_child',
      })

      await produceChildExitedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        status: 'exited',
        report: {
          id: 'agexrpt_1',
          status: 'final',
          result: 'completed',
        },
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith({
        id: expect.stringMatching(/^exntc_/),
        tenantId: 'tnt_1',
        recipientExecutionId: 'exec_parent',
        subjectExecutionId: 'exec_child',
        kind: 'child.exited',
        summary:
          'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): finished: completed. Report agexrpt_1. Review it and the diff before accepting.',
        payload: expect.objectContaining({
          childExecutionId: 'exec_child',
          status: 'exited',
          reportId: 'agexrpt_1',
        }),
        dedupeKey: 'terminal:exec_child',
        createdAt: 1700000000n,
      })
    })

    it('shows safe diagnostic detail for a silent startup exit without a rendered notice', async () => {
      await produceChildExitedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        status: 'startup_failed',
        causeText: 'no-work',
        reasonText:
          'Exited 0 without binding a session.\nhttps://name:private-password@example.test',
      })

      const [notice] = vi.mocked(repository.createExecutionNotice).mock
        .calls[0]!
      expect(notice.summary).toContain('Exited 0 without binding a session.')
      expect(notice.summary).not.toContain('private-password')
      expect(notice.summary).not.toContain('\n')
      expect(notice.payload).toMatchObject({ causeText: 'no-work' })
    })

    // Regression: PROJ-1658 and PROJ-1656.
    it.each([
      { status: 'cancelled' },
      { status: 'lost' },
      { status: 'startup_failed' },
      { status: 'exited', endClass: 'quota' },
      { status: 'exited', endClass: 'killed' },
    ] as const)('gives the whole reason without credentials: %j', async (end) => {
      const reason = `${'The launcher said no. '.repeat(20)}DB_PASSWORD=hunter2 was used.`
      await produceChildExitedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        ...end,
        causeText: 'canceled: DB_PASSWORD=hunter2',
        reasonText: reason,
      })

      const [notice] = vi.mocked(repository.createExecutionNotice).mock.calls[0]!
      expect(notice.summary).toContain(reason.replace('hunter2', '[redacted]'))
      expect(inspect(notice, { depth: null })).not.toContain('hunter2')
    })

    it('preserves the rendered startup notice when the launcher supplies one', async () => {
      await produceChildExitedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        status: 'startup_failed',
        causeText: 'crashed',
        reasonText: 'Raw fallback detail',
        endNotice: 'crash on worker 1\nNo work was started.',
      })

      const [notice] = vi.mocked(repository.createExecutionNotice).mock
        .calls[0]!
      expect(notice.summary).toBe('crash on worker 1\nNo work was started.')
    })

    it.each([
      ['lost', { status: 'lost' }],
      ['canceled', { status: 'cancelled' }],
      ['killed', { status: 'exited', endClass: 'killed' }],
      ['out of quota', { status: 'exited', endClass: 'quota' }],
      ['crashed', { status: 'exited', endClass: 'crash' }],
    ] as const)(
      'keeps a key out of the notice about a worker that was %s',
      async (_case, ended) => {
        const key = `sk-ant-${'a1B2'.repeat(6)}`
        const text = `Refused for ${key} by the provider`

        await produceChildExitedNotice({
          tenantId: 'tnt_1',
          execution: childExecution,
          ...ended,
          reasonText: text,
          causeText: text,
          timestamp: 1700000000n,
        })

        const notice = repository.createExecutionNotice.mock.lastCall![0]
        expect(notice.summary).toContain(
          'Refused for [redacted] by the provider'
        )
        expect(JSON.stringify(notice.payload)).not.toContain(key)
      }
    )

    it('produces child.lost notice with dedupeKey terminal:<child>', async () => {
      await produceChildLostNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        recoveryReportId: 'agexrpt_rec',
        minutes: 10,
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith(
        {
          id: expect.stringMatching(/^exntc_/),
          tenantId: 'tnt_1',
          recipientExecutionId: 'exec_parent',
          subjectExecutionId: 'exec_child',
          kind: 'child.lost',
          summary:
            'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): stopped responding 10 min ago and is marked lost. Recovery report agexrpt_rec. Inspect the working tree, then restart with eight76 restart --execution exec_child.',
          payload: {
            childExecutionId: 'exec_child',
            reportId: 'agexrpt_rec',
            minutes: 10,
          },
          dedupeKey: 'terminal:exec_child',
          createdAt: 1700000000n,
        },
        undefined
      )
    })

    it('produces child.report notice with dedupeKey report:<reportId>', async () => {
      await produceChildReportNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        report: {
          id: 'agexrpt_99',
          status: 'final',
          summary: 'All endpoints verified and passing.',
        },
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith(
        {
          id: expect.stringMatching(/^exntc_/),
          tenantId: 'tnt_1',
          recipientExecutionId: 'exec_parent',
          subjectExecutionId: 'exec_child',
          kind: 'child.report',
          summary:
            'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): filed a final report agexrpt_99: All endpoints verified and passing.',
          payload: {
            childExecutionId: 'exec_child',
            reportId: 'agexrpt_99',
            status: 'final',
          },
          dedupeKey: 'report:agexrpt_99',
          createdAt: 1700000000n,
        },
        undefined
      )
    })

    it('produces child.question notice with dedupeKey question:<requestId>', async () => {
      await produceChildQuestionNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        request: {
          id: 'dlar_1',
          capability: 'issue.comment.write',
          reason: 'Need to post progress comment',
        },
        issueKey: 'ISS-10',
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith({
        id: expect.stringMatching(/^exntc_/),
        tenantId: 'tnt_1',
        recipientExecutionId: 'exec_parent',
        subjectExecutionId: 'exec_child',
        kind: 'child.question',
        summary:
          'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): requests issue.comment.write on ISS-10: Need to post progress comment. Grant it with projects_write resource access_request action grant or decline.',
        payload: {
          childExecutionId: 'exec_child',
          requestId: 'dlar_1',
          capability: 'issue.comment.write',
          issueKey: 'ISS-10',
          reason: 'Need to post progress comment',
        },
        dedupeKey: 'question:dlar_1',
        createdAt: 1700000000n,
      })
    })

    it('produces child.unconfirmed notice with dedupeKey unconfirmed:<child>', async () => {
      await produceChildUnconfirmedNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        minutes: 4,
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith({
        id: expect.stringMatching(/^exntc_/),
        tenantId: 'tnt_1',
        recipientExecutionId: 'exec_parent',
        subjectExecutionId: 'exec_child',
        kind: 'child.unconfirmed',
        summary:
          'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): has not connected to 876 after 4 min. It may be working without 876 tools; check projects_read resource delegation before relying on it.',
        payload: {
          childExecutionId: 'exec_child',
          minutes: 4,
        },
        dedupeKey: 'unconfirmed:exec_child',
        createdAt: 1700000000n,
      })
    })

    it('produces scope.violation notice with dedupeKey scope:<child>', async () => {
      await produceScopeViolationNotice({
        tenantId: 'tnt_1',
        execution: childExecution,
        scopeViolations: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'],
        timestamp: 1700000000n,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith({
        id: expect.stringMatching(/^exntc_/),
        tenantId: 'tnt_1',
        recipientExecutionId: 'exec_parent',
        subjectExecutionId: 'exec_child',
        kind: 'scope.violation',
        summary:
          'agy/claude-3-5-sonnet worker on Brief P2 (itask_1): changed files outside its scope: src/a.ts, src/b.ts, src/c.ts (+1 more). Nothing was reverted; review them before accepting.',
        payload: {
          childExecutionId: 'exec_child',
          scopeViolations: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'],
        },
        dedupeKey: 'scope:exec_child',
        createdAt: 1700000000n,
      })
    })

    it('produces route.suspended and route.restored notices for open parent executions (capped at 50)', async () => {
      repository.findOpenParentExecutionIds.mockResolvedValueOnce([
        'parent_1',
        'parent_2',
      ])
      repository.createExecutionNotice.mockResolvedValue({ id: 'exntc_r' })

      const count = await produceRouteHealthNotices({
        tenantId: 'tnt_1',
        scopeKey: 'claude|*|claude-3-7-sonnet',
        harnessKey: 'claude',
        status: 'suspended',
        reason: 'quota',
        resetAt: 1700087700n, // 22:35 UTC
        timestamp: 1700000000n,
      })

      expect(count).toBe(2)
      expect(repository.findOpenParentExecutionIds).toHaveBeenCalledWith({
        tenantId: 'tnt_1',
        sinceCreatedAt: 1700000000n - 86400n,
        limit: 50,
      })

      expect(repository.createExecutionNotice).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientExecutionId: 'parent_1',
          kind: 'route.suspended',
          summary:
            'route claude|*|claude-3-7-sonnet: suspended until 22:35 UTC (quota). New delegations skip it; delegate without a target for the next healthy route, and tell the user.',
          dedupeKey:
            'route:claude|*|claude-3-7-sonnet:suspended:1700087700:parent_1',
        })
      )

      expect(repository.createExecutionNotice).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientExecutionId: 'parent_2',
          kind: 'route.suspended',
          dedupeKey:
            'route:claude|*|claude-3-7-sonnet:suspended:1700087700:parent_2',
        })
      )
    })
  })

  describe('HTTP endpoints and authorization', () => {
    it('forbids worker credential from accessing another execution notices', async () => {
      const result = await listExecutionNotices(
        'org_1',
        'exec_parent',
        { unseen: '1' },
        {
          executionId: 'exec_other',
          runId: 'run_1',
          role: 'worker',
        }
      )
      expect(result.error).toMatchObject({
        code: 'projects/forbidden',
      })

      const markResult = await markExecutionNoticesSeen(
        'org_1',
        'exec_parent',
        ['exntc_1'],
        {
          executionId: 'exec_other',
          runId: 'run_1',
          role: 'worker',
        }
      )
      expect(markResult.error).toMatchObject({
        code: 'projects/forbidden',
      })
    })

    it('allows worker credential to access its own notices', async () => {
      repository.listExecutionNotices.mockResolvedValueOnce([])
      const result = await listExecutionNotices(
        'org_1',
        'exec_parent',
        { unseen: '1' },
        {
          executionId: 'exec_parent',
          runId: 'run_1',
          role: 'orchestrator',
        }
      )
      expect(result.error).toBeNull()
      expect(result.data).toEqual([])
    })
  })
})

describe('producePolicyModelDeniedNotice', () => {
  const execution = {
    id: 'exec_child',
    runId: 'run_1',
    parentExecutionId: 'exec_parent',
    harnessKey: 'agy',
    rawModelIdentifier: 'gemini-3.8-flash-high',
    brief: { key: 'B-7' },
  }
  beforeEach(() => {
    vi.clearAllMocks()
    repository.retrieveRun.mockResolvedValue({
      id: 'run_1',
      projectId: 'prj_1',
    })
    catalog.resolveCatalogModel.mockResolvedValue({
      canonicalModelKey: 'gemini-3.8-flash-high',
      modelFamily: 'gemini-3.8-flash',
    })
    repository.createExecutionNotice.mockImplementation(async (n) => n)
  })

  it('tells the parent once, with the exact text', async () => {
    prefs.resolveForProject.mockResolvedValue({
      data: [
        { key: 'delegation.models.denied', value: [{ family: 'gemini-*' }] },
      ],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    expect(repository.createExecutionNotice).toHaveBeenCalledTimes(1)
    expect(repository.createExecutionNotice).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'policy.model-denied',
        recipientExecutionId: 'exec_parent',
        summary:
          'B-7 runs on gemini-3.8-flash-high, which this project does not allow. It was not stopped; review its work.',
      })
    )
    expect(catalog.resolveCatalogModel).toHaveBeenCalledWith(
      expect.objectContaining({ recordObservation: false })
    )
  })

  it('a repeated connected update writes the same dedupe key and returns no second notice', async () => {
    prefs.resolveForProject.mockResolvedValue({
      data: [
        { key: 'delegation.models.denied', value: [{ family: 'gemini-*' }] },
      ],
      error: null,
    })
    const seen = new Set<string>()
    repository.createExecutionNotice.mockImplementation(async (n) => {
      if (seen.has(n.dedupeKey)) return null
      seen.add(n.dedupeKey)
      return n
    })
    const params = { organizationId: 'org_1', tenantId: 'tnt_1', execution }
    const first = await producePolicyModelDeniedNotice(params)
    const second = await producePolicyModelDeniedNotice(params)
    expect(first).toMatchObject({ dedupeKey: 'model-denied:exec_child' })
    expect(second).toBeNull()
    expect(
      repository.createExecutionNotice.mock.calls.map((c) => c[0].dedupeKey)
    ).toEqual(['model-denied:exec_child', 'model-denied:exec_child'])
  })

  it('skips the catalog lookup when the project has no allow or deny rules', async () => {
    prefs.resolveForProject.mockResolvedValue({
      data: [
        {
          key: 'delegation.briefSizeLimits',
          value: [{ selector: { family: 'gemini-*' }, maxSize: 'small' }],
        },
      ],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    expect(catalog.resolveCatalogModel).not.toHaveBeenCalled()
    expect(repository.createExecutionNotice).not.toHaveBeenCalled()
  })

  it('tells the parent when the catalog has no family for a rule that names one', async () => {
    catalog.resolveCatalogModel.mockResolvedValue({
      canonicalModelKey: 'gemini-3.8-flash-high',
      modelFamily: null,
    })
    prefs.resolveForProject.mockResolvedValue({
      data: [
        { key: 'delegation.models.denied', value: [{ family: 'gemini-*' }] },
      ],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    const summary = repository.createExecutionNotice.mock.calls[0]?.[0].summary
    expect(summary).toContain('gemini-*')
    expect(summary).toContain('no family')
    expect(summary).toContain('was not stopped')
  })

  it('tells the parent when the family could not be read', async () => {
    catalog.resolveCatalogModel.mockResolvedValue({
      canonicalModelKey: null,
      modelFamily: null,
    })
    prefs.resolveForProject.mockResolvedValue({
      data: [
        { key: 'delegation.models.denied', value: [{ family: 'gemini-*' }] },
      ],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    const summary = repository.createExecutionNotice.mock.calls[0]?.[0].summary
    expect(summary).toContain('gemini-*')
    expect(summary).toContain('could not be read')
    expect(summary).toContain('was not stopped')
    expect(summary).not.toContain('no worker was started')
  })

  it('creates nothing for an allowed family behind an unknown suffixed name', async () => {
    catalog.resolveCatalogModel.mockImplementation(async (input) =>
      input.rawModelIdentifier === 'gemini-3.8-flash'
        ? {
            canonicalModelKey: 'gemini-3.8-flash',
            modelFamily: 'gemini-3.8-flash',
          }
        : { canonicalModelKey: null, modelFamily: null }
    )
    prefs.resolveForProject.mockResolvedValue({
      data: [
        { key: 'delegation.models.allowed', value: [{ family: 'gemini-*' }] },
      ],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    expect(repository.createExecutionNotice).not.toHaveBeenCalled()
  })

  it('creates nothing for an allowed model', async () => {
    prefs.resolveForProject.mockResolvedValue({
      data: [{ key: 'delegation.models.allowed', value: [{ harness: 'agy' }] }],
      error: null,
    })
    await producePolicyModelDeniedNotice({
      organizationId: 'org_1',
      tenantId: 'tnt_1',
      execution,
    })
    expect(repository.createExecutionNotice).not.toHaveBeenCalled()
  })
})

describe('produceBudgetWarningNotice', () => {
  const budget = {
    period: 'month' as const,
    amount: 10,
    currency: 'USD',
    warnAtPercent: [50, 80],
    measure: 'cash' as const,
  }

  it('notifies each open orchestrator of the project once, with the recipient in the dedupe key', async () => {
    repository.findOpenParentExecutionIds.mockResolvedValueOnce([
      'exec_parent',
      'exec_parent_2',
    ])
    repository.createExecutionNotice.mockImplementation(async (n) => n)

    const notices = await produceBudgetWarningNotice({
      tenantId: 'tnt_1',
      projectId: 'prj_1',
      scope: 'Core Platform',
      month: '2026-04',
      percent: 80,
      budget: { ...budget, amount: 200 },
      unknownFundingRequests: 12,
      timestamp: 1700000000n,
    })

    expect(repository.findOpenParentExecutionIds).toHaveBeenCalledWith({
      tenantId: 'tnt_1',
      sinceCreatedAt: 1700000000n - 86400n,
      limit: 50,
      projectId: 'prj_1',
    })
    expect(notices).toHaveLength(2)
    expect(notices[0]).toMatchObject({
      tenantId: 'tnt_1',
      recipientExecutionId: 'exec_parent',
      subjectExecutionId: null,
      kind: 'usage.budget-warning',
      summary:
        'Paid usage reached 80% of 200 USD this month in Core Platform. 12 requests with unknown payment are not included.',
      dedupeKey: 'budget:prj_1:2026-04:80:cash:exec_parent',
      createdAt: 1700000000n,
    })
    expect(notices[1]?.dedupeKey).toBe(
      'budget:prj_1:2026-04:80:cash:exec_parent_2'
    )
  })

  it('does not scope recipients by project for an organization budget', async () => {
    repository.findOpenParentExecutionIds.mockResolvedValueOnce(['exec_1'])
    repository.createExecutionNotice.mockImplementation(async (n) => n)
    const notices = await produceBudgetWarningNotice({
      tenantId: 'tnt_1',
      projectId: null,
      scope: 'organization',
      month: '2026-04',
      percent: 50,
      budget: { ...budget, measure: 'api-value' },
      unknownFundingRequests: 0,
      timestamp: 1700000000n,
    })
    expect(notices[0]?.summary).toBe(
      'API-price value reached 50% of 10 USD this month.'
    )
    expect(repository.findOpenParentExecutionIds).toHaveBeenCalledWith({
      tenantId: 'tnt_1',
      sinceCreatedAt: 1700000000n - 86400n,
      limit: 50,
    })
  })
})
