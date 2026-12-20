import { describe, expect, it } from 'vitest'

import type { InstallRoute } from '../launch-target.js'
import {
  buildWorkerEnv,
  forwardInjectedEnv,
  workerInjection,
} from './worker-env.js'

const route = { harness: 'codex', access: 'trusted' } as unknown as InstallRoute
const params = {
  executionId: 'exec_1',
  runId: 'run_1',
  briefId: 'brf_1',
  organizationId: 'org_1',
  assignedIssueId: 'iss_1',
  delegationToken: 'tok',
  apiBaseUrl: 'https://api.example',
  cwd: '/work',
  route,
  homeDir: '/home/a',
  env: { PATH: '/bin', PROJECTS_DELEGATION_TOKEN: 'stale' },
}

describe('worker env', () => {
  it('injects the PROJECTS variables', () => {
    expect(workerInjection(params)).toEqual({
      PROJECTS_EXECUTION_ID: 'exec_1',
      PROJECTS_DELEGATION_TOKEN: 'tok',
      PROJECTS_RUN_ID: 'run_1',
      PROJECTS_BRIEF_ID: 'brf_1',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_API_URL: 'https://api.example',
      PROJECTS_ISSUE_ID: 'iss_1',
      INIT_CWD: '/work',
    })
  })

  it('omits unset optional variables', () => {
    const injection = workerInjection({
      ...params,
      assignedIssueId: null,
      apiBaseUrl: undefined,
    })
    expect(injection).not.toHaveProperty('PROJECTS_ISSUE_ID')
    expect(injection).not.toHaveProperty('PROJECTS_API_URL')
  })

  it('points a custom HOME at the daemon directory', () => {
    const injection = workerInjection({
      ...params,
      route: { ...route, env: { HOME: '/other' } } as unknown as InstallRoute,
    })
    expect(injection.PROJECTS_DAEMON_DIR).toBeTruthy()
  })

  it('replaces stale child-scoped variables with the injected ones', () => {
    const { childEnv } = buildWorkerEnv(params)
    expect(childEnv.error).toBeNull()
    expect(childEnv.env.PROJECTS_DELEGATION_TOKEN).toBe('tok')
    expect(childEnv.env.PATH).toBe('/bin')
  })

  it('forwards the injected names to a Codex MCP server only', () => {
    const injection = { A: '1', B: '2' }
    expect(forwardInjectedEnv(['codex', 'exec'], injection)).toContain('-c')
    expect(forwardInjectedEnv(['claude', '-p'], injection)).toEqual([
      'claude',
      '-p',
    ])
  })
})
