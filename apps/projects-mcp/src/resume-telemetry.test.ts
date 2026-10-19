import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { developmentResumeResultSchema } from '@876/projects/contracts'
import { observeResumeRead, observeResumeTool } from './resume-telemetry'

beforeEach(() => vi.stubEnv('CODEX_THREAD_ID', `telemetry-${Math.random()}`))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})
function ready() {
  const section = {
    authoritative: true,
    included: true,
    truncated: false,
    count: 0,
    returned: 0,
    continuationCursor: null,
    data: null,
  }
  return developmentResumeResultSchema.parse({
    object: 'projects.development-resume',
    status: 'ready',
    code: null,
    blocking: false,
    retryable: false,
    nextAction: 'inspect_repository',
    candidates: [],
    assignment: {
      project: { id: 'prj_1', key: 'TRI', name: 'Projects' },
      run: {
        id: 'run_1',
        issueId: 'iss_1',
        number: 1,
        status: 'implementing',
        strategy: 'direct',
        baseBranch: 'main',
        workingBranch: 'work',
        planId: 'plan_1',
        planRevisionId: 'revision_1',
      },
    },
    runtime: {
      authoritative: true,
      harnessSessionId: 'hses_1',
      executionId: 'agex_1',
      executionStatus: 'running',
      reusedExecution: true,
      predecessorExecutionId: null,
      admission: 'admitted',
      presence: 'live',
      observedAt: 1,
    },
    contextVersion: 'version_1',
    contextCompleteness: 'complete',
    delta: false,
    unchanged: [],
    implementationContext: {
      issue: {
        ...section,
        data: {
          id: 'iss_1',
          identifier: 'TRI-2',
          title: 'Resume',
          description: 'spec',
          priority: 'high',
          status: 'started',
          blocked: false,
        },
      },
      plan: section,
    },
    warnings: [],
    doNotRepeat: [],
  })
}

it('measures actual Projects calls before the first successful resume', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  observeResumeTool('issue_brief', 'read')
  observeResumeTool('development_resume', 'write')
  observeResumeTool('development_resume', 'write', ready())
  const events = log.mock.calls.map(([line]) => JSON.parse(String(line)))
  expect(events).toContainEqual(
    expect.objectContaining({
      metric: 'projects.mcp.resume_startup_calls',
      calls: 2,
    })
  )
  expect(events).toContainEqual(
    expect.objectContaining({ metric: 'resume.reused_execution' })
  )
})

it('flags only same-assignment authoritative reads and clears on an intervening mutation', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  observeResumeTool('development_resume', 'write')
  observeResumeTool('development_resume', 'write', ready())
  log.mockClear()
  observeResumeRead('issue_plan_get', { issue: 'TRI-99' })
  expect(log).not.toHaveBeenCalled()
  observeResumeRead('issue_plan_get', { issue: 'TRI-2' })
  expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({
    metric: 'projects.mcp.redundant_resume_read',
    run: 'run_1',
    execution: 'agex_1',
  })
  log.mockClear()
  observeResumeTool('issue_plan_upsert', 'write')
  observeResumeRead('issue_plan_get', { issue: 'TRI-2' })
  expect(log).not.toHaveBeenCalled()
})

it('allows necessary reads of truncated context without a redundant-read warning', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const context = ready()
  context.implementationContext.plan!.truncated = true
  observeResumeTool('development_resume', 'write', context)
  log.mockClear()
  observeResumeRead('issue_plan_get', { runId: 'run_1' })
  expect(log).not.toHaveBeenCalled()
})
