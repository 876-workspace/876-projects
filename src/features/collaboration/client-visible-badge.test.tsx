// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ClientVisibleBadge } from './client-visible-badge.js'

describe('ClientVisibleBadge', () => {
  afterEach(cleanup)

  it('renders nothing when clientVisible is false', () => {
    const { container } = render(<ClientVisibleBadge clientVisible={false} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('adds the badge when visibility is granted', () => {
    const { rerender } = render(<ClientVisibleBadge clientVisible={false} />)

    rerender(<ClientVisibleBadge clientVisible={true} />)

    expect(screen.getByText('Client visible')).toHaveAttribute(
      'data-slot',
      'badge'
    )
  })
})
