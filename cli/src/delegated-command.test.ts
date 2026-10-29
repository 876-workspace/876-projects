import { describe, expect, it } from 'vitest'
import {
  buildWorkerAssignmentPrompt,
  buildDelegatedLaunchRequest,
  type DelegationSpec,
} from './delegation.js'
import { buildDelegatedHarnessCommand } from './harnesses/command.js'

function spec(overrides: Partial<DelegationSpec> = {}): DelegationSpec {
  return {
    taskId: 'task_1',
    briefId: 'brief_1',
    harness: 'codex',
    access: 'standard',
    ...overrides,
  }
}

describe('structured delegation commands', () => {
  it('translates Codex model, effort and trusted access', () => {
    expect(
      buildDelegatedHarnessCommand(
        spec({ model: 'gpt-5', effort: 'high', access: 'trusted' }),
        'work'
      )
    ).toEqual([
      'codex',
      'exec',
      '--model',
      'gpt-5',
      '-c',
      'model_reasoning_effort="high"',
      '--dangerously-bypass-approvals-and-sandbox',
      'work',
    ])
  })

  it('translates Claude settings', () => {
    expect(
      buildDelegatedHarnessCommand(
        spec({
          harness: 'claude',
          model: 'sonnet',
          effort: 'low',
          access: 'trusted',
        }),
        'work'
      )
    ).toEqual([
      'claude',
      '-p',
      '--model',
      'sonnet',
      '--effort',
      'low',
      '--dangerously-skip-permissions',
      'work',
    ])
  })

  it('rejects trusted access where it cannot be represented', () => {
    expect(() =>
      buildDelegatedHarnessCommand(
        spec({ harness: 'opencode', access: 'trusted' }),
        'work'
      )
    ).toThrow(expect.objectContaining({ code: 'ACCESS_MODE_UNSUPPORTED' }))
  })

  it('keeps assignment context in Projects', () => {
    expect(
      buildWorkerAssignmentPrompt({
        task: 'task_1',
        brief: 'brief_1',
        issue: 'PROJ-75',
      })
    ).toBe(
      'Work on task task_1. Read brief brief_1 with brief_context and issue PROJ-75 with issue_get (including comments).'
    )
  })

  it('builds a tracked launch from the structured assignment', () => {
    const request = buildDelegatedLaunchRequest(
      spec({ model: 'gpt-5', effort: 'high', cwd: '/work', timeoutMs: 3000 }),
      { runId: 'run_1', parentExecutionId: 'exec_1', issueId: 'PROJ-75' }
    )
    expect(request.tracked).toMatchObject({
      runId: 'run_1',
      parentExecutionId: 'exec_1',
      issueId: 'PROJ-75',
      taskId: 'task_1',
      briefId: 'brief_1',
    })
    expect(request.command).toContain('gpt-5')
    expect(request.command.at(-1)).toContain('brief_context')
    expect(request).toMatchObject({ cwd: '/work', timeoutMs: 3000 })
  })
})
