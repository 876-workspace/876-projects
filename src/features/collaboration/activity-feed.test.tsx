// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ActivityFeed } from './activity-feed.js'
import type { ActivityItem } from './types.js'

function makeItem(overrides?: Partial<ActivityItem>): ActivityItem {
  return {
    object: 'projects.activity',
    id: 'act_1',
    kind: 'work-item.created',
    subjectType: 'work-item',
    subjectId: 'wi_1',
    subjectLabel: 'Fix login',
    actorLabel: 'Alice',
    summary: 'Alice created the item',
    createdAt: Date.UTC(2026, 2, 4, 12) / 1000,
    ...overrides,
  }
}

const HREF_BASES = {
  project: '/projects',
  goal: '/goals',
  'work-item': '/work',
  timesheet: '/timesheets',
  'automation-run': '/runs',
  discussion: '/discussions',
} as const

describe('ActivityFeed', () => {
  afterEach(cleanup)

  it('groups items by UTC day under a heading', () => {
    render(
      <ActivityFeed
        items={[
          makeItem({ createdAt: Date.UTC(2026, 2, 4, 12) / 1000 }),
          makeItem({ id: 'act_2', createdAt: Date.UTC(2026, 2, 4, 23) / 1000 }),
        ]}
        hrefBases={HREF_BASES}
        nextHref={null}
      />
    )

    const group = screen.getByRole('region', { name: 'Mar 4, 2026' })
    const heading = within(group).getByRole('heading', { name: 'Mar 4, 2026' })
    expect(heading).toBeInTheDocument()
    expect(within(group).getAllByRole('listitem')).toHaveLength(2)
  })

  it('renders one group per UTC day', () => {
    render(
      <ActivityFeed
        items={[
          makeItem({ createdAt: Date.UTC(2026, 2, 4) / 1000 }),
          makeItem({ id: 'act_2', createdAt: Date.UTC(2026, 2, 5) / 1000 }),
        ]}
        hrefBases={HREF_BASES}
        nextHref={null}
      />
    )

    expect(
      screen.getByRole('region', { name: 'Mar 4, 2026' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('region', { name: 'Mar 5, 2026' })
    ).toBeInTheDocument()
  })

  it('links each subject with a trimmed base and encoded id', () => {
    render(
      <ActivityFeed
        items={[makeItem({ subjectId: 'wi/1 2' })]}
        hrefBases={{ ...HREF_BASES, 'work-item': '/work/' }}
        nextHref={null}
      />
    )

    expect(screen.getByRole('link', { name: 'Fix login' })).toHaveAttribute(
      'href',
      '/work/wi%2F1%202'
    )
  })
})
