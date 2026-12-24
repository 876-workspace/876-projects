/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MobileFact, avatarTone } from './mobile-list.js'

const AVATAR_TONES = [
  'bg-blue',
  'bg-violet',
  'bg-amber',
  'bg-pink',
  'bg-green',
  'bg-teal',
  'bg-slate',
]

describe('MobileFactList', () => {

  it('renders an em dash for an empty-string value', () => {
    render(<MobileFact label="Project lead" value="" />)

    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('avatarTone', () => {
  it('returns the same class for the same seed twice', () => {
    const first = avatarTone('ALP')
    const second = avatarTone('ALP')

    expect(first).toBe(second)
    expect(AVATAR_TONES).toContain(first)
  })
})
