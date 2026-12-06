import * as React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type {
  AiCatalogSearchResult,
  AiCatalogSourceStatus,
  AiCatalogSyncRun,
  AiModelObservation,
} from '@876/projects/contracts'

const { mockRefresh, mockPush, mockReconcile, mockLookup } = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockPush: vi.fn(),
  mockReconcile: vi.fn(),
  mockLookup: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: mockPush }),
}))

vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: {
    reconcileObservation: mockReconcile,
    lookupObservation: mockLookup,
  },
}))

vi.mock('@/ai/catalog/model-picker', () => ({
  ModelPicker: ({
    value,
    onChange,
    placeholder,
  }: {
    value: { modelKey: string } | null
    onChange: (next: { modelKey: string } | null) => void
    placeholder?: string
  }) =>
    React.createElement('input', {
      'aria-label': placeholder ?? 'Choose a model',
      value: value?.modelKey ?? '',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
        onChange(e.target.value ? { modelKey: e.target.value } : null),
    }),
}))

vi.mock('@/ai/catalog/model-name', () => ({
  ModelName: ({ name, modelKey }: { name?: string | null; modelKey: string }) =>
    React.createElement('span', null, name ?? modelKey),
}))

import { CatalogSyncStatus } from '../_components/catalog-sync-status'
import {
  ObservationInbox,
  ObservationInboxRow,
} from './_components/observation-inbox'

const NOW = 1_800_000_000

const BASE_OBSERVATION: AiModelObservation = {
  object: 'projects.ai-model-observation',
  id: 'obs_1',
  tenantId: 'tnt_1',
  rawModelIdentifier: 'meta-llama/Llama-4-Scout-Custom',
  normalizedIdentifier: 'meta-llama/llama-4-scout-custom',
  harnessKey: 'opencode',
  routeKey: 'openrouter',
  reportedProviderKey: null,
  firstSeenAt: NOW - 86400,
  lastSeenAt: NOW - 120,
  occurrenceCount: 19,
  affectedExecutionCount: 14,
  resolvedModelKey: null,
  resolutionStatus: 'unresolved',
  resolvedAt: null,
  resolutionNote: null,
  createdAt: NOW - 86400,
  updatedAt: NOW - 120,
}

const SUGGESTIONS: AiCatalogSearchResult[] = [
  {
    model: {
      object: 'projects.ai-model',
      id: 'aimod_1',
      key: 'llama-4-scout',
      name: 'Llama 4 Scout',
      providerKey: 'meta',
      iconKey: 'meta',
      aliases: [],
      familyKey: 'llama-4',
      familyName: 'Llama 4',
      createdAt: NOW,
      updatedAt: NOW,
    },
    familyPath: [{ key: 'llama-4', name: 'Llama 4' }],
    efforts: [],
    matchedOn: 'name',
    usage30d: 10,
    installed: false,
    deprecated: false,
  },
]

describe('ObservationInboxRow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows suggestions without auto-applying, confirms affected execution count, and reports updated count', async () => {
    mockReconcile.mockResolvedValue({
      data: {
        ...BASE_OBSERVATION,
        resolutionStatus: 'resolved',
        resolvedModelKey: 'llama-4-scout',
        executionsUpdated: 14,
      },
      error: null,
    })

    render(
      <ObservationInboxRow
        item={{ observation: BASE_OBSERVATION, suggestions: SUGGESTIONS }}
        harness={{ key: 'opencode', name: 'OpenCode', iconKey: 'opencode' }}
      />
    )

    // Suggestions are visible and never applied automatically.
    expect(screen.getByText('Suggested')).toBeInTheDocument()
    const resolveButton = screen.getByRole('button', { name: 'Resolve' })
    expect(resolveButton).toBeDisabled()
    expect(mockReconcile).not.toHaveBeenCalled()

    // Clicking a suggestion selects it in the picker without reconciling.
    fireEvent.click(screen.getByRole('button', { name: /Llama 4 Scout/i }))
    expect(mockReconcile).not.toHaveBeenCalled()
    expect(resolveButton).not.toBeDisabled()

    // Clicking Resolve shows confirmation with the exact affected count.
    fireEvent.click(resolveButton)
    expect(
      screen.getByText(/This updates 14 past executions\./i)
    ).toBeInTheDocument()
    expect(mockReconcile).not.toHaveBeenCalled()

    // Confirming calls reconcileObservation and shows "Updated 14 executions".
    fireEvent.click(screen.getByRole('button', { name: 'Confirm resolve' }))

    await waitFor(() => {
      expect(mockReconcile).toHaveBeenCalledWith('obs_1', {
        action: 'resolve',
        modelKey: 'llama-4-scout',
      })
    })
    expect(
      await screen.findByText('Updated 14 executions')
    ).toBeInTheDocument()
    expect(mockRefresh).toHaveBeenCalled()
  })

  it('shows Look up on Hugging Face only for owner/repo identifiers and displays results without resolving', async () => {
    mockLookup.mockResolvedValue({
      data: {
        object: 'projects.ai-observation-lookup',
        found: true,
        author: 'meta-llama',
        license: 'llama4',
        baseModels: ['meta-llama/Llama-4-Base'],
        suggestedModelKey: 'llama-4-scout',
      },
      error: null,
    })

    const { rerender } = render(
      <ObservationInboxRow
        item={{ observation: BASE_OBSERVATION, suggestions: [] }}
      />
    )

    const lookupBtn = screen.getByRole('button', {
      name: 'Look up on Hugging Face',
    })
    fireEvent.click(lookupBtn)

    expect(await screen.findByText(/Author: meta-llama/i)).toBeInTheDocument()
    expect(screen.getByText(/License: llama4/i)).toBeInTheDocument()
    expect(mockReconcile).not.toHaveBeenCalled()

    // Non-owner/repo identifiers hide the Hugging Face lookup button.
    rerender(
      <ObservationInboxRow
        item={{
          observation: {
            ...BASE_OBSERVATION,
            id: 'obs_bare',
            rawModelIdentifier: 'custom-bare-model',
          },
          suggestions: [],
        }}
      />
    )
    expect(
      screen.queryByRole('button', { name: 'Look up on Hugging Face' })
    ).not.toBeInTheDocument()
  })

  it('submits reject action with note', async () => {
    mockReconcile.mockResolvedValue({
      data: {
        ...BASE_OBSERVATION,
        resolutionStatus: 'rejected',
        resolutionNote: 'Test garbage token',
      },
      error: null,
    })

    render(
      <ObservationInbox
        items={[{ observation: BASE_OBSERVATION, suggestions: [] }]}
        harnesses={[{ key: 'opencode', name: 'OpenCode', iconKey: 'opencode' }]}
        activeStatus="unresolved"
        activeHarness=""
      />
    )

    fireEvent.change(
      screen.getByPlaceholderText('Why this mapping or rejection applies'),
      { target: { value: 'Test garbage token' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))

    await waitFor(() => {
      expect(mockReconcile).toHaveBeenCalledWith('obs_1', {
        action: 'reject',
        note: 'Test garbage token',
      })
    })
  })
})

describe('CatalogSyncStatus', () => {
  it('shows stale warning after 6 hours and collapses not-modified runs by default', () => {
    const sources: AiCatalogSourceStatus[] = [
      {
        key: 'models-dev',
        name: 'models.dev',
        type: 'aggregator',
        enabled: true,
        priority: 750,
        lastCheckedAt: NOW - 300,
        lastSyncAt: NOW - 8 * 3600,
        lastSuccessfulSyncAt: NOW - 8 * 3600,
        lastRun: null,
      },
    ]
    const runs: AiCatalogSyncRun[] = [
      {
        id: 'run_nm',
        sourceKey: 'models-dev',
        startedAt: NOW - 300,
        completedAt: NOW - 299,
        status: 'succeeded',
        entitiesSeen: 0,
        entitiesCreated: 0,
        entitiesUpdated: 0,
        entitiesUnchanged: 0,
        entitiesSkippedByPrecedence: 0,
        aliasesAdded: 0,
        conflicts: 0,
        failures: 0,
        errorSummary: 'not-modified',
        notModified: true,
      },
      {
        id: 'run_fail',
        sourceKey: 'openrouter',
        startedAt: NOW - 3600,
        completedAt: NOW - 3590,
        status: 'failed',
        entitiesSeen: 10,
        entitiesCreated: 0,
        entitiesUpdated: 0,
        entitiesUnchanged: 0,
        entitiesSkippedByPrecedence: 0,
        aliasesAdded: 0,
        conflicts: 0,
        failures: 1,
        errorSummary: 'Upstream 503',
        notModified: false,
      },
    ]

    render(
      <CatalogSyncStatus sources={sources} runs={runs} nowSeconds={NOW} />
    )

    expect(
      screen.getByText(/models\.dev hasn't synced since/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Upstream 503')).toBeInTheDocument()
    // Not-modified run is collapsed behind the toggle.
    const toggle = screen.getByRole('button', { name: 'Show 1 not modified' })
    expect(toggle).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(
      screen.getByRole('button', { name: 'Hide 1 not modified' })
    ).toBeInTheDocument()
  })
})
