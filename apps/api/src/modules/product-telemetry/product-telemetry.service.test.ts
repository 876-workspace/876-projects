import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./product-telemetry.repository.js', () => ({
  organizationIdForTenant: vi.fn(async () => 'org_test'),
  findExecutions: vi.fn(async () => [
    {
      id: 'agex_1',
      runId: 'run_1',
      assignedIssueId: 'iss_1',
      role: 'implementer',
      status: 'failed',
      harnessKey: 'claude-code',
      modelProviderKey: 'anthropic',
      canonicalModelKey: 'claude-sonnet',
      modelKey: null,
      rawModelIdentifier: 'claude-sonnet-raw',
      delegationDepth: 1,
      startedAt: 1_700_000_000n,
      finishedAt: 1_700_000_090n,
      exitCode: 1,
      terminationReason: 'Agent wrote: could not read /repo/src/secret.ts',
    },
  ]),
  findExecutionUsage: vi.fn(async () => [
    {
      executionId: 'agex_1',
      inputTokens: 1200,
      outputTokens: 300,
      cachedInputTokens: 800,
      requestCount: 4,
      durationMs: null,
      reportedCost: null,
      reportedCurrency: null,
      calculatedCost: '0.0421',
      calculatedCurrency: 'USD',
    },
  ]),
  countToolCalls: vi.fn(async () => new Map([['agex_1', 7]])),
  findModelCalls: vi.fn(async () => [
    {
      itemId: 'item_1',
      model: 'claude-sonnet-raw',
      tokensIn: 100,
      tokensOut: 20,
      tokensCached: 50,
      latencyMs: 1500,
      costUsd: '0.0012',
      statusCode: '429',
      item: { status: 'failed', startedAt: 1_700_000_010n },
    },
  ]),
}))

import { TELEMETRY_CONTEXT_PROPERTIES, TELEMETRY_EVENTS } from './product-telemetry.catalog.js'
import { telemetryEventUuid } from './product-telemetry.client.js'
import { resetTelemetryConfigForTest } from './product-telemetry.config.js'
import * as repository from './product-telemetry.repository.js'
import {
  trackDelegationStarted,
  trackExecutionsEnded,
  trackIssueCreated,
  trackModelCalls,
  trackPlanImported,
} from './product-telemetry.service.js'

type SentEvent = {
  event: keyof typeof TELEMETRY_EVENTS
  uuid: string
  distinct_id: string
  properties: Record<string, unknown>
}

const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))

function sentEvents(): SentEvent[] {
  return fetchMock.mock.calls.flatMap((call) => {
    const init = (call as unknown[])[1] as RequestInit
    return (JSON.parse(String(init.body)) as { batch: SentEvent[] }).batch
  })
}

function enable() {
  vi.stubEnv('PROJECTS_PROVIDERS', '876')
  vi.stubEnv('PROJECTS_POSTHOG_KEY', 'phc_test_key')
  vi.stubEnv('PROJECTS_TELEMETRY', '')
  resetTelemetryConfigForTest()
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('PROJECTS_PROVIDERS', '')
  vi.stubEnv('PROJECTS_POSTHOG_KEY', '')
  vi.stubEnv('PROJECTS_TELEMETRY', '')
  resetTelemetryConfigForTest()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  resetTelemetryConfigForTest()
})

describe('product telemetry without configuration', () => {
  it('sends nothing and reads nothing', async () => {
    await trackExecutionsEnded('ten_1', ['agex_1'])
    await trackModelCalls({
      tenantId: 'ten_1',
      executionId: 'agex_1',
      harnessKey: 'claude-code',
      itemIds: ['item_1'],
    })
    await trackIssueCreated({
      organizationId: 'org_test',
      issueId: 'iss_1',
      projectId: 'prj_1',
      actorType: 'user',
      source: 'api',
      hasParent: false,
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(repository.organizationIdForTenant).not.toHaveBeenCalled()
    expect(repository.findExecutions).not.toHaveBeenCalled()
  })

  it('stays off in Community Edition with only a key', async () => {
    vi.stubEnv('PROJECTS_POSTHOG_KEY', 'phc_test_key')
    resetTelemetryConfigForTest()
    await trackExecutionsEnded('ten_1', ['agex_1'])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('product telemetry when configured', () => {
  beforeEach(enable)

  it('sends one $ai_trace and one execution_completed per ended Execution', async () => {
    await trackExecutionsEnded('ten_1', ['agex_1', 'agex_1'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url] = fetchMock.mock.calls[0] as unknown as [string]
    expect(url).toBe('https://us.i.posthog.com/batch/')
    const [trace, completed] = sentEvents()
    expect(trace?.event).toBe('$ai_trace')
    expect(trace?.uuid).toBe(telemetryEventUuid('$ai_trace', 'agex_1'))
    expect(trace?.distinct_id).toBe('organization:org_test')
    expect(trace?.properties).toMatchObject({
      $ai_trace_id: 'agex_1',
      $ai_span_name: 'implementer',
      $ai_model: 'claude-sonnet',
      $ai_provider: 'anthropic',
      $ai_input_tokens: 1200,
      $ai_output_tokens: 300,
      $ai_cache_read_input_tokens: 800,
      $ai_total_cost_usd: 0.0421,
      $ai_latency: 90,
      $ai_is_error: true,
      outcome: 'failed',
      error_class: 'unclassified',
      model_call_count: 4,
      tool_call_count: 7,
      delegation_depth: 1,
      run_id: 'run_1',
      issue_id: 'iss_1',
      harness: 'claude-code',
      app: 'projects',
      edition: 'cloud',
      $groups: { organization: 'org_test' },
      $process_person_profile: false,
    })
    expect(completed?.event).toBe('projects.agent.execution_completed')
    expect(completed?.properties).toMatchObject({
      execution_id: 'agex_1',
      outcome: 'failed',
      duration_seconds: 90,
      role: 'implementer',
    })
  })

  it('sends one $ai_generation per recorded model call', async () => {
    await trackModelCalls({
      tenantId: 'ten_1',
      executionId: 'agex_1',
      harnessKey: 'claude-code',
      itemIds: ['item_1'],
    })
    const [generation] = sentEvents()
    expect(generation?.event).toBe('$ai_generation')
    expect(generation?.properties).toMatchObject({
      $ai_trace_id: 'agex_1',
      $ai_span_id: 'item_1',
      $ai_model: 'claude-sonnet-raw',
      $ai_input_tokens: 100,
      $ai_output_tokens: 20,
      $ai_cache_read_input_tokens: 50,
      $ai_total_cost_usd: 0.0012,
      $ai_latency: 1.5,
      $ai_is_error: true,
      $ai_http_status: 429,
      error_class: '429',
      run_id: 'run_1',
      issue_id: 'iss_1',
    })
  })

  it('sends product events with D06 names', async () => {
    await trackIssueCreated({
      organizationId: 'org_test',
      issueId: 'iss_1',
      projectId: 'prj_1',
      actorType: 'agent',
      source: 'mcp',
      hasParent: true,
    })
    await trackPlanImported({
      organizationId: 'org_test',
      projectId: 'prj_1',
      planId: 'pln_1',
      runId: 'run_1',
      issueId: 'iss_1',
      itemCount: 12,
      problemCount: 0,
    })
    await trackDelegationStarted({
      organizationId: 'org_test',
      executionId: 'agex_2',
      runId: 'run_1',
      harness: 'codex',
      model: 'gpt-test',
      role: null,
    })
    expect(sentEvents().map((event) => event.event)).toEqual([
      'projects.issue.created',
      'projects.plan.imported',
      'projects.agent.delegation_started',
    ])
  })

  it('never sends a property outside the allowlist or any $ai_input/$ai_output', async () => {
    await trackExecutionsEnded('ten_1', ['agex_1'])
    await trackModelCalls({
      tenantId: 'ten_1',
      executionId: 'agex_1',
      harnessKey: 'claude-code',
      itemIds: ['item_1'],
    })
    for (const event of sentEvents()) {
      const allowed = new Set<string>([
        ...TELEMETRY_EVENTS[event.event],
        ...TELEMETRY_CONTEXT_PROPERTIES,
      ])
      for (const key of Object.keys(event.properties))
        expect(allowed.has(key), `${event.event}.${key}`).toBe(true)
      expect(event.properties).not.toHaveProperty('$ai_input')
      expect(event.properties).not.toHaveProperty('$ai_output')
      expect(JSON.stringify(event)).not.toContain('secret.ts')
    }
  })

  it('never throws when PostHog is unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expect(
      trackExecutionsEnded('ten_1', ['agex_1'])
    ).resolves.toBeUndefined()
  })

  it('never throws when a lookup fails', async () => {
    vi.mocked(repository.findExecutions).mockRejectedValueOnce(
      new Error('database unavailable')
    )
    await expect(
      trackExecutionsEnded('ten_1', ['agex_1'])
    ).resolves.toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
