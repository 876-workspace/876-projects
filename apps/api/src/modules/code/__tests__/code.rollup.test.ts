import { describe, expect, it } from 'vitest'
import {
  computeChecksRollup,
  computeReviewRollup,
  isPreviewDisplayed,
  PREVIEW_DISPLAY_SECONDS,
} from '../code.rollup.js'
import { classifyPreviewUrl } from '../code.events.js'

const human = (state: string) => ({ state, bot: false })

describe('review rollup', () => {
  it('normalizes latest reviewer states', () => {
    expect(computeReviewRollup([])).toBe('NONE')
    expect(computeReviewRollup([human('PENDING')])).toBe('PENDING')
    expect(computeReviewRollup([human('APPROVED'), human('PENDING')])).toBe(
      'APPROVED'
    )
    expect(computeReviewRollup([human('CHANGES_REQUESTED')])).toBe(
      'CHANGES_REQUESTED'
    )
    expect(
      computeReviewRollup([human('APPROVED'), human('CHANGES_REQUESTED')])
    ).toBe('MIXED')
    expect(computeReviewRollup([human('DISMISSED'), human('COMMENTED')])).toBe(
      'NONE'
    )
  })
  it('lists but does not count automated reviewers', () => {
    expect(computeReviewRollup([{ state: 'APPROVED', bot: true }])).toBe('NONE')
  })
})

describe('checks rollup', () => {
  it('prioritizes failing, pending, cancelled', () => {
    expect(computeChecksRollup([])).toBe('UNKNOWN')
    expect(computeChecksRollup(['PASSING', 'PENDING'])).toBe('PENDING')
    expect(computeChecksRollup(['PASSING', 'FAILING', 'PENDING'])).toBe(
      'FAILING'
    )
    expect(computeChecksRollup(['PASSING', 'CANCELLED'])).toBe('CANCELLED')
    expect(computeChecksRollup(['PASSING', 'PASSING'])).toBe('PASSING')
  })
})

describe('preview links', () => {
  it('accepts only known hosting providers and strips query tokens', () => {
    expect(
      classifyPreviewUrl('https://app-git-x.vercel.app/p?token=1#h')
    ).toEqual({
      provider: 'vercel',
      url: 'https://app-git-x.vercel.app/p',
    })
    expect(classifyPreviewUrl('https://x.netlify.app')?.provider).toBe(
      'netlify'
    )
    expect(classifyPreviewUrl('https://x.pages.dev')?.provider).toBe(
      'cloudflare'
    )
    expect(classifyPreviewUrl('https://main.d1.amplifyapp.com')?.provider).toBe(
      'amplify'
    )
    expect(classifyPreviewUrl('http://x.vercel.app')).toBeNull()
    expect(classifyPreviewUrl('https://vercel.app.evil.com')).toBeNull()
    expect(classifyPreviewUrl('https://u:p@x.vercel.app')).toBeNull()
  })
  it('stops displaying after 30 days of inactivity', () => {
    expect(isPreviewDisplayed(1000, 1000 + PREVIEW_DISPLAY_SECONDS)).toBe(true)
    expect(isPreviewDisplayed(1000, 1001 + PREVIEW_DISPLAY_SECONDS)).toBe(false)
  })
})
