import { describe, expect, it } from 'vitest'

import {
  MCP_TOOL_CAPABILITIES,
  ROLE_CAPABILITIES,
} from '@876/projects/agent-authority'

import {
  CALLER_EXECUTION_ENV,
  requireCapability,
  requireExecutionWrite,
} from './authorization'
import type { Config } from './config'
import { ORCHESTRATOR_EXTRAS, WORKER_TOOLS } from './tool-profile'

function config(overrides: Partial<Config> = {}): Config {
  return {
    apiUrl: 'https://projects.example',
    secretKey: 'test-secret',
    organizationId: 'org_test',
    ...overrides,
  }
}

describe('requireCapability', () => {
  it('denies unscoped callers before evaluating the matrix', () => {
    const result = requireCapability(
      config({ scopes: ['projects:read'] }),
      'issue.read'
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/insufficient-scope')
  })

  it('allows orchestrator capabilities on the full profile', () => {
    expect(
      requireCapability(config({ profile: 'full' }), 'run.complete')
    ).toBeNull()
    expect(requireCapability(config(), 'issue.create')).toBeNull()
  })

  it('denies structural capabilities on the worker profile', () => {
    for (const capability of [
      'run.complete',
      'run.create',
      'issue.create',
      'issue.update',
      'phase.manage',
      'policy.manage',
      'execution.create',
    ] as const) {
      const result = requireCapability(
        config({ profile: 'worker' }),
        capability
      )
      expect(result).not.toBeNull()
      expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
    }
  })

  it('allows delegated capabilities on the worker profile', () => {
    for (const capability of [
      'issue.progress.write',
      'issue.comment.write',
      'evidence.create',
      'execution.self.write',
      'followup.propose',
      'session.start',
    ] as const) {
      expect(
        requireCapability(config({ profile: 'worker' }), capability)
      ).toBeNull()
    }
  })

  it('denies every write on the reader profile', () => {
    expect(
      requireCapability(config({ profile: 'reader' }), 'evidence.create')
    ).not.toBeNull()
  })
})

describe('requireExecutionWrite', () => {
  it('lets the orchestrator touch any execution', () => {
    expect(
      requireExecutionWrite(config({ profile: 'full' }), 'exec_other', {})
    ).toBeNull()
  })

  it('lets a worker touch its own execution', () => {
    expect(
      requireExecutionWrite(config({ profile: 'worker' }), 'exec_own', {
        [CALLER_EXECUTION_ENV]: 'exec_own',
      })
    ).toBeNull()
  })

  it('denies a worker touching another execution when identity is known', () => {
    const result = requireExecutionWrite(
      config({ profile: 'worker' }),
      'exec_other',
      { [CALLER_EXECUTION_ENV]: 'exec_own' }
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
  })

  it('stays permissive when caller identity is unavailable', () => {
    expect(
      requireExecutionWrite(config({ profile: 'worker' }), 'exec_other', {})
    ).toBeNull()
  })
})

describe('profile and matrix consistency', () => {
  it('maps every mapped worker tool to a worker-held capability', () => {
    for (const tool of WORKER_TOOLS) {
      const capability = MCP_TOOL_CAPABILITIES[tool]
      if (!capability) continue
      expect(ROLE_CAPABILITIES.worker).toContain(capability)
    }
  })

  it('maps every mapped orchestrator extra to an orchestrator-held capability', () => {
    for (const tool of ORCHESTRATOR_EXTRAS) {
      const capability = MCP_TOOL_CAPABILITIES[tool]
      if (!capability) continue
      expect(ROLE_CAPABILITIES.orchestrator).toContain(capability)
    }
  })

  it('denies every mapped orchestrator-only tool to the worker profile', () => {
    for (const tool of ORCHESTRATOR_EXTRAS) {
      const capability = MCP_TOOL_CAPABILITIES[tool]
      if (!capability) continue
      expect(ROLE_CAPABILITIES.worker).not.toContain(capability)
    }
  })
})
