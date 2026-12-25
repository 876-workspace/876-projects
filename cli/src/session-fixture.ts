import type { AgentSessionStatus } from '@876/projects'

/** For tests: a complete status answer of the session read. */
export function sessionStatusFixture(
  overrides: Partial<AgentSessionStatus> = {}
): AgentSessionStatus {
  return {
    object: 'agent_session_status',
    id: 'agex_1',
    runId: 'run_1',
    parentId: null,
    projectId: 'prj_1',
    briefId: null,
    nativeRef: null,
    identity: {
      harness: { value: 'codex', source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: 'model-a', source: 'reported' },
      reasoningEffort: { value: null, source: null },
      role: 'worker',
      typeName: null,
    },
    state: 'active',
    executionStatus: 'running',
    processStatus: 'running',
    processAuthority: null,
    runtime: null,
    outcome: null,
    endReason: null,
    stage: 'implementing',
    currentTask: null,
    quotaWait: null,
    lastActivityAt: '2026-12-23T11:00:00.000Z',
    endedAt: null,
    revision: 'rev_1',
    ...overrides,
  }
}
