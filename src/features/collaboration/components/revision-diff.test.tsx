import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RevisionDiff } from './revision-diff.js'

const RICH_BEFORE = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Kept' }] },
    },
    {
      id: 'blk_p2',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Old text' }] },
    },
  ],
}

const RICH_AFTER = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_p2',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'New text' }] },
    },
    {
      id: 'blk_p1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Kept' }] },
    },
    {
      id: 'blk_p3',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Added' }] },
    },
  ],
}

describe('RevisionDiff', () => {
  it('renders block-level changes for rich documents', () => {
    render(
      <RevisionDiff
        before={{
          contentFormat: 'richdoc',
          body: 'before',
          content: RICH_BEFORE,
        }}
        after={{ contentFormat: 'richdoc', body: 'after', content: RICH_AFTER }}
      />
    )
    expect(screen.getByText(/1 added/)).toBeInTheDocument()
    expect(screen.getByText(/1 changed/)).toBeInTheDocument()
    expect(screen.getByText(/1 moved/)).toBeInTheDocument()
    expect(screen.getByText('Added')).toBeInTheDocument()
    expect(screen.getByText('New text')).toBeInTheDocument()
  })

  it('reports identical rich documents without noise', () => {
    render(
      <RevisionDiff
        before={{
          contentFormat: 'richdoc',
          body: 'same',
          content: RICH_BEFORE,
        }}
        after={{ contentFormat: 'richdoc', body: 'same', content: RICH_BEFORE }}
      />
    )
    expect(screen.getByText('No block changes.')).toBeInTheDocument()
  })

  it('renders line changes for Markdown bodies', () => {
    render(
      <RevisionDiff
        before={{ contentFormat: 'markdown', body: '# A\n\nOld\n' }}
        after={{ contentFormat: 'markdown', body: '# A\n\nNew\n' }}
      />
    )
    expect(screen.getByText(/Old/)).toBeInTheDocument()
    expect(screen.getByText(/New/)).toBeInTheDocument()
    expect(screen.queryByText(/Compared as Markdown/)).toBeNull()
  })

  it('compares mixed formats as Markdown with a notice', () => {
    render(
      <RevisionDiff
        before={{ contentFormat: 'markdown', body: 'Old\n' }}
        after={{ contentFormat: 'richdoc', body: 'New\n', content: RICH_AFTER }}
      />
    )
    expect(
      screen.getByText('Compared as Markdown across formats.')
    ).toBeInTheDocument()
    expect(screen.getByText(/New/)).toBeInTheDocument()
  })

  it('falls back to Markdown when rich content is invalid', () => {
    render(
      <RevisionDiff
        before={{
          contentFormat: 'richdoc',
          body: 'Old\n',
          content: { bogus: 1 },
        }}
        after={{ contentFormat: 'richdoc', body: 'New\n', content: RICH_AFTER }}
      />
    )
    expect(
      screen.getByText('Compared as Markdown across formats.')
    ).toBeInTheDocument()
  })
})
