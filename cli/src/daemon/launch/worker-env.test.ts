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
  it('omits unset optional variables', () => {
    const injection = workerInjection({
      ...params,
      assignedIssueId: null,
      apiBaseUrl: undefined,
    })
    expect(injection).not.toHaveProperty('PROJECTS_ISSUE_ID')
    expect(injection).not.toHaveProperty('PROJECTS_API_URL')
  })

  it('replaces stale child-scoped variables with the injected ones', () => {
    const { childEnv } = buildWorkerEnv(params)
    expect(childEnv.error).toBeNull()
    expect(childEnv.env.PROJECTS_DELEGATION_TOKEN).toBe('tok')
    expect(childEnv.env.PATH).toBe('/bin')
  })

  it('forwards the injected names to a Codex MCP server only', () => {
    const injection = { A: '1', B: '2' }
    const env = { HOME: '/missing-codex-home' }
    expect(forwardInjectedEnv(['codex', 'exec'], injection, env)).toContain(
      '-c'
    )
    expect(forwardInjectedEnv(['claude', '-p'], injection, env)).toEqual([
      'claude',
      '-p',
    ])
  })
})
