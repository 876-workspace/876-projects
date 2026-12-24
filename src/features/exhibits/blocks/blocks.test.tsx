// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDocRichText } from '@876/projects/richdoc'
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { formatPointInTime } from '../time.js'
import ArchitectureBlock from './architecture.js'
import { ChangeSummaryBlock } from './changes.js'
import TimelineBlock from './timeline.js'

afterEach(cleanup)

const t = (text: string): RichDocRichText => [{ type: 'text', text }]

function view(node: ReactNode) {
  return render(<>{node}</>)
}

describe('upgraded block data coverage', () => {

  it('timeline: unsafe links render as text', () => {
    view(
      <TimelineBlock
        data={{
          entries: [
            {
              label: [
                {
                  type: 'text',
                  text: 'evil',
                  marks: [{ type: 'link', href: 'javascript:alert(1)' }],
                },
              ],
            },
          ],
        }}
      />
    )
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('evil')).toBeInTheDocument()
  })

  it('change-summary: every change under its kind, with title', () => {
    view(
      <ChangeSummaryBlock
        data={{
          title: t('v2'),
          changes: [
            { kind: 'removed', summary: t('Old path') },
            { kind: 'added', summary: t('Slash menu') },
            { kind: 'fixed', summary: t('Caret') },
            { kind: 'changed', summary: t('Button') },
            { kind: 'added', summary: t('Second add') },
          ],
        }}
      />
    )
    expect(screen.getByText('v2')).toBeInTheDocument()
    for (const text of [
      'Old path',
      'Slash menu',
      'Caret',
      'Button',
      'Second add',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    const headings = screen.getAllByRole('heading', { level: 4 })
    expect(headings.map((h) => h.textContent)).toEqual([
      'Added 2',
      'Changed 1',
      'Fixed 1',
      'Removed 1',
    ])
  })
})

describe('architecture', () => {
  const data = {
    title: t('Export flow'),
    summary: t('Browser polls.'),
    nodes: [
      { key: 'user', label: 'Analyst', kind: 'actor' as const },
      { key: 'api', label: 'Exports API', kind: 'service' as const },
      { key: 'db', label: 'Reports database', kind: 'store' as const },
      { key: 'mail', label: 'Email provider', kind: 'external' as const },
      { key: 'plain', label: 'No kind' },
    ],
    flows: [
      { from: 'user', to: 'api', label: 'POST /exports' },
      { from: 'api', to: 'db', label: 'Read' },
      { from: 'api', to: 'db', label: 'Write' },
      { from: 'api', to: 'mail' },
      { from: 'api', to: 'plain' },
    ],
  }

  it('renders every node, kind, edge and edge label', () => {
    const { container } = view(<ArchitectureBlock data={data} />)
    expect(screen.getByText('Export flow')).toBeInTheDocument()
    expect(screen.getByText('Browser polls.')).toBeInTheDocument()
    const nodes = container.querySelectorAll('g.fl-node')
    expect(nodes).toHaveLength(5)
    expect([...nodes].map((n) => n.getAttribute('data-kind')).sort()).toEqual([
      'actor',
      'external',
      'none',
      'service',
      'store',
    ])
    expect(container.querySelectorAll('g.fl-edge')).toHaveLength(5)
    for (const label of ['POST /exports', 'Read', 'Write']) {
      expect(container.querySelector('svg')).toHaveTextContent(label)
    }
    // Both parallel edges between the same pair survive.
    expect(container.querySelector('svg')).toHaveTextContent('Read')
  })

  it('makes nodes keyboard-focusable with descriptive names', () => {
    const { container } = view(<ArchitectureBlock data={data} />)
    const nodes = [...container.querySelectorAll<SVGGElement>('g.fl-node')]
    for (const node of nodes) expect(node).toHaveAttribute('tabindex', '0')
    const api = nodes.find((n) =>
      n.getAttribute('aria-label')?.startsWith('Exports API')
    )!
    expect(api.getAttribute('aria-label')).toContain(
      'sends to Reports database (Read)'
    )
    expect(api.getAttribute('aria-label')).toContain(
      'receives from Analyst (POST /exports)'
    )
  })
})

describe('formatPointInTime', () => {
  it('shows Unix seconds as a UTC date and anything else as the raw number', () => {
    expect(formatPointInTime(1793145600)).toEqual({
      text: '2026-10-28',
      iso: '2026-10-28T00:00:00.000Z',
    })
    expect(formatPointInTime(0)).toEqual({ text: 'At 0', iso: null })
    expect(formatPointInTime(12)).toEqual({ text: 'At 12', iso: null })
    // Milliseconds would be year 58000+, so it is not guessed at.
    expect(formatPointInTime(1793145600000).iso).toBeNull()
  })
})
