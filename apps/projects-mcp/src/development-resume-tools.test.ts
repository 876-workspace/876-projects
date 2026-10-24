import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  DevelopmentResumeResult,
  Execution,
} from '@876/projects/contracts'
import { config, createClient, textOf } from './handlers.test-fixtures'
import { handleDevelopmentResume } from './development-resume-tools'
import { attachNativePresence } from './capture/native-companion'

vi.mock('./capture/native-companion', () => ({
  attachNativePresence: vi.fn(async () => 'attached'),
}))
const { client } = createClient()
const nativeId = '01a154c2-e413-7ae0-8d14-148f01c80d2f'
function envelope(
  status: 'ready' | 'runtime-repair-required'
): DevelopmentResumeResult {
  return {
    object: 'projects.development-resume',
    status,
    code: status === 'ready' ? null : 'projects/resume-presence-degraded',
    blocking: status !== 'ready',
    retryable: false,
    nextAction: status === 'ready' ? 'inspect_repository' : 'runtime_repair',
    candidates: [],
    assignment: null,
    runtime: {
      authoritative: true,
      harnessSessionId: 'hses_1',
      executionId: 'agex_1',
      executionStatus: 'running',
      reusedExecution: false,
      predecessorExecutionId: 'agex_old',
      admission: 'admitted',
      presence: status === 'ready' ? 'live' : 'offline',
      observedAt: 1,
    },
    contextVersion: 'version',
    contextCompleteness: 'complete',
    delta: false,
    unchanged: [],
    implementationContext: {},
    warnings: [],
    doNotRepeat: [],
  }
}
const execution: Execution = {
  object: 'projects.execution',
  id: 'agex_1',
  tenantId: 'tenant',
  runId: 'run',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  delegationDepth: 0,
  harnessSessionId: 'hses_1',
  sourceRef: null,
  modelProviderKey: null,
  gatewayProviderKey: null,
  role: 'implementer',
  harnessKey: 'codex',
  harnessVersion: null,
  routeKey: null,
  rawProfile: null,
  modelKey: null,
  rawModelIdentifier: null,
  reasoningEffort: null,
  rawReasoningEffort: null,
  modelName: null,
  harnessName: null,
  modelIconKey: null,
  harnessIconKey: null,
  attributionResolution: 'unknown',
  status: 'running',
  startedAt: 1,
  finishedAt: null,
  exitCode: null,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: null,
  reportResult: null,
  accepted: false,
  acceptedAt: null,
  acceptedByExecutionId: null,
  acceptedByUserId: null,
  createdAt: 1,
  updatedAt: 1,
}
beforeEach(() => {
  vi.stubEnv('CODEX_THREAD_ID', nativeId)
  vi.restoreAllMocks()
  vi.mocked(attachNativePresence).mockClear()
})
afterEach(() => vi.unstubAllEnvs())

it('returns a ready envelope without any extra resource lookup', async () => {
  const resume = vi
    .spyOn(client.delivery, 'resume')
    .mockResolvedValue({ data: envelope('ready'), error: null })
  const retrieve = vi.spyOn(client.delivery.executions, 'retrieve')
  const result = await handleDevelopmentResume(client, config, { ref: 'TRI-2' })
  expect(textOf(result)).toContain('RESUME READY')
  expect(resume).toHaveBeenCalledTimes(1)
  expect(retrieve).not.toHaveBeenCalled()
  expect(attachNativePresence).not.toHaveBeenCalled()
})

it('finishes native observation inside the same model-visible workflow and retains takeover identity', async () => {
  const ready = envelope('ready')
  ready.runtime!.reusedExecution = true
  const resume = vi
    .spyOn(client.delivery, 'resume')
    .mockResolvedValueOnce({
      data: envelope('runtime-repair-required'),
      error: null,
    })
    .mockResolvedValueOnce({ data: ready, error: null })
  vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
    data: execution,
    error: null,
  })
  const result = await handleDevelopmentResume(client, config, { ref: 'TRI-2' })
  expect(resume).toHaveBeenCalledTimes(2)
  expect(attachNativePresence).toHaveBeenCalledWith(client, config, execution, {
    waitForObservation: true,
  })
  expect(result.structuredContent).toMatchObject({
    status: 'ready',
    runtime: { reusedExecution: false, predecessorExecutionId: 'agex_old' },
  })
})

it('rejects copied native identity before any server mutation', async () => {
  const resume = vi.spyOn(client.delivery, 'resume')
  const result = await handleDevelopmentResume(client, config, {
    ref: 'TRI-2',
    nativeSession: { harness: 'codex', sessionId: 'another-runtime' },
  })
  expect(result.isError).toBe(true)
  expect(resume).not.toHaveBeenCalled()
})

it('keeps concrete observer failure blocking instead of fabricating readiness', async () => {
  vi.spyOn(client.delivery, 'resume').mockResolvedValue({
    data: envelope('runtime-repair-required'),
    error: null,
  })
  vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
    data: execution,
    error: null,
  })
  const result = await handleDevelopmentResume(client, config, { ref: 'TRI-2' })
  expect(result.structuredContent).toMatchObject({
    blocking: true,
    nextAction: 'runtime_repair',
  })
})

it('returns only a docs count when resuming an assigned project', async () => {
  const ready = envelope('ready')
  ready.assignment = {
    project: { id: 'prj_1', name: 'Project' },
  } as NonNullable<DevelopmentResumeResult['assignment']>
  vi.spyOn(client.delivery, 'resume').mockResolvedValue({
    data: ready,
    error: null,
  })
  vi.spyOn(client.docs, 'areaContext').mockResolvedValue({
    data: {
      object: 'projects.docs-area-context',
      topic: 'Project',
      entities: [],
      pages: [{ bodyMarkdown: 'do not inject' }] as never,
      warnings: [],
    },
    error: null,
  })
  const result = await handleDevelopmentResume(client, config, { ref: 'TRI-2' })
  expect(result.structuredContent).toMatchObject({
    docs: 'docs: 1 units cover these paths, 0 missing',
  })
  expect(JSON.stringify(result.structuredContent)).not.toContain(
    'do not inject'
  )
})
