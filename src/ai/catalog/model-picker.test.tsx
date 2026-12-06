import * as React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiCatalogSearchList } from '@876/projects/contracts'

import { ModelPicker, type ModelPickerValue } from './model-picker'

const fetchMock = vi.fn()

function makeSearchList(
  overrides: Partial<AiCatalogSearchList> = {}
): AiCatalogSearchList {
  return {
    object: 'list',
    has_more: false,
    next_cursor: null,
    effort: null,
    data: [
      {
        model: {
          object: 'projects.ai-model',
          id: 'aimod_sonnet',
          key: 'claude-sonnet-5-5',
          name: 'Claude Sonnet 5.5',
          providerKey: 'anthropic',
          iconKey: 'organizations/anthropic',
          aliases: [],
          familyKey: 'claude-sonnet',
          familyName: 'Claude Sonnet',
          developerOrgKey: 'anthropic',
          developerName: 'Anthropic',
          lifecycle: 'active',
          createdAt: 1780000000,
          updatedAt: 1780000000,
        },
        familyPath: [
          { key: 'claude', name: 'Claude' },
          { key: 'claude-sonnet', name: 'Claude Sonnet' },
        ],
        efforts: ['low', 'medium', 'high'],
        matchedOn: 'name',
        usage30d: 12,
        installed: true,
        deprecated: false,
      },
      {
        model: {
          object: 'projects.ai-model',
          id: 'aimod_gpt',
          key: 'gpt-6-2-sol',
          name: 'GPT-6.2 Sol',
          providerKey: 'openai',
          iconKey: 'organizations/openai',
          aliases: [],
          familyKey: 'gpt-sol',
          familyName: 'GPT Sol',
          developerOrgKey: 'openai',
          developerName: 'OpenAI',
          lifecycle: 'deprecated',
          createdAt: 1780000000,
          updatedAt: 1780000000,
        },
        familyPath: [{ key: 'gpt-sol', name: 'GPT Sol' }],
        efforts: ['medium', 'high'],
        matchedOn: 'name',
        usage30d: 0,
        installed: false,
        deprecated: true,
      },
    ],
    ...overrides,
  }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  // cmdk uses scrollIntoView
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ModelPicker', () => {
  it('searches, groups Used recently before All models, and supports effort selection with effort-only query pre-selection', async () => {
    fetchMock.mockImplementation(async (input: string) => {
      const url = new URL(input, 'http://localhost')
      const q = url.searchParams.get('q') ?? ''
      const list = makeSearchList({
        effort: q.includes('high') ? 'high' : null,
      })
      return {
        ok: true,
        json: async () => ({ data: list, error: null }),
      }
    })

    const changes: Array<ModelPickerValue | null> = []
    function Wrapper() {
      const [val, setVal] = React.useState<ModelPickerValue | null>(null)
      return (
        <ModelPicker
          value={val}
          onChange={(next) => {
            changes.push(next)
            setVal(next)
          }}
          withEffort
        />
      )
    }

    render(<Wrapper />)

    fireEvent.click(screen.getByRole('button', { name: /Choose a model/i }))

    expect(await screen.findByText('Used recently')).toBeInTheDocument()
    expect(screen.getByText('All models')).toBeInTheDocument()
    expect(screen.getByText('Installed')).toBeInTheDocument()
    expect(screen.getByText('Deprecated')).toBeInTheDocument()

    // Type an effort-only query "high"
    const input = screen.getByPlaceholderText(
      /Search models, families, developers/i
    )
    fireEvent.change(input, { target: { value: 'high' } })

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('q=high'))
      ).toBe(true)
    })

    // Selecting Claude Sonnet 5.5 pre-selects "high" effort
    fireEvent.click(screen.getByText('Claude Sonnet 5.5'))
    expect(changes.at(-1)).toEqual({
      modelKey: 'claude-sonnet-5-5',
      effort: 'high',
    })

    // Segmented effort control is rendered and allows changing effort
    fireEvent.click(screen.getByRole('button', { name: 'medium' }))
    expect(changes.at(-1)).toEqual({
      modelKey: 'claude-sonnet-5-5',
      effort: 'medium',
    })
  })

  it('allows submitting free text that matches nothing in the catalogue', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: makeSearchList({ data: [] }),
        error: null,
      }),
    })

    const onChange = vi.fn()
    render(<ModelPicker value={null} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: /Choose a model/i }))
    const input = await screen.findByPlaceholderText(
      /Search models, families, developers/i
    )
    fireEvent.change(input, { target: { value: 'my-private-finetune-v2' } })

    const fallback = await screen.findByText(
      'Use “my-private-finetune-v2” (not in catalogue)'
    )
    fireEvent.click(fallback)
    expect(onChange).toHaveBeenCalledWith({
      modelKey: 'my-private-finetune-v2',
    })
  })
})
