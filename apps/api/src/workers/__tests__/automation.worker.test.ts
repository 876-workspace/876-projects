import { buttonRuleFingerprint } from '../../modules/automation/automation.property-controls.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  repository,
  automationService,
  subjects,
  issues,
  labels,
  calendar,
  webhook,
  secureField,
  platformWebhooks,
  provider,
} = vi.hoisted(() => ({
  repository: {
    claimEvents: vi.fn(),
    listRules: vi.fn(),
    findRun: vi.fn(),
    recordRun: vi.fn(),
    markEventProcessed: vi.fn(),
    recordEventAttempt: vi.fn(),
    computeRetryDelaySeconds: vi.fn((attempts: number) =>
      Math.min(3600, 30 * 2 ** Math.max(0, attempts - 1))
    ),
    MAX_EVENT_ATTEMPTS: 5,
  },
  automationService: {
    sweepAutomationEvents: vi.fn(),
    createNotificationRecord: vi.fn(),
  },
  provider: { runProviderSideEffects: vi.fn() },
  subjects: { buildSubjectSnapshot: vi.fn() },
  issues: { retrieve: vi.fn(), update: vi.fn(), create: vi.fn() },
  labels: { list: vi.fn() },
  calendar: { createReminder: vi.fn(), createEvent: vi.fn() },
  webhook: { postWebhook: vi.fn() },
  secureField: { unsealWebhookSecret: vi.fn() },
  platformWebhooks: {
    enqueueWebhookDeliveries: vi.fn(),
    drainWebhookDeliveries: vi.fn(async () => ({
      claimed: 0,
      delivered: 0,
      scheduled: 0,
      failed: 0,
      disabled: 0,
    })),
  },
}))

const customModules = vi.hoisted(() => ({
  updateRecordFromAutomation: vi.fn(),
}))
vi.mock('../../modules/custom-modules/index.js', () => customModules)

const dates = vi.hoisted(() => ({ scheduledAnchorIsCurrent: vi.fn() }))
vi.mock('../../modules/automation/date-offset.repository.js', () => dates)
vi.mock('../../modules/automation/automation.repository.js', () => repository)
vi.mock(
  '../../modules/automation/automation.service.js',
  () => automationService
)
const agentNotifications = vi.hoisted(() => ({
  sweepAllAgentNotifications: vi.fn(async () => undefined),
}))
vi.mock(
  '../../modules/delivery/delivery.agent-notifications.js',
  () => agentNotifications
)
vi.mock('../development-provider.js', () => provider)
vi.mock('../../modules/automation/automation.subjects.js', () => subjects)
vi.mock('../../modules/issues/index.js', () => issues)
vi.mock('../../modules/labels/index.js', () => labels)
vi.mock('../../modules/calendar/index.js', () => calendar)
vi.mock('../../modules/automation/webhook.js', () => webhook)
vi.mock('../../modules/webhooks/index.js', () => platformWebhooks)
vi.mock('../../platform/secure-field.js', () => secureField)
// The rule author check runs for real, against a fake directory and database.
const identity = vi.hoisted(() => ({
  loadCoreTeamPeople: vi.fn(),
  organizationModules: vi.fn(),
}))
vi.mock('../../platform/team-identity.js', () => identity)
vi.mock('../../http/module-access.js', () => identity)
const db = vi.hoisted(() => ({
  project: { findFirst: vi.fn() },
  projectMember: { findMany: vi.fn() },
  projectTeam: { findMany: vi.fn() },
}))
vi.mock('../../db/index.js', () => ({ prisma: db }))

const worker = await import('../automation.js')

const tenantId = 'prjten_1'

it('deduplicates repeated delivery.finalized side effects by event identity', async () => {
  repository.listRules.mockResolvedValue([
    ruleRow({ trigger: 'delivery.finalized' }),
  ])
  const completed = eventRow({
    id: 'finalization_1',
    type: 'delivery.finalized',
  })
  await worker.processAutomationEvent(completed)
  repository.findRun.mockResolvedValue({ status: 'succeeded' })
  await worker.processAutomationEvent(completed)
  expect(automationService.createNotificationRecord).toHaveBeenCalledTimes(1)
})

it.each([
  ['work-item.state-changed', 'delivery.finalized'],
  ['delivery.finalized', 'work-item.state-changed'],
])(
  'derives canonical state when lifecycle events arrive as %s then %s',
  async (first, second) => {
    repository.listRules.mockResolvedValue([
      ruleRow({ trigger: 'delivery.finalized' }),
      ruleRow({ id: 'arl_2', trigger: 'work-item.state-changed' }),
    ])
    for (const [index, type] of [first, second].entries())
      await worker.processAutomationEvent(
        eventRow({ id: `event_${index}`, type })
      )
    expect(subjects.buildSubjectSnapshot).toHaveBeenCalledTimes(2)
    expect(subjects.buildSubjectSnapshot.mock.calls[0]).toEqual(
      subjects.buildSubjectSnapshot.mock.calls[1]
    )
    expect(
      automationService.createNotificationRecord.mock.calls.map(
        ([, input]) => input.title
      )
    ).toEqual(['Shipped', 'Shipped'])
  }
)

function eventRow(overrides = {}) {
  return {
    id: 'aev_1',
    tenantId,
    type: 'work-item.state-changed',
    subjectType: 'work-item',
    subjectId: 'iss_1',
    payload: { organizationId: 'org_1', projectId: 'prj_1' },
    causationDepth: 0,
    attempts: 0,
    claimedAt: null,
    processedAt: null,
    nextAttemptAt: null,
    createdAt: 1000n,
    ...overrides,
  }
}

function ruleRow(overrides = {}) {
  return {
    id: 'arl_1',
    tenantId,
    projectId: null,
    name: 'Notify on done',
    enabled: true,
    trigger: 'work-item.state-changed',
    conditions: [{ fieldKey: 'state', op: 'equals', value: 'done' }],
    actions: [{ type: 'notify', userId: 'user_9', title: 'Shipped' }],
    webhookSecret: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function subject(overrides = {}) {
  return {
    subjectType: 'work-item',
    subjectId: 'iss_1',
    projectId: 'prj_1',
    values: { state: 'done', title: 'Ship' },
    ...overrides,
  }
}

beforeEach(() => {
  repository.listRules.mockResolvedValue([ruleRow()])
  repository.findRun.mockResolvedValue(null)
  repository.recordRun.mockImplementation(
    async (data: Record<string, unknown>) => data
  )
  subjects.buildSubjectSnapshot.mockResolvedValue({
    snapshot: subject(),
    error: null,
  })
  issues.update.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
  issues.create.mockResolvedValue({ data: { id: 'iss_2' }, error: null })
  issues.retrieve.mockResolvedValue({
    data: { id: 'iss_1', labels: [{ id: 'lbl_1', name: 'bug' }] },
    error: null,
  })
  labels.list.mockResolvedValue({
    data: [{ id: 'lbl_2', name: 'urgent' }],
    error: null,
  })
  calendar.createReminder.mockResolvedValue({
    data: { id: 'prjrem_1' },
    error: null,
  })
  calendar.createEvent.mockResolvedValue({
    data: { id: 'prjev_1' },
    error: null,
  })
  automationService.createNotificationRecord.mockResolvedValue({ id: 'ntf_1' })
  automationService.sweepAutomationEvents.mockResolvedValue({
    tenants: 1,
    dueApproaching: 2,
    budgetThreshold: 0,
    dateOffsets: 0,
  })
  repository.claimEvents.mockResolvedValue([])
  webhook.postWebhook.mockResolvedValue({ status: 200, durationMs: 5 })
  secureField.unsealWebhookSecret.mockResolvedValue('plain-secret')
  provider.runProviderSideEffects.mockResolvedValue({ failed: false })
})

describe('processAutomationEvent', () => {
  it('only runs a changed-property rule for the exact recorded property', async () => {
    repository.listRules.mockResolvedValue([
      ruleRow({
        trigger: 'work-item.property-changed',
        conditions: [
          { fieldKey: 'changedProperty', op: 'equals', value: 'priority' },
        ],
      }),
    ])
    for (const [index, properties] of [['state'], ['priority']].entries()) {
      const counts = await worker.processAutomationEvent(
        eventRow({
          id: `change_${index}`,
          type: 'work-item.property-changed',
          payload: { organizationId: 'org_1', changedProperties: properties },
        })
      )
      expect(counts.succeeded).toBe(index)
      expect(counts.skipped).toBe(1 - index)
    }
    expect(automationService.createNotificationRecord).toHaveBeenCalledTimes(1)
  })

  it('runs only the named manual rule in its unchanged scope and keeps action order', async () => {
    const rule = ruleRow({
      trigger: 'custom-record.button-pressed',
      projectId: 'prj_1',
      conditions: [{ fieldKey: 'module', op: 'equals', value: 'risk-log' }],
      actions: [
        { type: 'set-field', fieldKey: 'cf:severity', value: 'high' },
        { type: 'set-field', fieldKey: 'title', value: 'Reviewed risk' },
      ],
    })
    repository.listRules.mockResolvedValue([
      rule,
      { ...rule, id: 'other_rule' },
    ])
    subjects.buildSubjectSnapshot.mockResolvedValue({
      snapshot: {
        subjectType: 'custom-record',
        subjectId: 'cmodr_1',
        projectId: 'prj_1',
        values: { module: 'risk-log' },
      },
      error: null,
    })
    customModules.updateRecordFromAutomation.mockResolvedValue({
      data: { id: 'cmodr_1' },
      error: null,
    })
    const make = (id: string, projectId: string) =>
      eventRow({
        id,
        type: 'custom-record.button-pressed',
        subjectType: 'custom-record',
        subjectId: 'cmodr_1',
        payload: {
          organizationId: 'org_1',
          projectId,
          ruleId: rule.id,
          buttonFingerprint: buttonRuleFingerprint(rule),
          roleKeys: ['editor'],
        },
      })
    expect(
      (await worker.processAutomationEvent(make('button_1', 'different')))
        .skipped
    ).toBe(1)
    expect(customModules.updateRecordFromAutomation).not.toHaveBeenCalled()
    expect(
      (await worker.processAutomationEvent(make('button_2', 'prj_1'))).succeeded
    ).toBe(1)
    expect(
      customModules.updateRecordFromAutomation.mock.calls.map(
        ([, , patch]) => patch
      )
    ).toEqual([
      { fields: [{ key: 'severity', value: 'high' }] },
      { title: 'Reviewed risk' },
    ])
  })

  it('marks events processed when no rule matches the trigger', async () => {
    repository.listRules.mockResolvedValue([
      ruleRow({ trigger: 'goal.completed' }),
    ])

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts).toEqual({ succeeded: 0, failed: 0, skipped: 0 })
    expect(repository.markEventProcessed).toHaveBeenCalledWith(
      'aev_1',
      expect.any(BigInt)
    )
    expect(repository.recordRun).not.toHaveBeenCalled()
  })

  it('requeues work-item events whose GitHub outbound sync failed', async () => {
    provider.runProviderSideEffects.mockResolvedValue({ failed: true })
    repository.listRules.mockResolvedValue([])

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.failed).toBe(1)
    expect(repository.recordEventAttempt).toHaveBeenCalledWith(
      'aev_1',
      1,
      expect.any(BigInt)
    )
    expect(repository.markEventProcessed).not.toHaveBeenCalled()
  })

  it('skips automation-caused chains deeper than three', async () => {
    const counts = await worker.processAutomationEvent(
      eventRow({ causationDepth: 4 })
    )

    expect(counts.skipped).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'skipped',
        errorCode: 'automation/max-depth-exceeded',
      })
    )
    expect(automationService.createNotificationRecord).not.toHaveBeenCalled()
    expect(repository.markEventProcessed).toHaveBeenCalled()
  })

  it('still processes depth-three events', async () => {
    const counts = await worker.processAutomationEvent(
      eventRow({ causationDepth: 3 })
    )

    expect(counts.succeeded).toBe(1)
  })

  it('runs on the selected layout and skips other or unresolved layouts', async () => {
    repository.listRules.mockResolvedValue([
      ruleRow({
        conditions: [
          { fieldKey: 'layoutId', op: 'equals', value: 'lay_bug' },
          { fieldKey: 'recordType', op: 'equals', value: 'bug' },
        ],
      }),
    ])
    for (const [index, layoutId] of ['lay_bug', 'lay_other', null].entries()) {
      subjects.buildSubjectSnapshot.mockResolvedValueOnce({
        snapshot: {
          subjectType: 'work-item',
          subjectId: 'iss_1',
          projectId: 'prj_1',
          values: { layoutId, recordType: 'bug' },
        },
        error: null,
      })
      const counts = await worker.processAutomationEvent(
        eventRow({ id: `scope_${index}` })
      )
      expect(counts.succeeded).toBe(index === 0 ? 1 : 0)
      expect(counts.skipped).toBe(index === 0 ? 0 : 1)
    }
    expect(automationService.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(
      subjects.buildSubjectSnapshot.mock.calls.every((call) => call[4] === true)
    ).toBe(true)
  })

  it('records skipped runs when conditions do not match', async () => {
    subjects.buildSubjectSnapshot.mockResolvedValue({
      snapshot: subject({ values: { state: 'todo' } }),
      error: null,
    })

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.skipped).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'skipped', errorCode: null })
    )
    expect(automationService.createNotificationRecord).not.toHaveBeenCalled()
  })

  it('notifies through the owning notification path on success', async () => {
    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.succeeded).toBe(1)
    expect(automationService.createNotificationRecord).toHaveBeenCalledWith(
      tenantId,
      expect.objectContaining({
        userId: 'user_9',
        kind: 'automation',
        title: 'Shipped',
        subjectId: 'iss_1',
      })
    )
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'succeeded', errorCode: null })
    )
    expect(repository.markEventProcessed).toHaveBeenCalled()
  })

  it('never re-executes a rule that already succeeded for the event', async () => {
    repository.findRun.mockResolvedValue({ status: 'succeeded' })

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.skipped).toBe(1)
    expect(automationService.createNotificationRecord).not.toHaveBeenCalled()
    expect(repository.recordRun).not.toHaveBeenCalled()
  })

  it('retries rules whose previous run failed', async () => {
    repository.findRun.mockResolvedValue({ status: 'failed' })

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.succeeded).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'succeeded' })
    )
  })

  it('backs off and requeues the event when an action fails', async () => {
    automationService.createNotificationRecord.mockRejectedValue(
      new Error('db down')
    )
    const failing = async () => {
      throw new Error('db down')
    }
    automationService.createNotificationRecord.mockImplementation(failing)

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.failed).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed' })
    )
    expect(repository.recordEventAttempt).toHaveBeenCalledWith(
      'aev_1',
      1,
      expect.any(BigInt)
    )
    expect(repository.markEventProcessed).not.toHaveBeenCalled()
  })

  it('records a later nextAttemptAt as attempts grow', async () => {
    automationService.createNotificationRecord.mockRejectedValue(
      new Error('db down')
    )

    await worker.processAutomationEvent(eventRow({ attempts: 0 }))
    await worker.processAutomationEvent(eventRow({ attempts: 3 }))

    const first = repository.recordEventAttempt.mock.calls[0]?.[2] as bigint
    const second = repository.recordEventAttempt.mock.calls[1]?.[2] as bigint
    expect(second > first).toBe(true)
  })

  it('parks the event after five attempts', async () => {
    automationService.createNotificationRecord.mockRejectedValue(
      new Error('db down')
    )

    const counts = await worker.processAutomationEvent(
      eventRow({ attempts: 4 })
    )

    expect(counts.failed).toBe(1)
    expect(repository.markEventProcessed).toHaveBeenCalledWith(
      'aev_1',
      expect.any(BigInt)
    )
    expect(repository.recordEventAttempt).not.toHaveBeenCalled()
  })

  it('fails fast when the payload lost its organization', async () => {
    const counts = await worker.processAutomationEvent(
      eventRow({ payload: { projectId: 'prj_1' } })
    )

    expect(counts.failed).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorCode: 'automation/organization-missing',
      })
    )
    expect(repository.markEventProcessed).toHaveBeenCalled()
  })

  it('fails fast when the subject is gone', async () => {
    subjects.buildSubjectSnapshot.mockResolvedValue({
      snapshot: null,
      error: { code: 'projects/issue-not-found' },
    })

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.failed).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorCode: 'projects/automation-subject-not-found',
      })
    )
    expect(repository.markEventProcessed).toHaveBeenCalled()
  })

  it('ignores project-scoped rules from other projects', async () => {
    repository.listRules.mockResolvedValue([
      ruleRow({ projectId: 'prj_other' }),
    ])

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts).toEqual({ succeeded: 0, failed: 0, skipped: 0 })
    expect(repository.recordRun).not.toHaveBeenCalled()
    expect(repository.markEventProcessed).toHaveBeenCalled()
  })

  it('scopes rule lookup and run records to the event tenant', async () => {
    repository.listRules.mockImplementation(async (lookupTenantId: string) =>
      lookupTenantId === tenantId ? [ruleRow()] : []
    )

    const counts = await worker.processAutomationEvent(eventRow())

    expect(repository.listRules).toHaveBeenCalledWith(tenantId)
    expect(counts.succeeded).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        ruleId: 'arl_1',
        eventId: 'aev_1',
        status: 'succeeded',
      })
    )
    expect(automationService.createNotificationRecord).toHaveBeenCalledWith(
      tenantId,
      expect.anything()
    )
  })
})

describe('automation actions', () => {
  async function runAction(action: Record<string, unknown>) {
    repository.listRules.mockResolvedValue([
      ruleRow({ conditions: [], actions: [action] }),
    ])
    return worker.processAutomationEvent(eventRow())
  }

  it('sets fields through the issues service as the automation actor', async () => {
    const counts = await runAction({
      type: 'set-field',
      fieldKey: 'title',
      value: 'Renamed by automation',
    })

    expect(counts.succeeded).toBe(1)
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { title: 'Renamed by automation' },
      expect.objectContaining({
        automationRuleId: 'arl_1',
        causationDepth: 1,
      })
    )
  })

  it('routes an Issue to another Team and sets priority', async () => {
    expect(
      (
        await runAction({
          type: 'set-field',
          fieldKey: 'team',
          value: 'team_2',
        })
      ).succeeded
    ).toBe(1)
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { teamId: 'team_2' },
      expect.objectContaining({ automationRuleId: 'arl_1' })
    )
    await runAction({
      type: 'set-field',
      fieldKey: 'priority',
      value: 'urgent',
    })
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { priority: 'urgent' },
      expect.anything()
    )
  })

  it('rejects unknown field keys', async () => {
    const counts = await runAction({
      type: 'set-field',
      fieldKey: 'nope',
      value: 'x',
    })

    expect(counts.failed).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorCode: 'automation/unknown-field',
      })
    )
  })

  it('rejects set-field on non-work-item subjects', async () => {
    subjects.buildSubjectSnapshot.mockResolvedValue({
      snapshot: subject({
        subjectType: 'goal',
        subjectId: 'ms_1',
        values: {},
      }),
      error: null,
    })
    repository.listRules.mockResolvedValue([
      ruleRow({
        trigger: 'goal.completed',
        conditions: [],
        actions: [{ type: 'set-field', fieldKey: 'title', value: 'x' }],
      }),
    ])

    const counts = await worker.processAutomationEvent(
      eventRow({
        type: 'goal.completed',
        subjectType: 'goal',
        subjectId: 'ms_1',
      })
    )

    expect(counts.failed).toBe(1)
    expect(issues.update).not.toHaveBeenCalled()
  })

  it('assigns through the issues service', async () => {
    const counts = await runAction({ type: 'assign', userId: 'user_2' })

    expect(counts.succeeded).toBe(1)
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { assigneeUserId: 'user_2' },
      expect.objectContaining({ automationRuleId: 'arl_1' })
    )
  })

  it('adds labels by name', async () => {
    const counts = await runAction({ type: 'add-label', label: 'Urgent' })

    expect(counts.succeeded).toBe(1)
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { labelIds: ['lbl_1', 'lbl_2'] },
      expect.anything()
    )
  })

  it('removes labels', async () => {
    const counts = await runAction({ type: 'remove-label', label: 'lbl_1' })

    expect(counts.succeeded).toBe(1)
    expect(issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      { labelIds: [] },
      expect.anything()
    )
  })

  it('fails unknown labels without touching the issue', async () => {
    const counts = await runAction({ type: 'add-label', label: 'Missing' })

    expect(counts.failed).toBe(1)
    expect(issues.update).not.toHaveBeenCalled()
  })

  it('creates reminders for the subject as the automation actor', async () => {
    const counts = await runAction({
      type: 'create-reminder',
      offsetMinutesBeforeDue: 60,
    })

    expect(counts.succeeded).toBe(1)
    expect(calendar.createReminder).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        issueId: 'iss_1',
        offsetMinutesBeforeDue: 60,
        createdBy: 'automation:arl_1',
      })
    )
  })

  it('signs webhook calls without ever logging the secret', async () => {
    repository.listRules.mockResolvedValue([
      ruleRow({
        conditions: [],
        actions: [
          { type: 'call-webhook', url: 'https://hooks.example.test/x' },
        ],
        webhookSecret: {
          ciphertext: 'sealed',
          keyId: null,
          provider: 'local_aesgcm',
        },
      }),
    ])

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.succeeded).toBe(1)
    expect(secureField.unsealWebhookSecret).toHaveBeenCalledWith(
      tenantId,
      'arl_1',
      expect.objectContaining({ ciphertext: 'sealed' })
    )
    expect(webhook.postWebhook).toHaveBeenCalledWith(
      'https://hooks.example.test/x',
      'plain-secret',
      expect.objectContaining({ ruleId: 'arl_1', eventId: 'aev_1' })
    )
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'succeeded', responseCode: 200 })
    )
  })

  it('fails webhooks without a configured secret', async () => {
    const counts = await runAction({
      type: 'call-webhook',
      url: 'https://hooks.example.test/x',
    })

    expect(counts.failed).toBe(1)
    expect(webhook.postWebhook).not.toHaveBeenCalled()
  })

  it('fails webhooks with error responses', async () => {
    webhook.postWebhook.mockResolvedValue({ status: 500, durationMs: 5 })
    repository.listRules.mockResolvedValue([
      ruleRow({
        conditions: [],
        actions: [
          { type: 'call-webhook', url: 'https://hooks.example.test/x' },
        ],
        webhookSecret: {
          ciphertext: 'sealed',
          keyId: null,
          provider: 'local_aesgcm',
        },
      }),
    ])

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.failed).toBe(1)
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        errorCode: 'automation/webhook-failed',
      })
    )
  })

  it('creates sub-items under the subject issue', async () => {
    const counts = await runAction({
      type: 'create-sub-item',
      title: 'Follow-up',
    })

    expect(counts.succeeded).toBe(1)
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        projectId: 'prj_1',
        title: 'Follow-up',
        parentIssueId: 'iss_1',
      }),
      expect.objectContaining({ automationRuleId: 'arl_1', causationDepth: 1 })
    )
  })
})

describe('date-offset dispatch', () => {
  const dateOffset = { field: 'issue.dueDate', days: -3 }
  const payload = {
    organizationId: 'org_1',
    projectId: 'prj_1',
    teamId: null,
    ruleId: 'arl_1',
    ruleUpdatedAt: 1,
    dateOffset,
    anchor: 300000,
    scheduledAt: 300000 - 3 * 86400,
  }
  const event = () => eventRow({ type: 'date-offset', payload })
  const rule = (id: string) =>
    ruleRow({
      id,
      projectId: 'prj_1',
      updatedAt: 1n,
      trigger: 'date-offset',
      dateOffset,
      actions: [{ type: 'notify', userId: 'usr_target', title: 'Due soon' }],
    })

  it('runs only the targeted live rule and keys a notification for retries', async () => {
    dates.scheduledAnchorIsCurrent.mockResolvedValue(true)
    repository.listRules.mockResolvedValue([rule('arl_other'), rule('arl_1')])
    const result = await worker.processAutomationEvent(event())
    expect(result.succeeded).toBe(1)
    expect(automationService.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(automationService.createNotificationRecord).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ dedupeKey: 'aev_1:arl_1:0:usr_target' })
    )
  })

  it('drops a stale anchor or configuration before any action or webhook fanout', async () => {
    dates.scheduledAnchorIsCurrent.mockResolvedValue(false)
    repository.listRules.mockResolvedValue([rule('arl_1')])
    repository.claimEvents.mockResolvedValue([event()])
    expect((await worker.drainAutomation()).succeeded).toBe(0)
    expect(platformWebhooks.enqueueWebhookDeliveries).not.toHaveBeenCalled()
    expect(automationService.createNotificationRecord).not.toHaveBeenCalled()
    repository.listRules.mockResolvedValue([
      { ...rule('arl_1'), updatedAt: 2n },
    ])
    dates.scheduledAnchorIsCurrent.mockClear()
    expect((await worker.processAutomationEvent(event())).succeeded).toBe(0)
    expect(dates.scheduledAnchorIsCurrent).not.toHaveBeenCalled()
  })
})

describe('drainAutomation', () => {
  it('sweeps, claims a bounded batch, and returns counts', async () => {
    repository.claimEvents.mockResolvedValue([
      eventRow(),
      eventRow({ id: 'aev_2' }),
    ])

    const result = await worker.drainAutomation(25, 1000)

    expect(repository.claimEvents).toHaveBeenCalledWith(25, expect.any(BigInt))
    expect(automationService.sweepAutomationEvents).toHaveBeenCalledWith(1000)
    expect(result).toMatchObject({
      claimed: 2,
      processedEvents: 2,
      succeeded: 2,
      swept: { tenants: 1, dueApproaching: 2, budgetThreshold: 0 },
    })
  })

  it('keeps workflow-only button and property events out of wildcard webhooks', async () => {
    repository.claimEvents.mockResolvedValue([
      eventRow({
        id: 'button',
        type: 'custom-record.button-pressed',
        subjectType: 'custom-record',
        payload: { roleKeys: ['internal-role'], ruleId: 'arl_1' },
      }),
      eventRow({
        id: 'property',
        type: 'custom-record.property-changed',
        subjectType: 'custom-record',
        payload: { changedProperties: ['cf:restricted-field'] },
      }),
    ])
    const result = await worker.drainAutomation(25, 1000)
    expect(result).toMatchObject({ claimed: 2, processedEvents: 2 })
    expect(platformWebhooks.enqueueWebhookDeliveries).not.toHaveBeenCalled()
  })

  it('fans claimed outbox events out to webhook endpoints in the same drain', async () => {
    repository.claimEvents.mockResolvedValue([
      eventRow(),
      eventRow({ id: 'aev_2' }),
    ])
    platformWebhooks.drainWebhookDeliveries.mockResolvedValueOnce({
      claimed: 2,
      delivered: 2,
      scheduled: 0,
      failed: 0,
      disabled: 0,
    })

    const result = await worker.drainAutomation(25, 1000)

    expect(platformWebhooks.enqueueWebhookDeliveries).toHaveBeenCalledWith({
      id: 'aev_1',
      tenantId,
      type: 'work-item.state-changed',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      payload: { organizationId: 'org_1', projectId: 'prj_1' },
      createdAt: 1000,
    })
    expect(platformWebhooks.enqueueWebhookDeliveries).toHaveBeenCalledWith({
      id: 'aev_2',
      tenantId,
      type: 'work-item.state-changed',
      subjectType: 'work-item',
      subjectId: 'iss_1',
      payload: { organizationId: 'org_1', projectId: 'prj_1' },
      createdAt: 1000,
    })
    expect(platformWebhooks.drainWebhookDeliveries).toHaveBeenCalled()
    expect(result.webhooks).toMatchObject({ claimed: 2, delivered: 2 })
  })
})

describe('create event actions', () => {
  const createEvent = {
    type: 'create-event',
    title: 'Release review',
    startsAt: 2000,
  }
  const author = {
    membershipId: 'mem_1',
    userId: 'usr_author',
    organizationRole: 'member',
    status: 'active',
    memberType: 'member',
    projectsAccess: true,
    permissions: ['projects.view', 'projects.edit'],
  }

  function arrange(
    rule: Record<string, unknown> = {},
    actions: Record<string, unknown>[] = [createEvent]
  ) {
    repository.listRules.mockResolvedValue([
      ruleRow({
        conditions: [],
        savedByUserId: 'usr_author',
        actions,
        ...rule,
      }),
    ])
  }

  beforeEach(() => {
    identity.organizationModules.mockResolvedValue(['calendar'])
    identity.loadCoreTeamPeople.mockResolvedValue([author])
    db.project.findFirst.mockResolvedValue({
      id: 'prj_1',
      tenantId,
      visibility: 'organization',
    })
    db.projectMember.findMany.mockResolvedValue([])
    db.projectTeam.findMany.mockResolvedValue([])
  })

  it('calculates the offset from each execution time', async () => {
    arrange({}, [{ type: 'create-event', title: 'Review', daysFromNow: 2 }])
    const clock = vi.spyOn(Date, 'now')
    try {
      for (const now of [1700000000, 1700100000]) {
        clock.mockReturnValue(now * 1000)
        await worker.processAutomationEvent(eventRow())
        expect(calendar.createEvent).toHaveBeenLastCalledWith(
          'org_1',
          expect.objectContaining({ startsAt: now + 2 * 86400 }),
          'usr_author'
        )
      }
    } finally {
      clock.mockRestore()
    }
  })

  it('creates the event as the person who last saved the rule', async () => {
    arrange()

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.succeeded).toBe(1)
    expect(calendar.createEvent).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        projectId: 'prj_1',
        title: 'Release review',
        startsAt: 2000,
      }),
      'usr_author'
    )
  })

  it.each([
    [
      'has no saved author',
      'automation/rule-author-missing',
      () => {
        arrange({ savedByUserId: null })
      },
    ],
    [
      'has an author who left',
      'automation/rule-author-not-allowed',
      () => {
        arrange()
        identity.loadCoreTeamPeople.mockResolvedValue([])
      },
    ],
    [
      'has an inactive author',
      'automation/rule-author-not-allowed',
      () => {
        arrange()
        identity.loadCoreTeamPeople.mockResolvedValue([
          { ...author, status: 'inactive' },
        ])
      },
    ],
    [
      'has an author without projects.edit',
      'automation/rule-author-not-allowed',
      () => {
        arrange()
        identity.loadCoreTeamPeople.mockResolvedValue([
          { ...author, permissions: ['projects.view'] },
        ])
      },
    ],
    [
      'has an author who lost the project',
      'automation/rule-author-not-allowed',
      () => {
        arrange()
        db.project.findFirst.mockResolvedValue({
          id: 'prj_1',
          tenantId,
          visibility: 'private',
        })
      },
    ],
    [
      'runs with the calendar off',
      'automation/calendar-off',
      () => {
        arrange()
        identity.organizationModules.mockResolvedValue([])
      },
    ],
  ])('creates nothing when the rule %s', async (_case, errorCode, setup) => {
    setup()

    const counts = await worker.processAutomationEvent(eventRow())

    expect(counts.failed).toBe(1)
    expect(calendar.createEvent).not.toHaveBeenCalled()
    expect(repository.recordRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', errorCode })
    )
  })

  it('runs the other actions of a refused rule once, without retrying', async () => {
    arrange({ savedByUserId: null }, [
      createEvent,
      { type: 'notify', userId: 'user_9', title: 'Shipped' },
    ])

    await worker.processAutomationEvent(eventRow())
    repository.findRun.mockResolvedValue({
      status: 'failed',
      errorCode: 'automation/rule-author-missing',
    })
    await worker.processAutomationEvent(eventRow())

    expect(automationService.createNotificationRecord).toHaveBeenCalledTimes(1)
    expect(repository.recordEventAttempt).not.toHaveBeenCalled()
  })

  it('retries, and creates nothing, when the directory cannot be read', async () => {
    arrange()
    identity.loadCoreTeamPeople.mockRejectedValue(new Error('unavailable'))

    await worker.processAutomationEvent(eventRow())

    expect(calendar.createEvent).not.toHaveBeenCalled()
    expect(repository.recordEventAttempt).toHaveBeenCalledTimes(1)
  })
})
