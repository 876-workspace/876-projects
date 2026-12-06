import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { AiCatalogDeprecation } from '@876/projects/contracts'

vi.mock('@/ai/catalog/model-name', () => ({
  ModelName: ({ name, modelKey }: { name?: string | null; modelKey: string }) =>
    React.createElement('span', { 'data-model-key': modelKey }, name ?? modelKey),
}))

import {
  DISMISSED_DEPRECATIONS_STORAGE_KEY,
  DISMISS_DEPRECATION_TTL_MS,
  DeprecationBanner,
} from './deprecation-banner'

const NOW_SECONDS = 1_800_000_000

const DEPRECATED_ITEM: AiCatalogDeprecation = {
  modelKey: 'claude-3-5-sonnet',
  modelName: 'Claude 3.5 Sonnet',
  lifecycle: 'deprecated',
  deprecatedAt: NOW_SECONDS - 86400,
  replacementModelKey: 'claude-sonnet-4-6',
  replacementModelName: 'Claude Sonnet 4.6',
  executions30d: 18,
  lastUsedAt: NOW_SECONDS - 1200,
  inRoutingPolicy: false,
}

const RETIRING_ITEM: AiCatalogDeprecation = {
  modelKey: 'gpt-4o-mini',
  modelName: 'GPT-4o mini',
  lifecycle: 'active',
  deprecatedAt: NOW_SECONDS + 10 * 86400,
  replacementModelKey: null,
  replacementModelName: null,
  executions30d: 0,
  lastUsedAt: null,
  inRoutingPolicy: true,
}

describe('DeprecationBanner', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    window.localStorage.clear()
  })

  it('renders deprecated and upcoming retirement notices with replacement text', () => {
    render(
      <DeprecationBanner
        initialItems={[DEPRECATED_ITEM, RETIRING_ITEM]}
        nowSeconds={NOW_SECONDS}
      />
    )

    expect(
      screen.getByTestId('catalog-deprecation-banner')
    ).toBeInTheDocument()
    expect(screen.getByText(/is deprecated/i)).toBeInTheDocument()
    expect(screen.getByText(/Use/i)).toBeInTheDocument()
    expect(screen.getByText('Claude Sonnet 4.6')).toBeInTheDocument()
    expect(screen.getByText(/retires on/i)).toBeInTheDocument()
    expect(screen.getByText('GPT-4o mini')).toBeInTheDocument()
  })

  it('dismisses a single model for 7 days in localStorage while keeping others visible', async () => {
    render(
      <DeprecationBanner
        initialItems={[DEPRECATED_ITEM, RETIRING_ITEM]}
        nowSeconds={NOW_SECONDS}
      />
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Dismiss deprecation notice for Claude 3.5 Sonnet',
      })
    )

    await waitFor(() => {
      expect(screen.queryByText('Claude 3.5 Sonnet')).not.toBeInTheDocument()
    })
    expect(screen.getByText('GPT-4o mini')).toBeInTheDocument()

    const stored = JSON.parse(
      window.localStorage.getItem(DISMISSED_DEPRECATIONS_STORAGE_KEY) ?? '{}'
    ) as Record<string, number>
    expect(stored['claude-3-5-sonnet']).toBe(
      NOW_SECONDS * 1000 + DISMISS_DEPRECATION_TTL_MS
    )
  })

  it('hides models still within their 7-day dismissal window and shows them again once expired', () => {
    window.localStorage.setItem(
      DISMISSED_DEPRECATIONS_STORAGE_KEY,
      JSON.stringify({
        'claude-3-5-sonnet': NOW_SECONDS * 1000 + 60_000,
        'gpt-4o-mini': NOW_SECONDS * 1000 - 1_000,
      })
    )

    render(
      <DeprecationBanner
        initialItems={[DEPRECATED_ITEM, RETIRING_ITEM]}
        nowSeconds={NOW_SECONDS}
      />
    )

    expect(screen.queryByText('Claude 3.5 Sonnet')).not.toBeInTheDocument()
    expect(screen.getByText('GPT-4o mini')).toBeInTheDocument()
  })
})
