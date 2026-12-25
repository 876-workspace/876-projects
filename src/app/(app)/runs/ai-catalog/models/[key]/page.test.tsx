import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { projectsMock } = vi.hoisted(() => ({
  projectsMock: {
    delivery: {
      catalog: {
        model: vi.fn(),
        family: vi.fn(),
        modelPrices: vi.fn(),
        harnessModels: vi.fn(),
        usage: vi.fn(),
      },
      usage: {
        summary: vi.fn(),
      },
    },
  },
}))

vi.mock('@/lib/clients/projects', () => ({ projects: projectsMock }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: vi.fn(),
  requireProjectsContext: vi.fn().mockResolvedValue({ orgId: 'org_1' }),
}))

import { ModelDetailData } from './model-detail-page'

beforeEach(() => {
  vi.clearAllMocks()
  projectsMock.delivery.catalog.model.mockResolvedValue({
    error: null,
    data: {
      object: 'projects.ai-model',
      id: 'aimod_sonnet',
      key: 'claude-sonnet-5-5',
      name: 'Claude Sonnet 5.5',
      providerKey: 'anthropic',
      iconKey: 'organizations/anthropic',
      aliases: ['sonnet-5.5', 'claude-sonnet-latest'],
      familyKey: 'claude-sonnet',
      familyName: 'Claude Sonnet',
      developerOrgKey: 'anthropic',
      developerName: 'Anthropic',
      lifecycle: 'active',
      contextWindow: 200000,
      maxOutputTokens: 64000,
      knowledgeCutoff: '2026-08',
      openWeights: false,
      releasedAt: 1785000000,
      lastUpdatedAt: 1788000000,
      upstreamModelId: 'anthropic/claude-sonnet-5-5',
      documentationUrl: 'https://docs.anthropic.com/claude',
      sourceKey: 'models-dev',
      capabilities: {
        toolCall: true,
        reasoning: true,
        inputText: true,
        inputImage: true,
        outputText: true,
      },
      metadata: {
        reasoningOptions: [{ type: 'effort', values: ['low', 'medium', 'high'] }],
      },
      createdAt: 1785000000,
      updatedAt: 1788000000,
    },
  })
  projectsMock.delivery.catalog.family.mockResolvedValue({
    error: null,
    data: {
      object: 'projects.ai-model-family-detail',
      family: {
        key: 'claude-sonnet',
        name: 'Claude Sonnet',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        modelCount: 3,
        childCount: 0,
      },
      path: [
        { key: 'claude', name: 'Claude' },
        { key: 'claude-sonnet', name: 'Claude Sonnet' },
      ],
      children: [],
      models: [],
    },
  })
  projectsMock.delivery.catalog.modelPrices.mockResolvedValue({
    error: null,
    data: {
      object: 'list',
      has_more: false,
      data: [
        {
          routeKey: 'direct:anthropic',
          routeName: 'Anthropic API',
          providerKey: 'anthropic',
          providerName: 'Anthropic',
          serviceTier: null,
          inputPerMillion: '3.00',
          outputPerMillion: '15.00',
          cachedInputPerMillion: '0.30',
          cacheWritePerMillion: '3.75',
          reasoningPerMillion: null,
          pricingRules: [
            { type: 'context', above: 200000, input: '6.00', output: '22.50' },
          ],
          currency: 'USD',
          effectiveFrom: 1785000000,
          sourceKey: 'models-dev',
        },
        {
          routeKey: 'direct:anthropic',
          routeName: 'Anthropic API',
          providerKey: 'anthropic',
          providerName: 'Anthropic',
          serviceTier: 'fast',
          inputPerMillion: '6.00',
          outputPerMillion: '30.00',
          cachedInputPerMillion: null,
          cacheWritePerMillion: null,
          reasoningPerMillion: null,
          pricingRules: [],
          currency: 'USD',
          effectiveFrom: 1785000000,
          sourceKey: 'models-dev',
        },
      ],
    },
  })
  projectsMock.delivery.catalog.harnessModels.mockResolvedValue({
    error: null,
    data: {
      object: 'list',
      has_more: false,
      data: [
        {
          object: 'projects.ai-harness-model',
          id: 'aihm_1',
          harnessKey: 'claude-code',
          modelKey: 'claude-sonnet-5-5',
          routeKey: null,
          rawModelIdentifier: 'claude-sonnet-5-5-high',
          displayName: null,
          status: 'active',
          optionDescriptors: [],
          impliedOptions: { 'reasoning.effort': 'high' },
          sourceKey: 'seed',
          firstSeenAt: null,
          lastSeenAt: null,
          lastVerifiedAt: null,
          createdAt: 1785000000,
          updatedAt: 1785000000,
        },
      ],
    },
  })
  projectsMock.delivery.catalog.usage.mockResolvedValue({
    error: null,
    data: {
      object: 'projects.ai-catalog-usage-summary',
      from: 1785000000,
      to: 1788000000,
      executions: 9,
      harnessVersions: [],
      routes: [],
      controllers: [],
      efforts: [
        { effort: 'high', executions: 6 },
        { effort: 'medium', executions: 3 },
      ],
      recentExecutions: [
        {
          id: 'agex_recent_1',
          runId: 'imprun_1',
          status: 'completed',
          harnessKey: 'claude-code',
          reasoningEffort: 'high',
          createdAt: 1787900000,
        },
      ],
    },
  })
  projectsMock.delivery.usage.summary.mockResolvedValue({
    error: null,
    data: {
      since: '2026-11-06',
      until: '2026-12-06',
      groupBy: 'model',
      groups: [
        {
          key: 'claude-sonnet-5-5',
          inputTokens: 1000000,
          cachedInputTokens: 400000,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 0,
          outputTokens: 50000,
          reasoningTokens: 0,
          completeness: 'complete',
          incompleteReasons: [],
          incompleteExecutions: 0,
          cost: 4.12,
          costBasis: 'api-equivalent',
          currency: 'USD',
          unpricedObservations: 2,
          cacheHitRate: 0.4,
          cacheSavings: 1.08,
        },
      ],
      accountLimits: [],
    },
  })
})

describe('AiCatalogModelPage (ModelDetailData)', () => {

  it('renders raw identifier, plain message, catalogue link, and executions when model is not in the catalogue', async () => {
    projectsMock.delivery.catalog.model.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/ai-catalog-entry-not-found',
        message: 'The requested AI catalogue entry could not be found.',
      },
    })
    projectsMock.delivery.catalog.modelPrices.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/ai-catalog-entry-not-found',
        message: 'The requested AI catalogue entry could not be found.',
      },
    })
    projectsMock.delivery.catalog.usage.mockResolvedValue({
      error: null,
      data: {
        object: 'projects.ai-catalog-usage-summary',
        from: 1785000000,
        to: 1788000000,
        executions: 2,
        harnessVersions: [],
        routes: [],
        controllers: [],
        efforts: [],
        recentExecutions: [
          {
            id: 'agex_deepseek_1',
            runId: 'imprun_2',
            status: 'completed',
            harnessKey: 'opencode',
            reasoningEffort: null,
            createdAt: 1787900000,
          },
        ],
      },
    })

    const view = await ModelDetailData({
      orgId: 'org_1',
      modelKey: 'opencode/deepseek-v4.1-flash-free',
    })
    render(view)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'opencode/deepseek-v4.1-flash-free',
      })
    ).toBeInTheDocument()
    expect(
      screen.getByText('This model identifier is not in the AI catalogue yet.')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Back to AI catalogue' })
    ).toHaveAttribute('href', '/runs/ai-catalog')
    expect(
      screen.getByRole('link', { name: 'agex_deepseek_1' })
    ).toHaveAttribute('href', '/runs/executions/agex_deepseek_1')
  })
})
