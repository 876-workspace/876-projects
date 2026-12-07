import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearModelSummaryCache, ModelHoverCard } from './model-hover-card'
import type { ModelHoverSummary } from './types'

const fetchMock = vi.fn()

function mockSummaryResponse(summary: ModelHoverSummary) {
  return {
    ok: true,
    json: async () => ({ data: summary, error: null }),
  }
}

beforeEach(() => {
  clearModelSummaryCache()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ModelHoverCard', () => {
  it('loads summary lazily on first open, shows details, and caches per key', async () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const summary: ModelHoverSummary = {
      model: {
        key: 'claude-sonnet-5-5',
        name: 'Claude Sonnet 5.5',
        providerKey: 'anthropic',
        developerOrgKey: 'anthropic',
        developerName: 'Anthropic',
        iconKey: 'organizations/anthropic',
        lifecycle: 'active',
        openWeights: false,
        contextWindow: 200000,
        maxOutputTokens: 64000,
        knowledgeCutoff: '2026-08',
        releasedAt: nowSec - 5 * 86400,
        deprecatedAt: null,
      },
      familyPath: [
        { key: 'claude', name: 'Claude' },
        { key: 'claude-sonnet', name: 'Claude Sonnet' },
      ],
      efforts: ['low', 'medium', 'high'],
      capabilities: ['Can use tools', 'Reasoning'],
      directPrice: {
        inputPerMillion: '3.00',
        outputPerMillion: '15.00',
        currency: 'USD',
      },
      usage30d: 14,
    }
    fetchMock.mockResolvedValue(mockSummaryResponse(summary))

    render(
      <ModelHoverCard
        modelKey="claude-sonnet-5-5"
        fallbackName="Claude Sonnet 5.5"
        href="/runs/ai-catalog/models/claude-sonnet-5-5"
      >
        Claude Sonnet 5.5
      </ModelHoverCard>
    )

    // Does not fetch before opening
    expect(fetchMock).not.toHaveBeenCalled()

    const link = screen.getByRole('link', { name: 'Claude Sonnet 5.5' })
    fireEvent.focus(link)

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/ai-catalog/models/claude-sonnet-5-5/summary',
      { credentials: 'same-origin' }
    )

    expect(
      await screen.findByText('Anthropic · Claude › Claude Sonnet')
    ).toBeInTheDocument()
    expect(
      document.querySelector('[data-slot="model-hover-card-body"] img')
    ).toHaveAttribute('src', '/models/claude.svg')
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.getByText('200K')).toBeInTheDocument()
    expect(screen.getByText('64K')).toBeInTheDocument()
    expect(screen.getByText('low, medium, high')).toBeInTheDocument()
    expect(screen.getByText('2026-08')).toBeInTheDocument()
    expect(screen.getByText('$3 / $15 per 1M')).toBeInTheDocument()
    expect(screen.getByText('Used 30 days: 14 runs')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View model' })).toHaveAttribute(
      'href',
      '/runs/ai-catalog/models/claude-sonnet-5-5'
    )

    // Re-focusing after blur uses cache and does not re-fetch
    fireEvent.blur(link)
    fireEvent.focus(link)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('renders em dashes for unknown fields and shows Deprecated badge', async () => {
    const summary: ModelHoverSummary = {
      model: {
        key: 'legacy-model',
        name: 'Legacy Model',
        providerKey: 'openai',
        developerOrgKey: null,
        developerName: null,
        iconKey: null,
        lifecycle: 'deprecated',
        openWeights: null,
        contextWindow: null,
        maxOutputTokens: null,
        knowledgeCutoff: null,
        releasedAt: null,
        deprecatedAt: 1750000000,
      },
      familyPath: [],
      efforts: [],
      capabilities: [],
      directPrice: null,
      usage30d: 0,
    }
    fetchMock.mockResolvedValue(mockSummaryResponse(summary))

    render(
      <ModelHoverCard
        modelKey="legacy-model"
        fallbackName="Legacy Model"
        href="/runs/ai-catalog/models/legacy-model"
      >
        Legacy Model
      </ModelHoverCard>
    )

    fireEvent.focus(screen.getByRole('link', { name: 'Legacy Model' }))

    expect(await screen.findByText('Deprecated')).toBeInTheDocument()
    const body = document.querySelector('[data-slot="model-hover-card-body"]')
    expect(body?.querySelector('img')).toBeNull()
    expect(body?.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(6)
    expect(screen.getByText('Used 30 days: 0 runs')).toBeInTheDocument()
  })

  it('does not link or fetch /summary for raw harness identifiers and drops link on 404', async () => {
    const { rerender } = render(
      <ModelHoverCard
        modelKey="opencode/deepseek-v4.1-flash-free"
        fallbackName="Deepseek V4.1 Flash Free"
        href="/runs/ai-catalog/models/opencode%2Fdeepseek-v4.1-flash-free"
      >
        Deepseek V4.1 Flash Free
      </ModelHoverCard>
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Deepseek V4.1 Flash Free')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fetchMock.mockResolvedValue({ ok: false, status: 404 })
    rerender(
      <ModelHoverCard
        modelKey="missing-catalog-model"
        fallbackName="Missing Model"
        href="/runs/ai-catalog/models/missing-catalog-model"
      >
        Missing Model
      </ModelHoverCard>
    )

    const link = screen.getByRole('link', { name: 'Missing Model' })
    fireEvent.focus(link)

    expect(await screen.findByText('Not in the AI catalogue.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'View model' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Missing Model' })).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
