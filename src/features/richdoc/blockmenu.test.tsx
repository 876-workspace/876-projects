// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  BLOCK_CATALOG,
  BlockOptions,
  COMMENT_CATALOG_KEYS,
  filterCatalog,
} from './blockmenu.js'

describe('filterCatalog', () => {
  it('returns the full catalog without a query', () => {
    expect(filterCatalog('')).toHaveLength(BLOCK_CATALOG.length)
    expect(BLOCK_CATALOG.length).toBeGreaterThan(25)
  })

  it('restricts the comment profile to the compact subset', () => {
    const keys = filterCatalog('', COMMENT_CATALOG_KEYS).map(
      (entry) => entry.key
    )
    expect(keys).toEqual([
      'paragraph',
      'bulleted-list',
      'numbered-list',
      'checklist',
      'quote',
      'callout',
      'code',
      'image',
      'attachment',
      'mention',
      'reference',
    ])
    expect(filterCatalog('artifact', COMMENT_CATALOG_KEYS)).toHaveLength(0)
    expect(filterCatalog('table', COMMENT_CATALOG_KEYS)).toHaveLength(0)
  })

  it('matches titles and keywords case-insensitively', () => {
    expect(filterCatalog('MERMAID').map((entry) => entry.key)).toContain(
      'mermaid'
    )
    expect(filterCatalog('checkbox').map((entry) => entry.key)).toContain(
      'checklist'
    )
    expect(filterCatalog('zzz-no-such-block')).toHaveLength(0)
  })
})

describe('BlockOptions', () => {
  it('renders matches and picks on click', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    render(<BlockOptions query="table" listId="test-picker" onPick={onPick} />)
    await user.click(screen.getByRole('button', { name: /Table/ }))
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'table' })
    )
  })

  it('reports an empty result', () => {
    render(
      <BlockOptions
        query="zzz-no-such-block"
        listId="test-picker"
        onPick={vi.fn()}
      />
    )
    expect(screen.getByText(/No blocks match/)).toBeInTheDocument()
  })
})
