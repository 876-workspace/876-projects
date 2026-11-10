/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BriefSizeBadge } from './brief-size-badge.js'

describe('BriefSizeBadge', () => {
  it('renders nothing for null or undefined', () => {
    const { container: c1 } = render(<BriefSizeBadge size={null} />)
    expect(c1).toBeEmptyDOMElement()

    const { container: c2 } = render(<BriefSizeBadge size={undefined} />)
    expect(c2).toBeEmptyDOMElement()
  })

  it('renders Small brief badge for small / S', () => {
    const { unmount } = render(<BriefSizeBadge size="small" />)
    const badge = screen.getByLabelText('Small brief')
    expect(badge).toBeInTheDocument()
    expect(badge).toHaveTextContent('S')
    expect(badge).toHaveAttribute('title', 'Small brief')
    unmount()

    render(<BriefSizeBadge size="S" />)
    const badgeS = screen.getByLabelText('Small brief')
    expect(badgeS).toBeInTheDocument()
    expect(badgeS).toHaveTextContent('S')
    expect(badgeS).toHaveAttribute('title', 'Small brief')
  })

  it('renders Medium brief badge for medium / M', () => {
    const { unmount } = render(<BriefSizeBadge size="medium" />)
    const badge = screen.getByLabelText('Medium brief')
    expect(badge).toBeInTheDocument()
    expect(badge).toHaveTextContent('M')
    expect(badge).toHaveAttribute('title', 'Medium brief')
    unmount()

    render(<BriefSizeBadge size="M" />)
    const badgeM = screen.getByLabelText('Medium brief')
    expect(badgeM).toBeInTheDocument()
    expect(badgeM).toHaveTextContent('M')
    expect(badgeM).toHaveAttribute('title', 'Medium brief')
  })

  it('renders Large brief badge for large / L', () => {
    const { unmount } = render(<BriefSizeBadge size="large" />)
    const badge = screen.getByLabelText('Large brief')
    expect(badge).toBeInTheDocument()
    expect(badge).toHaveTextContent('L')
    expect(badge).toHaveAttribute('title', 'Large brief')
    unmount()

    render(<BriefSizeBadge size="L" />)
    const badgeL = screen.getByLabelText('Large brief')
    expect(badgeL).toBeInTheDocument()
    expect(badgeL).toHaveTextContent('L')
    expect(badgeL).toHaveAttribute('title', 'Large brief')
  })
})
