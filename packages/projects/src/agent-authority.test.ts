import { describe, expect, it } from 'vitest'

import {
  AGENT_CAPABILITIES,
  authorizeCapability,
  executionFunctionRoleToAuthority,
  MCP_TOOL_CAPABILITIES,
  mcpProfileToAuthorityRole,
  ROLE_CAPABILITIES,
} from './agent-authority'

describe('ROLE_CAPABILITIES', () => {
  it('gives the orchestrator every capability', () => {
    expect([...ROLE_CAPABILITIES.orchestrator].sort()).toEqual(
      [...AGENT_CAPABILITIES].sort()
    )
  })

  it('gives the worker delegated-execution capabilities only', () => {
    const worker = ROLE_CAPABILITIES.worker
    for (const capability of [
      'run.read',
      'issue.read',
      'session.start',
      'issue.progress.write',
      'issue.comment.write',
      'execution.self.write',
      'delivery.self.create',
      'evidence.create',
      'followup.propose',
    ] as const) {
      expect(worker).toContain(capability)
    }
    for (const capability of [
      'issue.create',
      'issue.update',
      'issue.transition',
      'run.create',
      'run.complete',
      'execution.create',
      'execution.manage',
      'phase.manage',
      'policy.manage',
      'delivery.review',
      'followup.create',
    ] as const) {
      expect(worker).not.toContain(capability)
    }
  })

  it('keeps the reader read-only', () => {
    expect(ROLE_CAPABILITIES.reader).toEqual([
      'projects.read',
      'run.read',
      'issue.read',
      'execution.self.read',
    ])
  })
})

describe('role mappings', () => {
  it('maps only the orchestrator function to orchestrator authority', () => {
    expect(executionFunctionRoleToAuthority('orchestrator')).toBe(
      'orchestrator'
    )
    for (const role of [
      'planner',
      'implementer',
      'reviewer',
      'researcher',
      'verifier',
    ] as const) {
      expect(executionFunctionRoleToAuthority(role)).toBe('worker')
    }
  })

  it('maps MCP profiles to authority roles and fails closed', () => {
    expect(mcpProfileToAuthorityRole('full')).toBe('orchestrator')
    expect(mcpProfileToAuthorityRole('orchestrator')).toBe('orchestrator')
    expect(mcpProfileToAuthorityRole(undefined)).toBe('orchestrator')
    expect(mcpProfileToAuthorityRole('worker')).toBe('worker')
    expect(mcpProfileToAuthorityRole('reader')).toBe('reader')
    expect(mcpProfileToAuthorityRole('unknown-profile')).toBe('reader')
  })
})

describe('authorizeCapability', () => {
  it('allows held capabilities without a scope', () => {
    expect(
      authorizeCapability({ role: 'worker', capability: 'evidence.create' })
    ).toEqual({ allowed: true })
  })

  it('denies structural capabilities to workers with an auditable reason', () => {
    expect(
      authorizeCapability({ role: 'worker', capability: 'run.complete' })
    ).toEqual({
      allowed: false,
      reason: "role 'worker' lacks capability 'run.complete'",
    })
  })

  it('denies other-execution access inside a bound scope', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'execution.self.write',
        scope: { executionId: 'exec_own' },
        resource: { executionId: 'exec_other' },
      })
    ).toEqual({ allowed: false, reason: expect.stringContaining('scope') })
  })

  it('allows own-execution access inside a bound scope', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'execution.self.write',
        scope: { executionId: 'exec_own' },
        resource: { executionId: 'exec_own' },
      })
    ).toEqual({ allowed: true })
  })

  it('denies cross-run and cross-issue access inside a bound scope', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.progress.write',
        scope: { runId: 'run_a', issueIds: ['PROJ-1'] },
        resource: { runId: 'run_b' },
      }).allowed
    ).toBe(false)
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.progress.write',
        scope: { runId: 'run_a', issueIds: ['PROJ-1'] },
        resource: { runId: 'run_a', issueId: 'PROJ-2' },
      }).allowed
    ).toBe(false)
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.progress.write',
        scope: { runId: 'run_a', issueIds: ['PROJ-1'] },
        resource: { runId: 'run_a', issueId: 'PROJ-1' },
      })
    ).toEqual({ allowed: true })
  })

  it('stays permissive when no scope bindings are known', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'execution.self.write',
        resource: { executionId: 'exec_other' },
      })
    ).toEqual({ allowed: true })
  })
})

describe('MCP_TOOL_CAPABILITIES', () => {
  it('maps enforced worker tools to worker-held capabilities', () => {
    for (const tool of [
      'issue_comment',
      'capture_create',
      'implementation_steps_update',
      'verification_check_create',
      'agent_execution_update',
      'agent_execution_report_submit',
      'wiki_page_update',
      'software_entity_upsert',
      'development_reconcile',
    ]) {
      const capability = MCP_TOOL_CAPABILITIES[tool]
      expect(capability).toBeDefined()
      expect(ROLE_CAPABILITIES.worker).toContain(capability)
    }
  })

  it('maps structural tools to orchestrator-only capabilities', () => {
    // agent_execution_create stays scope-only until Milestone 2 introduces
    // grant-scoped worker delegation; the matrix already reserves
    // execution.create for the orchestrator as the target policy.
    for (const tool of [
      'issue_create',
      'issue_update',
      'implementation_runs_create',
      'implementation_runs_complete',
      'development_policy_update',
    ]) {
      const capability = MCP_TOOL_CAPABILITIES[tool]
      expect(capability).toBeDefined()
      expect(ROLE_CAPABILITIES.worker).not.toContain(capability)
      expect(ROLE_CAPABILITIES.orchestrator).toContain(capability)
    }
  })
})
