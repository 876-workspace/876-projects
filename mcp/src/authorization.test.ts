import { describe, expect, it } from 'vitest'

import {
  CALLER_EXECUTION_ENV,
  loadGrantScope,
  requireExecutionWrite,
  requireReadCapability,
  requireWriteCapability,
  WORKER_ISSUES_ENV,
  WORKER_PROJECT_ENV,
  WORKER_RUN_ENV,
} from './authorization.js'
import type { Config } from './config.js'

function config(overrides: Partial<Config> = {}): Config {
  return {
    apiUrl: 'https://projects.example',
    secretKey: 'test-secret',
    organizationId: 'org_test',
    ...overrides,
  }
}

function workerEnv(overrides: Record<string, string> = {}) {
  return {
    [CALLER_EXECUTION_ENV]: 'exec_own',
    [WORKER_PROJECT_ENV]: 'prj_own',
    [WORKER_RUN_ENV]: 'run_own',
    [WORKER_ISSUES_ENV]: 'iss_own,PROJ-1',
    ...overrides,
  }
}

function principalConfig(
  overrides: Partial<Config> = {},
  principal: Config['principal'] = {
    role: 'worker',
    grant: {
      projectId: 'prj_own',
      runId: 'run_own',
      issueIds: ['iss_own'],
      executionId: 'exec_own',
    },
    capabilities: null,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  }
): Config {
  return config({ profile: 'full', ...overrides, principal })
}

describe('requireWriteCapability', () => {
  it('denies unscoped callers before evaluating the matrix', () => {
    const result = requireWriteCapability(
      config({ scopes: ['projects:read'] }),
      'issue.comment.write',
      { issueId: 'iss_own' },
      workerEnv()
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/insufficient-scope')
  })

  it('allows orchestrator capabilities on the full profile', () => {
    expect(
      requireWriteCapability(config({ profile: 'full' }), 'run.complete')
    ).toBeNull()
    expect(requireWriteCapability(config(), 'issue.create')).toBeNull()
  })

  it('denies structural capabilities on the worker profile', () => {
    for (const capability of [
      'run.complete',
      'run.create',
      'issue.create',
      'issue.update',
      'goal.manage',
      'policy.manage',
      'execution.create',
      'documentation.manage',
      'software.manage',
      'decision.manage',
      'verification.manage',
      'work.prepare',
    ] as const) {
      const result = requireWriteCapability(
        config({ profile: 'worker' }),
        capability,
        null,
        workerEnv()
      )
      expect(result).not.toBeNull()
      expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
    }
  })

  it('allows unscoped delegated capabilities on the worker profile', () => {
    for (const capability of ['followup.propose', 'session.start'] as const) {
      expect(
        requireWriteCapability(
          config({ profile: 'worker' }),
          capability,
          null,
          workerEnv()
        )
      ).toBeNull()
    }
  })

  it('denies every write on the reader profile', () => {
    expect(
      requireWriteCapability(
        config({ profile: 'reader' }),
        'issue.comment.write',
        { issueId: 'iss_own' },
        workerEnv()
      )
    ).not.toBeNull()
  })

  it('denies a missing bound resource instead of widening the grant', () => {
    const result = requireWriteCapability(
      config({ profile: 'worker' }),
      'issue.comment.write',
      null,
      workerEnv()
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/missing-resource')
  })

  it('denies scoped operations when no grant is known', () => {
    const result = requireWriteCapability(
      config({ profile: 'worker' }),
      'decision.propose',
      { runId: 'run_own' },
      {}
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/forbidden-capability')
  })

  it('allows assigned resources and denies cross-resource access', () => {
    const worker = config({ profile: 'worker' })
    expect(
      requireWriteCapability(
        worker,
        'decision.propose',
        { runId: 'run_own' },
        workerEnv()
      )
    ).toBeNull()
    expect(
      requireWriteCapability(
        worker,
        'issue.comment.write',
        { issueId: 'iss_own' },
        workerEnv()
      )
    ).toBeNull()
    expect(
      requireWriteCapability(
        worker,
        'decision.propose',
        { runId: 'run_other' },
        workerEnv()
      )
    ).not.toBeNull()
    expect(
      requireWriteCapability(
        worker,
        'issue.comment.write',
        { issueId: 'iss_other' },
        workerEnv()
      )
    ).not.toBeNull()
    expect(
      requireWriteCapability(
        worker,
        'run.reconcile.self',
        { projectId: 'prj_own', runId: 'run_own' },
        workerEnv()
      )
    ).toBeNull()
    expect(
      requireWriteCapability(
        worker,
        'run.reconcile.self',
        { projectId: 'prj_other', runId: 'run_own' },
        workerEnv()
      )
    ).not.toBeNull()
  })
})

describe('delegation principals', () => {
  it('caps a credentialed caller at worker even on the full profile', () => {
    expect(
      requireWriteCapability(
        principalConfig(),
        'issue.comment.write',
        { issueId: 'iss_own' },
        {}
      )
    ).toBeNull()
    const structural = requireWriteCapability(
      principalConfig(),
      'issue.update',
      null,
      {}
    )
    expect(structural).not.toBeNull()
    expect(JSON.stringify(structural)).toContain('auth/forbidden-capability')
  })

  it('supersedes env grant channels with verified claims', () => {
    // Env channels point elsewhere; the principal grant wins.
    const result = requireWriteCapability(
      principalConfig(),
      'decision.propose',
      { runId: 'run_own' },
      workerEnv({ [WORKER_RUN_ENV]: 'run_other' })
    )
    expect(result).toBeNull()
    const crossGrant = requireWriteCapability(
      principalConfig(),
      'decision.propose',
      { runId: 'run_other' },
      {}
    )
    expect(crossGrant).not.toBeNull()
  })

  it('enforces delegated capability subsets', () => {
    const subset = principalConfig(
      {},
      {
        role: 'worker',
        grant: {
          projectId: 'prj_own',
          runId: 'run_own',
          issueIds: ['iss_own'],
          executionId: 'exec_own',
        },
        capabilities: ['issue.comment.write'],
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      }
    )
    expect(
      requireWriteCapability(subset, 'issue.comment.write', {
        issueId: 'iss_own',
      })
    ).toBeNull()
    const outside = requireWriteCapability(subset, 'decision.propose', {
      runId: 'run_own',
    })
    expect(outside).not.toBeNull()
    expect(JSON.stringify(outside)).toContain('delegated subset')
  })

  it('denies expired credentials', () => {
    const expired = principalConfig(
      {},
      {
        role: 'worker',
        grant: { runId: 'run_own' },
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) - 10,
      }
    )
    const result = requireWriteCapability(expired, 'followup.propose', null, {})
    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/credential-expired')
  })

  it('proves execution ownership from claims without env identity', () => {
    expect(requireExecutionWrite(principalConfig(), 'exec_own', {})).toBeNull()
    const other = requireExecutionWrite(principalConfig(), 'exec_other', {})
    expect(other).not.toBeNull()
  })
})

describe('requireReadCapability', () => {
  it('checks the matrix without requiring write scope', () => {
    expect(
      requireReadCapability(
        config({ profile: 'worker', scopes: ['projects:read'] }),
        'issue.read'
      )
    ).toBeNull()
    expect(
      requireReadCapability(
        config({ profile: 'worker', scopes: ['projects:read'] }),
        'run.complete'
      )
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

  it('denies a worker without caller identity instead of assuming ownership', () => {
    const result = requireExecutionWrite(
      config({ profile: 'worker' }),
      'exec_other',
      {}
    )

    expect(result).not.toBeNull()
    expect(JSON.stringify(result)).toContain('auth/missing-caller-identity')
  })

  it('denies every execution write on the reader profile', () => {
    expect(
      requireExecutionWrite(config({ profile: 'reader' }), 'exec_own', {
        [CALLER_EXECUTION_ENV]: 'exec_own',
      })
    ).not.toBeNull()
  })
})

describe('loadGrantScope', () => {
  it('returns null when no channel carries a binding', () => {
    expect(loadGrantScope({})).toBeNull()
    expect(loadGrantScope({ [WORKER_RUN_ENV]: '  ' })).toBeNull()
  })

  it('parses the transitional worker grant channels', () => {
    expect(loadGrantScope(workerEnv())).toEqual({
      executionId: 'exec_own',
      projectId: 'prj_own',
      runId: 'run_own',
      issueIds: ['iss_own', 'PROJ-1'],
    })
  })
})
