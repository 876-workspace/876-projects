// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { FollowButton } from './follow-button.js'

describe('FollowButton', () => {
  afterEach(cleanup)

  it('renders Following with aria-pressed true when following', () => {
    render(<FollowButton following={true} action="/follow" />)

    const button = screen.getByRole('button', { name: 'Following' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
  })

  it('submits the opposite of the current following state', () => {
    render(<FollowButton following={true} action="/follow" />)

    const input = document.querySelector('input[name="following"]')
    expect(input).toHaveAttribute('value', 'false')
  })
})
