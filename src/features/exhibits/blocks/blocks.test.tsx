// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import type { RichDocRichText } from '@876/projects/richdoc'
import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { formatPointInTime } from '../time.js'
import ApiSampleBlock from './api-sample.js'
import ArchitectureBlock from './architecture.js'
import { BeforeAfterBlock, ChangeSummaryBlock } from './changes.js'
import { AcceptanceCriteriaBlock, VerificationBlock } from './checks.js'
import ComparisonBlock from './comparison.js'
import { AssumptionBlock, DecisionBlock, RiskBlock } from './judgement.js'
import SequenceBlock from './sequence.js'
import TimelineBlock from './timeline.js'

afterEach(cleanup)

const t = (text: string): RichDocRichText => [{ type: 'text', text }]
const marked: RichDocRichText = [
  { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
  { type: 'text', text: ' and ' },
  { type: 'text', text: 'code', marks: [{ type: 'code' }] },
  { type: 'text', text: ' ' },
  { type: 'mention', userId: 'u1', label: 'Ada' },
  { type: 'text', text: ' ' },
  {
    type: 'text',
    text: 'safe link',
    marks: [{ type: 'link', href: 'https://example.com/a' }],
  },
]

function view(node: ReactNode) {
  return render(<>{node}</>)
}

describe('upgraded block data coverage', () => {
  it('timeline: title, labels, dates, statuses', () => {
    view(
      <TimelineBlock
        data={{
          title: t('Rollout'),
          entries: [
            { label: t('Alpha'), at: 1788400000, status: 'done' },
            { label: t('Beta'), at: 14, status: 'active' },
            { label: marked, status: 'upcoming' },
            { label: t('Open ended') },
          ],
        }}
      />
    )
    expect(screen.getByText('Rollout')).toBeInTheDocument()
    expect(screen.getByText('2026-09-03')).toHaveAttribute('datetime')
    // An `at` outside the Unix-seconds range is never shown as a date.
    expect(screen.getByText('At 14')).toBeInTheDocument()
    for (const word of ['Done', 'Active', 'Upcoming']) {
      expect(screen.getByText(word)).toBeInTheDocument()
    }
    expect(screen.getByText('Open ended')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByText('@Ada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'safe link' })).toHaveAttribute(
      'href',
      'https://example.com/a'
    )
  })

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

  it('implementation-sequence: numbering, label, detail, status, title', () => {
    view(
      <SequenceBlock
        data={{
          title: t('Build order'),
          steps: [
            { label: t('One'), detail: t('Detail one'), status: 'done' },
            { label: marked, status: 'active' },
            { label: t('Three') },
          ],
        }}
      />
    )
    expect(screen.getByText('Build order')).toBeInTheDocument()
    expect(screen.getByText('Detail one')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Three')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('comparison: title, headings and every item per column', () => {
    view(
      <ComparisonBlock
        data={{
          title: t('Engines'),
          columns: [
            { heading: t('A'), items: [t('Fast'), t('Cheap')] },
            { heading: t('B'), items: [] },
            { heading: t('C'), items: [marked] },
          ],
        }}
      />
    )
    expect(screen.getByText('Engines')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(3)
    for (const text of ['Fast', 'Cheap']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.getByText('bold')).toBeInTheDocument()
  })

  it('decision: title, status, content, decider and date', () => {
    view(
      <DecisionBlock
        data={{
          title: t('Use the queue'),
          status: 'accepted',
          content: t('Because retries.'),
          decidedBy: 'Ada',
          decidedAt: 1793145600,
        }}
      />
    )
    expect(screen.getByText('Use the queue')).toBeInTheDocument()
    expect(screen.getByText('Accepted')).toBeInTheDocument()
    expect(screen.getByText('Because retries.')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('2026-10-28')).toBeInTheDocument()
  })

  it('decision: every status has a visible word', () => {
    for (const status of [
      'proposed',
      'accepted',
      'rejected',
      'superseded',
    ] as const) {
      const { unmount } = view(
        <DecisionBlock data={{ title: t('T'), status, content: t('C') }} />
      )
      expect(
        screen.getByText(status.charAt(0).toUpperCase() + status.slice(1))
      ).toBeInTheDocument()
      unmount()
    }
  })

  it('risk: title, severity, content and mitigation', () => {
    view(
      <RiskBlock
        data={{
          title: t('Memory'),
          severity: 'critical',
          content: t('Pages buffer.'),
          mitigation: marked,
        }}
      />
    )
    expect(screen.getByText('Memory')).toBeInTheDocument()
    expect(screen.getByText('Critical')).toBeInTheDocument()
    expect(screen.getByText('Pages buffer.')).toBeInTheDocument()
    expect(screen.getByText('Mitigation')).toBeInTheDocument()
    expect(screen.getByText('bold')).toBeInTheDocument()
  })

  it('assumption: kind, status and content', () => {
    view(
      <AssumptionBlock
        data={{ kind: 'unknown', status: 'invalidated', content: t('Maybe?') }}
      />
    )
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(screen.getByText('Invalidated')).toBeInTheDocument()
    expect(screen.getByText('Maybe?')).toBeInTheDocument()
  })

  it('acceptance-criteria and verification: every item with its status', () => {
    const statuses = ['pending', 'passed', 'failed', 'waived'] as const
    const items = statuses.map((status, i) => ({
      id: `i${i}`,
      content: t(`Item ${status}`),
      status,
    }))
    view(<AcceptanceCriteriaBlock data={{ items }} />)
    const list = screen.getByRole('list')
    expect(within(list).getAllByRole('listitem')).toHaveLength(4)
    for (const status of statuses) {
      expect(screen.getByText(`Item ${status}`)).toBeInTheDocument()
      expect(
        screen.getByText(status.charAt(0).toUpperCase() + status.slice(1))
      ).toBeInTheDocument()
    }
    expect(screen.getByText('Acceptance criteria')).toBeInTheDocument()
    cleanup()
    view(
      <VerificationBlock
        data={{
          items: [{ id: 'v1', content: t('Suite'), status: 'skipped' }],
        }}
      />
    )
    expect(screen.getByText('Verification')).toBeInTheDocument()
    expect(screen.getByText('Skipped')).toBeInTheDocument()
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

  it('before-after: labels default and override', () => {
    view(
      <BeforeAfterBlock
        data={{
          title: t('Migration'),
          before: { content: t('Textarea') },
          after: { label: 'Now', content: t('Rich editor') },
        }}
      />
    )
    expect(screen.getByText('Migration')).toBeInTheDocument()
    expect(screen.getByText('Before')).toBeInTheDocument()
    expect(screen.getByText('Now')).toBeInTheDocument()
    expect(screen.getByText('Textarea')).toBeInTheDocument()
    expect(screen.getByText('Rich editor')).toBeInTheDocument()
  })

  it('api-sample: title, method, endpoint, request and response', () => {
    view(
      <ApiSampleBlock
        data={{
          title: t('Create'),
          method: 'POST',
          endpoint: '/api/v1/x',
          language: 'json',
          request: '{"a":1}',
          response: '{"ok":true}',
        }}
      />
    )
    expect(screen.getByText('Create')).toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(screen.getByText('/api/v1/x')).toBeInTheDocument()
    expect(screen.getByText('{"a":1}')).toBeInTheDocument()
    expect(screen.getByText('{"ok":true}')).toBeInTheDocument()
    expect(screen.getByText('request')).toBeInTheDocument()
    expect(screen.getByText('response')).toBeInTheDocument()
  })

  it('api-sample: omits absent parts', () => {
    const { container } = view(<ApiSampleBlock data={{ request: 'x' }} />)
    expect(container.querySelector('.ex-request-line')).toBeNull()
    expect(screen.queryByText('response')).toBeNull()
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

  it('offers a text list of every node and flow', () => {
    const { container } = view(<ArchitectureBlock data={data} />)
    const list = container.querySelector('ul.ex-sr-only')!
    expect(list.querySelectorAll('li')).toHaveLength(10)
    expect(list).toHaveTextContent('Analyst to Exports API: POST /exports')
    expect(list).toHaveTextContent('Exports API to Email provider')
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
