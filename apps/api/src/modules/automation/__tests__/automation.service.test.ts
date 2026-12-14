import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  tenants,
  repository,
  secureField,
  issues,
  projects,
  finance,
  time,
  workStructure,
} = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  repository: {
    appendOutboxEvent: vi.fn(),
    directWriter: vi.fn(() => ({ automationEvent: { create: vi.fn() } })),
    listRules: vi.fn(),
    listRecordButtonRules: vi.fn(),
    queueRecordButtonEvent: vi.fn(),
    retrieveRule: vi.fn(),
    createRule: vi.fn(),
    updateRule: vi.fn(),
    softDeleteRule: vi.fn(),
    findRun: vi.fn(),
    recordRun: vi.fn(),
    listRunsForRule: vi.fn(),
    createNotification: vi.fn(),
    listNotificationsForUser: vi.fn(),
    retrieveNotification: vi.fn(),
    markNotificationRead: vi.fn(),
    existsEventSince: vi.fn(),
    listTenantIdentities: vi.fn(),
  },
  secureField: { sealWebhookSecret: vi.fn(), unsealWebhookSecret: vi.fn() },
  issues: { listDueSoon: vi.fn(), retrieve: vi.fn(), update: vi.fn() },
  projects: { list: vi.fn() },
  finance: { getFinancialSummary: vi.fn(), retrieveBudget: vi.fn() },
  time: { retrieveTimeEntry: vi.fn() },
  workStructure: { retrieveGoal: vi.fn(), getTriageEntry: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => tenants)
const dates = vi.hoisted(() => ({ sweepDateOffsets: vi.fn(async () => 0) }))
vi.mock('../date-offset.repository.js', () => dates)
vi.mock('../automation.repository.js', () => repository)
const layouts = vi.hoisted(() => ({ resolveLayout: vi.fn() }))
vi.mock('../../layouts/index.js', () => layouts)
const customModules = vi.hoisted(() => ({ retrieveRecordForAutomation: vi.fn() }))
vi.mock('../../custom-modules/index.js', () => customModules)
const prefs = vi.hoisted(() => ({ findUsersDisabling: vi.fn() }))
vi.mock('../notification-preferences.repository.js', () => prefs)
vi.mock('../../../platform/secure-field.js', () => secureField)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../projects/index.js', () => projects)
vi.mock('../../finance/index.js', () => finance)
vi.mock('../../time/index.js', () => time)
vi.mock('../../work-structure/index.js', () => workStructure)

const service = await import('../automation.service.js')

const tenant = { id: 'prjten_1', organizationId: 'org_1' }

function ruleRow(overrides = {}) {
  return {
    id: 'arl_1',
    tenantId: tenant.id,
    projectId: null,
    name: 'Ship it',
    enabled: true,
    trigger: 'work-item.state-changed',
    conditions: [{ fieldKey: 'state', op: 'equals', value: 'done' }],
    actions: [{ type: 'notify', userId: 'user_1', title: 'Done' }],
    webhookSecret: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function issueData(overrides = {}) {
  return {
    id: 'iss_1',
    projectId: 'prj_1',
    status: 'done',
    title: 'Ship',
    description: null,
    priority: 'none',
    assigneeUserId: null,
    dueDate: null,
    plannedStartDate: null,
    estimate: null,
    labels: [],
    goal: null,
    taskListId: null,
    ...overrides,
  }
}

beforeEach(() => {
  layouts.resolveLayout.mockReset()
  workStructure.getTriageEntry.mockResolvedValue(null)
  tenants.resolveTenant.mockResolvedValue(tenant)
  repository.retrieveRule.mockResolvedValue(ruleRow())
  repository.createRule.mockImplementation(
    async (data: Record<string, unknown>) => ({
      ...ruleRow(),
      ...data,
    })
  )
  repository.updateRule.mockImplementation(
    async (_id: string, data: Record<string, unknown>) => ({
      ...ruleRow(),
      ...data,
    })
  )
  repository.listRules.mockResolvedValue([])
  repository.listRunsForRule.mockResolvedValue([])
  secureField.sealWebhookSecret.mockResolvedValue({
    ciphertext: 'sealed',
    keyId: null,
    provider: 'local_aesgcm',
  })
  issues.listDueSoon.mockResolvedValue({ data: [], error: null })
  issues.retrieve.mockResolvedValue({ data: issueData(), error: null })
  projects.list.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  finance.getFinancialSummary.mockResolvedValue({
    data: { budgets: [] },
    error: null,
  })
  repository.existsEventSince.mockResolvedValue(false)
  repository.listTenantIdentities.mockResolvedValue([])
})

describe('createRule', () => {
  const body = {
    name: 'Ship it',
    trigger: 'work-item.state-changed' as const,
    actions: [{ type: 'notify' as const, userId: 'user_1', title: 'Done' }],
  }

  it('keeps new PR status rules disabled until explicitly enabled', async () => {
    const result = await service.createRule('org_1', {
      ...body,
      trigger: 'development.pull-request.opened',
      actions: [{ type: 'set-field', fieldKey: 'state', value: 'in-review' }],
    })
    expect(result.error).toBeNull()
    expect(repository.createRule).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
        trigger: 'development.pull-request.opened',
      })
    )
  })

  it('seals the webhook secret and never serializes it', async () => {
    const result = await service.createRule('org_1', {
      ...body,
      webhookSecret: 'super-secret',
    })

    expect(result.error).toBeNull()
    expect(secureField.sealWebhookSecret).toHaveBeenCalledWith(
      tenant.id,
      expect.stringMatching(/^arl_/),
      'super-secret'
    )
    expect(result.data?.hasWebhookSecret).toBe(true)
    expect(result.data).not.toHaveProperty('webhookSecret')
    expect(JSON.stringify(result.data)).not.toContain('super-secret')
    expect(JSON.stringify(result.data)).not.toContain('sealed')
  })

  it('creates rules without a secret', async () => {
    const result = await service.createRule('org_1', body)

    expect(result.error).toBeNull()
    expect(secureField.sealWebhookSecret).not.toHaveBeenCalled()
    expect(result.data?.hasWebhookSecret).toBe(false)
  })

  it('fails closed when sealing fails', async () => {
    secureField.sealWebhookSecret.mockRejectedValue(new Error('no key'))

    const result = await service.createRule('org_1', {
      ...body,
      webhookSecret: 'super-secret',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/internal-error')
    expect(repository.createRule).not.toHaveBeenCalled()
  })
})

describe('updateRule', () => {
  it('rotates the webhook secret', async () => {
    const result = await service.updateRule('org_1', 'arl_1', {
      webhookSecret: 'rotated',
    })

    expect(result.error).toBeNull()
    expect(secureField.sealWebhookSecret).toHaveBeenCalledWith(
      tenant.id,
      'arl_1',
      'rotated'
    )
    expect(result.data?.hasWebhookSecret).toBe(true)
  })

  it('clears the secret when null is provided', async () => {
    repository.updateRule.mockResolvedValue(ruleRow({ webhookSecret: null }))

    const result = await service.updateRule('org_1', 'arl_1', {
      webhookSecret: null,
    })

    expect(result.error).toBeNull()
    expect(repository.updateRule).toHaveBeenCalledWith(
      'arl_1',
      expect.objectContaining({ webhookSecret: null })
    )
    expect(result.data?.hasWebhookSecret).toBe(false)
  })

  it('returns 404 for unknown rules without touching the sealer', async () => {
    repository.retrieveRule.mockResolvedValue(null)

    const result = await service.updateRule('org_1', 'arl_missing', {
      name: 'Renamed',
    })

    expect(result.error?.code).toBe('projects/automation-rule-not-found')
    expect(secureField.sealWebhookSecret).not.toHaveBeenCalled()
  })
})

describe('removeRule', () => {
  it('soft-deletes the rule', async () => {
    const result = await service.removeRule('org_1', 'arl_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.automation-rule',
      id: 'arl_1',
      deleted: true,
    })
    expect(repository.softDeleteRule).toHaveBeenCalledWith(
      'arl_1',
      expect.any(BigInt)
    )
  })

  it('returns 404 for unknown rules', async () => {
    repository.retrieveRule.mockResolvedValue(null)

    const result = await service.removeRule('org_1', 'arl_missing')

    expect(result.error?.code).toBe('projects/automation-rule-not-found')
  })
})

describe('listRuns', () => {
  it('returns 404 for unknown rules', async () => {
    repository.retrieveRule.mockResolvedValue(null)

    const result = await service.listRuns('org_1', 'arl_missing')

    expect(result.error?.code).toBe('projects/automation-rule-not-found')
  })

  it('serializes recorded runs', async () => {
    repository.listRunsForRule.mockResolvedValue([
      {
        id: 'arn_1',
        tenantId: tenant.id,
        ruleId: 'arl_1',
        eventId: 'aev_1',
        status: 'succeeded',
        errorCode: null,
        attempt: 1,
        responseCode: null,
        startedAt: 1000n,
        finishedAt: 1001n,
        durationMs: 1000,
        createdAt: 1001n,
      },
    ])

    const result = await service.listRuns('org_1', 'arl_1')

    expect(result.error).toBeNull()
    expect(result.data?.[0]).toMatchObject({
      object: 'projects.automation-run',
      status: 'succeeded',
    })
  })
})

describe('manual record button scope and event identity', () => {
  const actions = [{ type: 'set-field', fieldKey: 'cf:severity', value: 'high' }]
  const conditions = [{ fieldKey: 'module', op: 'equals', value: 'risk-log' }]
  const record = { id: 'cmodr_1', moduleKey: 'risk-log', projectId: 'prj_1' }
  const rule = ruleRow({ trigger: 'custom-record.button-pressed', projectId: 'prj_1', actions, conditions })
  const input = {
    organizationId: 'org_1', tenantId: tenant.id, record, roleKeys: ['client-operator'],
    actorUserId: 'usr_1', ruleId: 'arl_1', requestId: 'req_1',
  }

  it('does not show rules intended for another module or allow non-local actions', async () => {
    repository.listRecordButtonRules.mockResolvedValue([
      rule, { ...rule, id: 'other', conditions: [{ fieldKey: 'module', op: 'equals', value: 'customer' }] },
      { ...rule, id: 'external', actions: [{ type: 'call-webhook', url: 'https://example.test' }] },
    ])
    expect(await service.listRecordAutomationButtons(tenant.id, record)).toEqual([{ id: 'arl_1', name: 'Ship it' }])
    repository.retrieveRule.mockResolvedValue(rule)
    expect((await service.queueRecordAutomationButton({ ...input, record: { ...record, projectId: null } })).error?.code)
      .toBe('projects/automation-rule-not-found')
    expect(repository.queueRecordButtonEvent).not.toHaveBeenCalled()
  })

  it('uses a stable event key for retries scoped to the initiating viewer and exact record', async () => {
    repository.retrieveRule.mockResolvedValue(rule)
    expect((await service.queueRecordAutomationButton(input)).data).toEqual({ queued: true })
    expect((await service.queueRecordAutomationButton(input)).data).toEqual({ queued: true })
    expect((await service.queueRecordAutomationButton({ ...input, actorUserId: 'usr_2' })).data).toEqual({ queued: true })
    const payloads = repository.queueRecordButtonEvent.mock.calls.map(([event]) => event)
    expect(payloads[0]?.id).toEqual(payloads[1]?.id)
    expect(payloads[2]?.id).not.toEqual(payloads[1]?.id)
    expect(payloads[0]).toMatchObject({
      type: 'custom-record.button-pressed', tenantId: tenant.id, subjectId: record.id,
      payload: { projectId: 'prj_1', roleKeys: ['client-operator'], ruleId: 'arl_1' },
    })
  })

  it('validates manual scope and refuses a changed-property test using an unrelated trigger', async () => {
    const button = {
      name: 'Set severity',
      trigger: 'custom-record.button-pressed' as const,
      conditions: [{ fieldKey: 'module', op: 'equals' as const, value: 'risk-log' }],
      actions: [{ type: 'set-field' as const, fieldKey: 'cf:severity', value: 'high' }],
    }
    expect((await service.createRule('org_1', button)).error).toBeNull()
    expect((await service.createRule('org_1', { ...button, conditions: [] })).error?.code)
      .toBe('projects/invalid-request')
    expect((await service.createRule('org_1', {
      ...button, trigger: 'work-item.updated',
      conditions: [{ fieldKey: 'changedProperty', op: 'equals', value: 'title' }],
    })).error?.code).toBe('projects/invalid-request')
  })
})

describe('testRule dry-run', () => {
  it('simulates a property event only with explicitly supplied exact property evidence', async () => {
    repository.retrieveRule.mockResolvedValue(ruleRow({
      trigger: 'work-item.property-changed',
      conditions: [{ fieldKey: 'changedProperty', op: 'equals', value: 'priority' }],
    }))
    const proposed = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_1', changedProperties: ['priority'],
    })
    const noChange = await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })
    expect(proposed.data?.matched).toBe(true)
    expect(noChange.data?.matched).toBe(false)
    expect(repository.recordRun).not.toHaveBeenCalled()
  })

  it('reports matched conditions and planned actions without performing anything', async () => {
    const result = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_1',
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.automation-test',
      ruleId: 'arl_1',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      matched: true,
      conditions: [{ fieldKey: 'state', op: 'equals', matched: true }],
      plannedActions: [{ type: 'notify' }],
    })
    expect(issues.update).not.toHaveBeenCalled()
    expect(repository.createNotification).not.toHaveBeenCalled()
    expect(repository.appendOutboxEvent).not.toHaveBeenCalled()
  })

  it('resolves the effective Issue layout and requires both scope conditions', async () => {
    const conditions = [
      { fieldKey: 'layoutId', op: 'equals', value: 'lay_bug' },
      { fieldKey: 'recordType', op: 'in', value: ['bug', 'regression'] },
    ]
    repository.retrieveRule.mockResolvedValue(ruleRow({ conditions }))
    issues.retrieve.mockResolvedValue({
      data: issueData({ type: { id: 'wit_bug' }, typeKey: 'bug' }), error: null,
    })
    layouts.resolveLayout.mockResolvedValue({ data: { id: 'lay_bug', builtIn: false }, error: null })

    const match = await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })
    expect(layouts.resolveLayout).toHaveBeenCalledWith('org_1', 'work-item', 'wit_bug')
    expect(match.data?.matched).toBe(true)
    issues.retrieve.mockResolvedValue({
      data: issueData({ type: { id: 'wit_task' }, typeKey: 'task' }), error: null,
    })
    const other = await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })
    expect(other.data?.matched).toBe(false)
    expect(other.data?.conditions).toEqual([
      { fieldKey: 'layoutId', op: 'equals', matched: true },
      { fieldKey: 'recordType', op: 'in', matched: false },
    ])
  })

  it('matches the tenant custom-module key and that module’s layout', async () => {
    repository.retrieveRule.mockResolvedValue(ruleRow({
      trigger: 'custom-record.updated',
      conditions: [
        { fieldKey: 'layoutId', op: 'equals', value: 'lay_risk' },
        { fieldKey: 'recordType', op: 'equals', value: 'risk-log' },
      ],
    }))
    customModules.retrieveRecordForAutomation.mockResolvedValueOnce({
      data: { id: 'rec_1', moduleKey: 'risk-log', fields: {} }, error: null,
    })
    layouts.resolveLayout.mockResolvedValueOnce({ data: { id: 'lay_risk', builtIn: false }, error: null })
    const result = await service.testRule('org_1', 'arl_1', { subjectId: 'rec_1' })
    expect(result.data?.matched).toBe(true)
    expect(layouts.resolveLayout).toHaveBeenCalledWith('org_1', 'custom-module:risk-log', undefined)
  })

  it('does not apply an unrelated default layout to an Issue with an unresolved type', async () => {
    repository.retrieveRule.mockResolvedValue(ruleRow({
      conditions: [{ fieldKey: 'layoutId', op: 'equals', value: 'built-in' }],
    }))
    expect((await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })).data?.matched).toBe(false)
    expect(layouts.resolveLayout).not.toHaveBeenCalled()
  })

  it('distinguishes the built-in layout from a missing layout resolution', async () => {
    issues.retrieve.mockResolvedValue({
      data: issueData({ type: { id: 'wit_bug' }, typeKey: 'bug' }), error: null,
    })
    repository.retrieveRule.mockResolvedValue(ruleRow({
      conditions: [{ fieldKey: 'layoutId', op: 'equals', value: 'built-in' }],
    }))
    layouts.resolveLayout.mockResolvedValueOnce({ data: { id: null, builtIn: true }, error: null })
    layouts.resolveLayout.mockResolvedValueOnce({ data: null, error: { code: 'projects/not-found' } })
    expect((await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })).data?.matched).toBe(true)
    expect((await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })).data?.matched).toBe(false)
  })

  it('does not look up layouts for ordinary rules', async () => {
    await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' })
    expect(layouts.resolveLayout).not.toHaveBeenCalled()
  })

  it('rejects broad or unsupported scope at create and trigger change', async () => {
    const rule = {
      name: 'Narrow',
      trigger: 'work-item.created' as const,
      actions: [{ type: 'notify' as const, userId: 'usr_1', title: 'Test' }],
    }
    const result = await service.createRule('org_1', {
      ...rule, conditions: [{ fieldKey: 'recordType', op: 'is-empty' }],
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    const scoped = await service.createRule('org_1', {
      ...rule, conditions: [{ fieldKey: 'layoutId', op: 'equals', value: 'lay_1' }],
    })
    expect(scoped.error).toBeNull()
    repository.retrieveRule.mockResolvedValue(ruleRow({ conditions: scoped.data?.conditions }))
    expect((await service.updateRule('org_1', 'arl_1', { trigger: 'time-entry.submitted' })).error?.code)
      .toBe('projects/invalid-request')
  })

  it('reports unmatched conditions per condition', async () => {
    issues.retrieve.mockResolvedValue({
      data: issueData({ status: 'todo' }),
      error: null,
    })

    const result = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_1',
    })

    expect(result.error).toBeNull()
    expect(result.data?.matched).toBe(false)
    expect(result.data?.conditions).toEqual([
      { fieldKey: 'state', op: 'equals', matched: false },
    ])
  })

  it('routes triage entries by team, source, triage state and keyword', async () => {
    workStructure.getTriageEntry.mockResolvedValue({
      source: 'integration',
      teamId: 'team_1',
      resolvedAt: null,
    })
    issues.retrieve.mockResolvedValue({
      data: issueData({
        teamId: 'team_1',
        title: 'Refund failed',
        description: 'Customer cannot pay, see Invoice-12',
      }),
      error: null,
    })
    repository.retrieveRule.mockResolvedValue(
      ruleRow({
        trigger: 'work-item.created',
        conditions: [
          { fieldKey: 'triage', op: 'equals', value: 'true' },
          { fieldKey: 'source', op: 'equals', value: 'integration' },
          { fieldKey: 'team', op: 'equals', value: 'team_1' },
          { fieldKey: 'keywords', op: 'in', value: ['refund', 'billing'] },
        ],
        actions: [
          { type: 'set-field', fieldKey: 'priority', value: 'high' },
          { type: 'assign', userId: 'u1' },
        ],
      })
    )
    const result = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_1',
    })
    expect(result.data?.matched).toBe(true)
    expect(result.data?.conditions.every((c) => c.matched)).toBe(true)
    workStructure.getTriageEntry.mockResolvedValue(null)
    const other = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_1',
    })
    expect(other.data?.matched).toBe(false)
  })

  it('surfaces missing subjects without side effects', async () => {
    issues.retrieve.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found' },
    })

    const result = await service.testRule('org_1', 'arl_1', {
      subjectId: 'iss_missing',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/issue-not-found')
    expect(issues.update).not.toHaveBeenCalled()
  })
})

describe('notifications', () => {
  function notificationRow(overrides = {}) {
    return {
      id: 'ntf_1',
      tenantId: tenant.id,
      userId: 'user_1',
      kind: 'automation',
      title: 'Done',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      readAt: null,
      createdAt: 1000n,
      ...overrides,
    }
  }

  it('lists serialized notifications', async () => {
    repository.listNotificationsForUser.mockResolvedValue([notificationRow()])

    const result = await service.listNotifications('org_1', 'user_1')

    expect(result.data?.[0]).toMatchObject({
      object: 'projects.notification',
      readAt: null,
    })
  })

  it('marks unread notifications read', async () => {
    repository.retrieveNotification.mockResolvedValue(notificationRow())
    repository.markNotificationRead.mockResolvedValue(
      notificationRow({ readAt: 2000n })
    )

    const result = await service.readNotification('org_1', 'ntf_1')

    expect(result.data?.readAt).toBe(2000)
  })

  it('leaves already-read notifications untouched', async () => {
    repository.retrieveNotification.mockResolvedValue(
      notificationRow({ readAt: 1500n })
    )

    const result = await service.readNotification('org_1', 'ntf_1')

    expect(result.data?.readAt).toBe(1500)
    expect(repository.markNotificationRead).not.toHaveBeenCalled()
  })

  it('returns 404 for unknown notifications', async () => {
    repository.retrieveNotification.mockResolvedValue(null)

    const result = await service.readNotification('org_1', 'ntf_missing')

    expect(result.error?.code).toBe('projects/notification-not-found')
  })
})

describe('date-offset settings', () => {
  it('stores date configuration only for its trigger and defaults it to disabled', async () => {
    const input = {
      name: 'Before due', trigger: 'date-offset' as const,
      actions: [{ type: 'notify' as const, userId: 'usr_1', title: 'Due soon' }],
      dateOffset: { field: 'issue.dueDate' as const, days: -3 },
    }
    repository.createRule.mockResolvedValue(ruleRow({ trigger: input.trigger, dateOffset: input.dateOffset }))
    expect((await service.createRule('org_1', input)).error).toBeNull()
    expect(repository.createRule).toHaveBeenCalledWith(expect.objectContaining({
      enabled: false, dateOffset: input.dateOffset,
    }))
    expect((await service.createRule('org_1', { ...input, dateOffset: null })).error?.param).toBe('dateOffset')
    expect((await service.createRule('org_1', { ...input, trigger: 'work-item.updated' })).error?.param).toBe('dateOffset')
    expect((await service.createRule('org_1', { ...input, actions: [
      { type: 'call-webhook', url: 'https://example.com/dev/null' },
    ] })).error?.param).toBe('actions')
    expect(repository.createRule).toHaveBeenCalledTimes(1)
  })

  it('returns a calculated dry-run date only for a readable subject', async () => {
    repository.retrieveRule.mockResolvedValue(ruleRow({
      trigger: 'date-offset', dateOffset: { field: 'issue.dueDate', days: -3 },
    }))
    issues.retrieve.mockResolvedValue({ data: issueData({ dueDate: 345600, status: 'todo' }), error: null })
    expect((await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' }, async () => false)).error?.code)
      .toBe('projects/automation-subject-not-found')
    expect((await service.testRule('org_1', 'arl_1', { subjectId: 'iss_1' }, async () => true)).data?.scheduledAt)
      .toBe(86400)
  })

  it('drains date offsets only through the tenant automation worker', async () => {
    repository.listTenantIdentities.mockResolvedValue([{ id: tenant.id, organizationId: 'org_1' }])
    dates.sweepDateOffsets.mockResolvedValueOnce(3)
    const counts = await service.sweepAutomationEvents(1000)
    expect(counts.dateOffsets).toBe(3)
    expect(dates.sweepDateOffsets).toHaveBeenCalledWith(tenant.id, 'org_1', 1000)
  })
})

describe('sweep', () => {
  it('produces due-approaching events for issues without one today', async () => {
    issues.listDueSoon.mockResolvedValue({
      data: [
        { id: 'iss_1', projectId: 'prj_1', status: 'todo', dueDate: 2000 },
        { id: 'iss_2', projectId: 'prj_1', status: 'todo', dueDate: 2001 },
      ],
      error: null,
    })
    repository.existsEventSince.mockImplementation(
      async (
        _tenantId: string,
        _type: string,
        _subjectType: string,
        subjectId: string
      ) => subjectId === 'iss_2'
    )
    repository.listTenantIdentities.mockResolvedValue([
      { id: tenant.id, organizationId: 'org_1' },
    ])

    const counts = await service.sweepAutomationEvents(1000)

    expect(counts).toMatchObject({ tenants: 1, dueApproaching: 1 })
    expect(repository.appendOutboxEvent).toHaveBeenCalledTimes(1)
    expect(repository.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'due-date.approaching',
        subjectType: 'work-item',
        subjectId: 'iss_1',
      })
    )
  })

  it('dedupes sweep events per item per day', async () => {
    issues.listDueSoon.mockResolvedValue({
      data: [
        { id: 'iss_1', projectId: 'prj_1', status: 'todo', dueDate: 2000 },
      ],
      error: null,
    })
    repository.existsEventSince.mockResolvedValue(true)
    repository.listTenantIdentities.mockResolvedValue([
      { id: tenant.id, organizationId: 'org_1' },
    ])

    const counts = await service.sweepAutomationEvents(1000)

    expect(counts.dueApproaching).toBe(0)
    expect(repository.appendOutboxEvent).not.toHaveBeenCalled()
  })

  it('produces threshold events only for budgets over threshold', async () => {
    projects.list.mockResolvedValue({
      data: {
        items: [{ id: 'prj_1' }],
        hasMore: false,
        totalCount: 1,
      },
      error: null,
    })
    finance.getFinancialSummary.mockResolvedValue({
      data: {
        budgets: [
          { budgetId: 'bdg_over', overThreshold: true, percent: 90 },
          { budgetId: 'bdg_ok', overThreshold: false, percent: 10 },
        ],
      },
      error: null,
    })
    repository.listTenantIdentities.mockResolvedValue([
      { id: tenant.id, organizationId: 'org_1' },
    ])

    const counts = await service.sweepAutomationEvents(1000)

    expect(counts.budgetThreshold).toBe(1)
    expect(repository.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'budget.threshold-reached',
        subjectType: 'budget',
        subjectId: 'bdg_over',
      })
    )
  })

  it('skips projects whose summary cannot be computed', async () => {
    projects.list.mockResolvedValue({
      data: {
        items: [{ id: 'prj_1' }],
        hasMore: false,
        totalCount: 1,
      },
      error: null,
    })
    finance.getFinancialSummary.mockResolvedValue({
      data: null,
      error: { code: 'projects/internal-error' },
    })
    repository.listTenantIdentities.mockResolvedValue([
      { id: tenant.id, organizationId: 'org_1' },
    ])

    const counts = await service.sweepAutomationEvents(1000)

    expect(counts.budgetThreshold).toBe(0)
    expect(repository.appendOutboxEvent).not.toHaveBeenCalled()
  })
})

describe('appendOutboxEvent', () => {
  const writer = () => ({
    automationEvent: { create: async () => ({}) },
  })

  it('appends with depth zero by default', async () => {
    const client = writer()

    await service.appendOutboxEvent(client, {
      tenantId: tenant.id,
      type: 'work-item.created',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      payload: { organizationId: 'org_1' },
    })

    expect(repository.appendOutboxEvent).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        id: expect.stringMatching(/^aev_/),
        tenantId: tenant.id,
        type: 'work-item.created',
        subjectType: 'work-item',
        subjectId: 'iss_1',
        causationDepth: 0,
      })
    )
  })

  it('carries automation causation depth forward', async () => {
    const client = writer()

    await service.appendOutboxEvent(client, {
      tenantId: tenant.id,
      type: 'work-item.updated',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      payload: { organizationId: 'org_1' },
      causationDepth: 2,
    })

    expect(repository.appendOutboxEvent).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ causationDepth: 2 })
    )
  })
})

describe('createNotificationRecord preferences', () => {
  const input = { userId: 'usr_ada', kind: 'mention', title: 'Hi' }

  it('creates the Inbox item when the kind is enabled', async () => {
    prefs.findUsersDisabling.mockResolvedValue([])
    repository.createNotification.mockResolvedValue({ id: 'ntf_1' })
    expect(await service.createNotificationRecord('ten_1', input)).toEqual({
      id: 'ntf_1',
    })
    expect(repository.createNotification).toHaveBeenCalledTimes(1)
  })

  it('skips the Inbox item when the user disabled the kind', async () => {
    repository.createNotification.mockClear()
    prefs.findUsersDisabling.mockResolvedValue(['usr_ada'])
    expect(await service.createNotificationRecord('ten_1', input)).toBeNull()
    expect(repository.createNotification).not.toHaveBeenCalled()
  })
})
