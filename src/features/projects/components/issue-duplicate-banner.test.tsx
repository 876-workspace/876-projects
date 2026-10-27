/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  IssueDuplicateBanner,
  type IssueDuplicateNotice,
} from './issue-duplicate-banner.js'

afterEach(cleanup)

describe('IssueDuplicateBanner', () => {
  it('links a duplicate to its canonical issue', () => {
    const notices: IssueDuplicateNotice[] = [
      {
        relation: 'duplicate-of',
        issue: {
          id: 'iss_canonical',
          identifier: 'CONSOLE-12',
          title: 'Canonical issue',
        },
      },
    ]

    render(<IssueDuplicateBanner notices={notices} />)

    expect(screen.getByText('Duplicate of CONSOLE-12')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Open CONSOLE-12/ })
    ).toHaveAttribute('href', '/issues/CONSOLE-12')
  })

  it('shows the canonical issue which was duplicated', () => {
    render(
      <IssueDuplicateBanner
        notices={[
          {
            relation: 'duplicated-by',
            issue: {
              id: 'iss_duplicate',
              identifier: 'CONSOLE-13',
              title: 'Duplicate issue',
            },
          },
        ]}
      />
    )

    expect(screen.getByText('Duplicated by CONSOLE-13')).toBeInTheDocument()
  })

  it('renders nothing without directed duplicate notices', () => {
    const { container } = render(<IssueDuplicateBanner notices={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
