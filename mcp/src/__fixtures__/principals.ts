import type { Issue } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { vi } from 'vitest'

import type { Config } from '../config.js'
import { config as baseConfig, mockIssue } from '../handlers.test-fixtures.js'

/** Far enough ahead that no test run sees an expired credential. */
const EXPIRES_AT = 4_000_000_000

type Principal = NonNullable<Config['principal']>

const worker = (
  executionId: string,
  runId: string,
  issueIds: string[]
): Principal => ({
  role: 'worker',
  grant: { executionId, projectId: 'prj_1', runId, issueIds },
  capabilities: null,
  expiresAt: EXPIRES_AT,
})

/** Two Issues of one project; Worker A holds PROJ-1 and Worker B holds PROJ-2. */
export const issueA: Issue = {
  ...mockIssue,
  id: 'iss_a',
  identifier: 'PROJ-1',
  number: 1,
  title: 'Alpha public title',
}
export const issueB: Issue = {
  ...mockIssue,
  id: 'iss_b',
  identifier: 'PROJ-2',
  number: 2,
  title: 'Bravo confidential title',
  description: 'Bravo confidential description',
}

/** What the Projects API answers for an Issue key: the Issue, or not found. */
export const issueByKey = (key: string): Issue | undefined =>
  [issueA, issueB].find((issue) => issue.identifier === key || issue.id === key)

export type PrincipalName =
  'workerA' | 'workerB' | 'orchestrator' | 'agent' | 'revoked' | 'otherOrg'

/**
 * Config overrides for each principal of the security suite.
 *
 * - `workerA`: delegation token for PROJ-1, Run R1.
 * - `workerB`: delegation token for PROJ-2, Run R2.
 * - `orchestrator`: delegated orchestrator, no resource binding.
 * - `agent`: the service key with no principal (orchestrator authority).
 * - `revoked`: Worker A's token, rejected by the API from the first call on.
 * - `otherOrg`: a worker of another organization with Worker A's bindings.
 */
export const principals: Record<PrincipalName, Partial<Config>> = {
  workerA: {
    defaultUserId: 'usr_worker_a',
    principal: worker('exec_a', 'run_1', ['iss_a']),
  },
  workerB: {
    defaultUserId: 'usr_worker_b',
    principal: worker('exec_b', 'run_2', ['iss_b']),
  },
  orchestrator: {
    defaultUserId: 'usr_orchestrator',
    principal: {
      role: 'orchestrator',
      grant: { executionId: 'exec_orch', projectId: 'prj_1' },
      capabilities: null,
      expiresAt: EXPIRES_AT,
    },
  },
  agent: {},
  revoked: {
    defaultUserId: 'usr_worker_a',
    delegationToken: 'pjdt_revoked',
    principal: worker('exec_a', 'run_1', ['iss_a']),
  },
  otherOrg: {
    organizationId: 'org_other',
    defaultUserId: 'usr_other',
    principal: worker('exec_x', 'run_1', ['iss_a']),
  },
}

export const principalNames = Object.keys(principals) as PrincipalName[]

export const configFor = (name: PrincipalName): Config => ({
  ...baseConfig,
  ...principals[name],
})

/**
 * What the API answers for the fixtures: every Execution is running, and the
 * revoked token fails verification, as it does after a revocation.
 */
export function mockApiFor(operator: ProjectsOperatorClient) {
  vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
    data: { status: 'running' },
    error: null,
  } as never)
  vi.spyOn(operator.delivery.delegation, 'verify').mockResolvedValue({
    data: null,
    error: {
      code: 'projects/delegation-token-invalid',
      message: 'Revoked',
    },
  })
}
