import { describe, expect, it } from 'vitest'

import {
  AGENT_CAPABILITIES,
  authorizeCapability,
  executionFunctionRoleToAuthority,
  isPathWithinBriefScope,
  mcpProfileToAuthorityRole,
  ROLE_CAPABILITIES,
} from './agent-authority.js'

describe('explicit capabilities', () => {
  it('allows a worker to use a capability explicitly granted by the issuer', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.update',
        capabilities: ['issue.update'],
      })
    ).toEqual({ allowed: true })
  })

  it('honors a narrowed orchestrator grant', () => {
    expect(
      authorizeCapability({
        role: 'orchestrator',
        capability: 'goal.manage',
        capabilities: ['issue.update'],
      })
    ).toEqual({
      allowed: false,
      reason: "role 'orchestrator' lacks capability 'goal.manage'",
    })
  })
})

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
      'software.read',
      'documentation.read',
      'session.start',
      'issue.progress.write',
      'issue.comment.write',
      'execution.self.write',
      'execution.delegate',
      'delivery.self.create',
      'decision.propose',
      'verification.self.create',
      'verification.self.update',
      'development_link.create.assigned',
      'run.reconcile.self',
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
      'goal.manage',
      'policy.manage',
      'work.prepare',
      'delivery.review',
      'followup.create',
      'decision.manage',
      'verification.manage',
      'documentation.manage',
      'software.manage',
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
      'software.read',
      'documentation.read',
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
    expect(mcpProfileToAuthorityRole('minimal')).toBe('worker')
    expect(mcpProfileToAuthorityRole('reader')).toBe('reader')
    expect(mcpProfileToAuthorityRole('unknown-profile')).toBe('reader')
  })
})

describe('authorizeCapability', () => {
  it('allows held capabilities for unscoped operations', () => {
    expect(
      authorizeCapability({ role: 'worker', capability: 'followup.propose' })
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

  it('denies scoped operations when no grant is known', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'execution.self.write',
        resource: { executionId: 'exec_other' },
      })
    ).toEqual({ allowed: false, reason: expect.stringContaining('grant') })
  })

  it('denies when the grant lacks the resource dimension', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.comment.write',
        scope: { runId: 'run_a' },
        resource: { issueId: 'PROJ-1' },
      }).allowed
    ).toBe(false)
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.progress.write',
        scope: { issueIds: ['PROJ-1'] },
        resource: { runId: 'run_a' },
      }).allowed
    ).toBe(false)
  })

  it('treats an empty issue grant as no issues authorized', () => {
    expect(
      authorizeCapability({
        role: 'worker',
        capability: 'issue.comment.write',
        scope: { runId: 'run_a', issueIds: [] },
        resource: { runId: 'run_a', issueId: 'PROJ-1' },
      }).allowed
    ).toBe(false)
  })

  it('keeps the orchestrator unrestricted once it holds the capability', () => {
    expect(
      authorizeCapability({
        role: 'orchestrator',
        capability: 'run.update',
        resource: { runId: 'run_any' },
      })
    ).toEqual({ allowed: true })
  })
})

describe('isPathWithinBriefScope', () => {
  it('enforces scopePaths, forbiddenPaths, globs and traversal rejection', () => {
    expect(
      isPathWithinBriefScope('apps/api/src/modules/docs/docs.units.ts', {
        scopePaths: ['apps/api/src/modules/docs/**'],
        forbiddenPaths: ['apps/api/src/modules/docs/secret.ts'],
      })
    ).toBe(true)
    expect(
      isPathWithinBriefScope('apps/api/src/modules/docs/secret.ts', {
        scopePaths: ['apps/api/src/modules/docs/**'],
        forbiddenPaths: ['apps/api/src/modules/docs/secret.ts'],
      })
    ).toBe(false)
    expect(
      isPathWithinBriefScope('apps/api/src/modules/billing/invoices.ts', {
        scopePaths: ['apps/api/src/modules/docs'],
      })
    ).toBe(false)
    expect(
      isPathWithinBriefScope('apps/api/src/modules/docs/docs.units.ts', {
        scopePaths: ['apps/api/**/*.ts'],
      })
    ).toBe(true)
    expect(
      isPathWithinBriefScope('apps/api/src/modules/docs/README.md', {
        scopePaths: ['apps/api/**/*.ts'],
      })
    ).toBe(false)
    expect(
      isPathWithinBriefScope('../outside/file.ts', {
        scopePaths: ['apps/api/**'],
      })
    ).toBe(false)
    expect(
      isPathWithinBriefScope('apps/api/src/any.ts', {
        scopePaths: [],
        forbiddenPaths: ['apps/api/src/secret'],
      })
    ).toBe(false)
    expect(
      isPathWithinBriefScope('apps/api/src/secret/key.ts', {
        scopePaths: [],
        forbiddenPaths: ['apps/api/src/secret'],
      })
    ).toBe(false)
  })
})
