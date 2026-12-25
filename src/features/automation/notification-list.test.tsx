// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { NotificationList } from './notification-list.js'
import type { ProjectNotification } from './types.js'

function makeNotification(
  overrides?: Partial<ProjectNotification>
): ProjectNotification {
  return {
    object: 'projects.notification',
    id: 'notif_1',
    subjectType: 'work-item',
    subjectId: 'wi_1',
    title: 'Review requested',
    body: 'Alice asked for a review',
    read: false,
    createdAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

const HREF_FOR = { 'work-item': '/work', goal: '/goals' }

function mobileList(container: HTMLElement): HTMLElement {
  const list = container.querySelector('ul')
  if (!list) throw new Error('Expected a mobile list')
  return list as HTMLElement
}

function desktopList(): HTMLElement {
  const list = document.querySelector('[data-slot="notification-list"]')
  if (!list) throw new Error('Expected the desktop list')
  return list as HTMLElement
}

describe('NotificationList', () => {
  afterEach(cleanup)

  it('encodes the subject id', () => {
    render(
      <NotificationList
        notifications={[makeNotification({ subjectId: 'wi/1 2' })]}
        hrefFor={HREF_FOR}
      />
    )

    expect(
      screen.getByRole('link', { name: 'Review requested' })
    ).toHaveAttribute('href', '/work/wi%2F1%202')
  })

  it('renders plain text when the subject type has no base href', () => {
    const { container } = render(
      <NotificationList
        notifications={[
          makeNotification({ subjectType: 'budget', subjectId: 'b_1' }),
        ]}
        hrefFor={HREF_FOR}
      />
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(within(mobileList(container)).queryByRole('link')).toBeNull()
    expect(
      within(desktopList()).getByText('Review requested')
    ).toBeInTheDocument()
  })

  it('renders the created date', () => {
    const { container } = render(
      <NotificationList
        notifications={[makeNotification()]}
        hrefFor={HREF_FOR}
      />
    )

    expect(
      within(mobileList(container)).getByText('Mar 4, 2026')
    ).toBeInTheDocument()
    expect(within(desktopList()).getByText('Mar 4, 2026')).toBeInTheDocument()
  })
})
