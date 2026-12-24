// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import type { Execution } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { retrieveExecution } = vi.hoisted(() => ({
  retrieveExecution: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      executions: {
        retrieve: retrieveExecution,
      },
    },
  },
}))
import { resolveActivityAgentIcon } from '@/features/projects/activity-agent'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'

afterEach(cleanup)

const codexExecution = {
  object: 'projects.execution',
  id: 'agex_codex',
  tenantId: 'tnt_1',
  runId: 'run_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  sourceRef: null,
  role: 'implementer',
  harnessKey: 'codex',
  harnessVersion: null,
  routeKey: null,
  modelProviderKey: 'openai',
  gatewayProviderKey: null,
  modelKey: 'gpt-5',
  rawModelIdentifier: 'gpt-5',
  reasoningEffort: null,
  rawReasoningEffort: null,
  status: 'completed',
  startedAt: 100,
  finishedAt: 200,
  exitCode: 0,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: null,
  reportResult: null,
  accepted: false,
  acceptedAt: null,
  acceptedByUserId: null,
  acceptedByExecutionId: null,
  createdAt: 100,
  updatedAt: 200,
} as Execution

describe('agent logo in activity history views', () => {

  it('resolves icons from metadata or label fallback and degrades cleanly for unknown agents', () => {
    expect(
      resolveActivityAgentIcon({ metadata: { harnessKey: 'claude-code' } })
    ).toEqual({
      iconKey: 'harnesses/claude-code',
      iconName: 'Claude Code',
    })
    expect(resolveActivityAgentIcon({ label: 'Agent · Gemini 3 Pro' })).toEqual(
      {
        iconKey: 'models/gemini',
        iconName: 'Gemini 3 Pro',
      }
    )
    expect(resolveActivityAgentIcon({ label: 'Unknown Bot' })).toEqual({
      iconKey: null,
      iconName: 'Unknown Bot',
    })
  })

  it('scopes loadActivityAgentMap execution lookups to the requesting organization', async () => {
    retrieveExecution.mockImplementation(
      async (organizationId: string, id: string) =>
        organizationId === 'org_1' && id === 'agex_codex'
          ? { data: codexExecution, error: null }
          : { data: null, error: { code: 'projects/execution-not-found' } }
    )

    const org1Actors = await loadActivityAgentMap('org_1', [
      'agex_codex',
      'usr_1',
      'agex_codex',
    ])
    expect(retrieveExecution).toHaveBeenCalledTimes(1)
    expect(retrieveExecution).toHaveBeenCalledWith('org_1', 'agex_codex')
    expect(org1Actors.agex_codex).toMatchObject({
      iconKey: 'harnesses/codex-cli',
    })

    const org2Actors = await loadActivityAgentMap('org_2', ['agex_codex'])
    expect(retrieveExecution).toHaveBeenLastCalledWith('org_2', 'agex_codex')
    expect(org2Actors).toEqual({})
  })
})
