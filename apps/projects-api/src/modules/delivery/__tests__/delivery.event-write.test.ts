import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createDeliveryEvent: vi.fn(),
  touchExecutionPresence: vi.fn(),
}))

vi.mock('../delivery.event-repository.js', () => mocks)
vi.mock('../delivery.repository.js', () => mocks)

const eventWrite = await import('../delivery.event-write.js')

const timestamp = 1700000000n

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'delevt_1',
    tenantId: 'tenant_1',
    projectId: 'prj_1',
    issueId: 'iss_1',
    runId: 'imprun_1',
    subjectType: 'execution',
    subjectId: 'agex_1',
    stepId: null,
    briefId: null,
    executionId: 'agex_1',
    reportId: null,
    eventType: 'execution.started',
    actorType: 'system',
    actorUserId: null,
    actorExecutionId: null,
    metadata: null,
    occurredAt: timestamp,
    createdAt: timestamp,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createDeliveryEvent.mockImplementation(async (params) => params)
  mocks.touchExecutionPresence.mockResolvedValue(undefined)
})

describe('delivery event writer', () => {
  it('serializes BigInt timestamps to Unix seconds', () => {
    expect(eventWrite.serializeDeliveryEvent(row())).toMatchObject({
      object: 'projects.delivery-event',
      id: 'delevt_1',
      occurredAt: 1700000000,
      createdAt: 1700000000,
    })
  })

  it('records an event with a generated id', async () => {
    const result = await eventWrite.recordDeliveryEvent('tenant_1', {
      projectId: 'prj_1',
      issueId: 'iss_1',
      runId: 'imprun_1',
      subjectType: 'execution',
      subjectId: 'agex_1',
      executionId: 'agex_1',
      eventType: 'execution.created',
      actorType: 'system',
    })
    expect(result.error).toBeNull()
    expect(mocks.createDeliveryEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant_1',
        runId: 'imprun_1',
        eventType: 'execution.created',
        id: expect.stringMatching(/^delevt_/),
      })
    )
    expect(mocks.touchExecutionPresence).toHaveBeenCalledWith(
      'tenant_1',
      'agex_1',
      expect.anything()
    )
  })

  it('refreshes presence for an execution actor without adding another event', async () => {
    await eventWrite.recordDeliveryEvent('tenant_1', {
      projectId: 'prj_1',
      issueId: 'iss_1',
      runId: 'imprun_1',
      subjectType: 'task',
      subjectId: 'task_1',
      actorExecutionId: 'agex_7',
      eventType: 'task.status-changed',
      actorType: 'execution',
    })

    expect(mocks.createDeliveryEvent).toHaveBeenCalledTimes(1)
    expect(mocks.touchExecutionPresence).toHaveBeenCalledWith(
      'tenant_1',
      'agex_7',
      expect.anything()
    )
  })

  it('rejects unknown event types before writing', async () => {
    await expect(
      eventWrite.recordDeliveryEvent('tenant_1', {
        projectId: 'prj_1',
        issueId: 'iss_1',
        runId: 'imprun_1',
        subjectType: 'execution',
        subjectId: 'agex_1',
        eventType: 'execution.teleported' as 'execution.created',
        actorType: 'system',
      })
    ).rejects.toThrow()
    expect(mocks.createDeliveryEvent).not.toHaveBeenCalled()
  })

  it.each([
    [
      { acceptedByUserId: 'usr_1' },
      { actorType: 'user', actorUserId: 'usr_1', actorExecutionId: null },
    ],
    [
      { acceptedByExecutionId: 'agex_9' },
      { actorType: 'execution', actorUserId: null, actorExecutionId: 'agex_9' },
    ],
    [
      { agentExecutionId: 'agex_9' },
      { actorType: 'execution', actorUserId: null, actorExecutionId: 'agex_9' },
    ],
    [{}, { actorType: 'system', actorUserId: null, actorExecutionId: null }],
  ])('resolves the event actor (%o)', (input, actor) => {
    expect(eventWrite.resolveEventActor(input)).toEqual(actor)
  })

  it('emit swallows event-write failures so mutations stay unblocked', async () => {
    mocks.createDeliveryEvent.mockRejectedValueOnce(new Error('db down'))
    await expect(
      eventWrite.emitDeliveryEvent('tenant_1', {
        projectId: 'prj_1',
        issueId: 'iss_1',
        runId: 'imprun_1',
        subjectType: 'run',
        subjectId: 'imprun_1',
        eventType: 'run.created',
        actorType: 'system',
      })
    ).resolves.toBeUndefined()
  })
})
