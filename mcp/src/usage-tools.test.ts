import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/server'
import type { UsageFigures } from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import {
  USAGE_SUMMARY_TOOL_NAME,
  formatUsageSummary,
  registerUsageTools,
} from './usage-tools.js'

const figures = (overrides: Partial<UsageFigures> = {}): UsageFigures => ({
  inputTokens: 1_000,
  cachedInputTokens: 200,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
  outputTokens: 300,
  reasoningTokens: 0,
  webSearchRequests: null,
  requests: 1,
  executions: 1,
  completeness: 'complete',
  incompleteReasons: [],
  incompleteExecutions: 0,
  apiValue: null,
  currency: null,
  unpricedRequests: 0,
  missingRates: [],
  cash: null,
  cashCurrency: null,
  cashState: 'unknown',
  unknownFundingRequests: 0,
  restricted: false,
  cacheHitRate: null,
  cacheSavings: null,
  ...overrides,
})

describe('usage.summary tool', () => {
  it('formats token estimates and limits grouped by account', () => {
    const resetsAt = Math.floor(Date.parse('2026-04-20T14:30:00Z') / 1000)
    const claudeWindow = {
      harnessKey: 'claude-code',
      accountRef: 'ref_claude_1',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scope: 'account',
      rawId: null,
      scopeModel: 'claude-sonnet-4-5',
      unit: 'percent',
      used: 64,
      limit: 100,
      usedPercent: 64,
      state: 'available' as const,
      provenance: 'reported' as const,
      confidence: 'high' as const,
      resetsAt,
      resetsIn: 3600,
      observedAt: resetsAt - 3600,
      observedOnMachineId: 'mach_1',
    }
    const openRouterWindow = {
      harnessKey: 'openrouter',
      accountRef: 'ref_or_1',
      bucket: 'openrouter',
      windowKind: 'balance',
      windowMinutes: null,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'usd',
      used: 12.5,
      limit: 50,
      usedPercent: 25,
      state: 'available' as const,
      provenance: 'reader' as const,
      confidence: 'high' as const,
      resetsAt: null,
      resetsIn: null,
      observedAt: resetsAt - 600,
      observedOnMachineId: 'mach_1',
    }
    const text = formatUsageSummary({
      since: '2026-04-01',
      until: '2026-04-17',
      groupBy: 'model',
      total: figures(),
      rest: null,
      groups: [
        {
          key: 'claude-sonnet-4-5',
          label: null,
          ...figures({
            inputTokens: 120_000,
            cachedInputTokens: 30_000,
            outputTokens: 15_000,
            apiValue: '0.504',
            currency: 'USD',
            cash: '0.2',
            cashCurrency: 'USD',
            cashState: 'estimated',
          }),
        },
        {
          key: 'custom-unpriced',
          label: null,
          ...figures({
            inputTokens: 5_000,
            cachedInputTokens: null,
            outputTokens: 1_000,
            unpricedRequests: 1,
            completeness: 'partial',
            incompleteReasons: ['running'],
            incompleteExecutions: 1,
          }),
        },
      ],
      limits: [
        {
          accountRef: 'ref_claude_1',
          label: 'Claude Personal',
          providerKey: 'anthropic',
          kind: 'subscription',
          status: 'active',
          tightestWindow: claudeWindow,
          windows: [claudeWindow],
        },
        {
          accountRef: 'ref_or_1',
          label: 'OpenRouter Team',
          providerKey: 'openrouter',
          kind: 'api',
          status: 'active',
          tightestWindow: openRouterWindow,
          windows: [openRouterWindow],
        },
      ],
    }, resetsAt - 300)

    expect(text).toBe(
      [
        'Usage 2026-04-01 to 2026-04-17 by model:',
        'Total: 1000 in (200 cached) / 300 out tokens, API-price value unknown',
        '- claude-sonnet-4-5: 120000 in (30000 cached) / 15000 out tokens, API-price value 0.50 USD, paid 0.20 USD (estimated)',
        '- custom-unpriced: 5000 in (unknown cached) / 1000 out tokens, API-price value unknown, 1 request without a price, partial: 1 of 1 sessions',
        'Limits:',
        '- Claude Personal (anthropic, subscription, active; tightest weekly (64% used, resets in 1h, 2026-04-20T13:30:00.000Z (55m ago, stale))):',
        '  - claude-code claude/weekly (claude-sonnet-4-5): available, 64% used, resets 2026-04-20 14:30 UTC (reported, high), 2026-04-20T13:30:00.000Z (55m ago, stale)',
        '- OpenRouter Team (openrouter, api, active; tightest balance ($12.50 of $50.00, 2026-04-20T14:20:00.000Z (5m ago))):',
        '  - openrouter openrouter/balance: available, $12.50 of $50.00 (reader, high), 2026-04-20T14:20:00.000Z (5m ago)',
      ].join('\n')
    )
  })

  it('registers tool and executes handler calling delivery.usage.summary', async () => {
    const registeredTools: Record<
      string,
      {
        definition: unknown
        handler: (args: unknown) => Promise<{
          content: Array<{ text: string }>
          structuredContent: unknown
        }>
      }
    > = {}
    const mockServer = {
      registerTool: vi.fn((name, def, handler) => {
        registeredTools[name] = { definition: def, handler }
      }),
    } as unknown as McpServer

    const summaryData = {
      since: null,
      until: '2026-04-17',
      groupBy: 'brief' as const,
      total: figures({ inputTokens: 9_000 }),
      groups: [
        {
          key: 'impbrf_1',
          label: 'Usage panels',
          ...figures({ apiValue: '1.25', currency: 'USD', cash: '0' }),
        },
      ],
      rest: { groups: 12, ...figures({ inputTokens: 8_000 }) },
      limits: [],
    }
    const mockSummary = vi.fn().mockResolvedValue({
      data: summaryData,
      error: null,
    })

    const mockClient = {
      delivery: {
        usage: {
          summary: mockSummary,
        },
      },
    } as unknown as ProjectsOperatorClient

    const config = {
      organizationId: 'org_1',
      sessionExecutionId: 'agex_1',
      scope: 'projects:read',
      profiles: ['orchestrator'],
    } as unknown as Config

    registerUsageTools(mockServer, mockClient, config)

    const handler = registeredTools[USAGE_SUMMARY_TOOL_NAME]?.handler
    expect(handler).toBeDefined()

    const res = await handler!({
      until: '2026-04-17',
      groupBy: 'brief',
      project: 'prj_1',
      plan: 'accounting',
      issue: 'PROJ-12',
      execution: 'agex_9',
    })

    // The API resolves keys; the tool passes them on with the project.
    expect(mockSummary).toHaveBeenCalledWith('org_1', {
      until: '2026-04-17',
      groupBy: 'brief',
      limit: 25,
      projectId: 'prj_1',
      planId: 'accounting',
      issueId: 'PROJ-12',
      executionId: 'agex_9',
    })
    expect(res.content[0]?.text).toBe(
      [
        'Usage until 2026-04-17 by brief:',
        'Total: 9000 in (200 cached) / 300 out tokens, API-price value unknown',
        '- Usage panels: 1000 in (200 cached) / 300 out tokens, API-price value 1.25 USD, paid 0.00 USD',
        '- 12 more: 8000 in (200 cached) / 300 out tokens, API-price value unknown',
      ].join('\n')
    )
  })

  it('has the read policy in MCP_TOOL_POLICY', () => {
    expect(MCP_TOOL_POLICY[USAGE_SUMMARY_TOOL_NAME]).toEqual({
      access: 'read',
      capability: 'projects.read',
      roles: ['orchestrator'],
    })
  })
})
