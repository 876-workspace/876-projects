import { describe, expect, it } from 'vitest'
import {
  canTransitionRelease,
  compareReleaseVersions,
  isValidReleaseVersion,
  proposeReleaseVersion,
  type ReleaseStatus,
} from '../release-versions.js'
import { behindCount, breakingAvailable } from '../release-units.service.js'

describe('isValidReleaseVersion', () => {
  it('accepts 0.x.y and alpha/beta prereleases', () => {
    for (const v of ['0.0.0', '0.1.0', '0.12.34', '0.1.0-alpha.0', '0.1.0-beta.12'])
      expect(isValidReleaseVersion(v), v).toBe(true)
  })

  it('rejects 1.x, leading zeros, v prefixes and other prereleases', () => {
    for (const v of [
      '1.0.0',
      '0.1',
      '0.01.0',
      '0.1.00',
      'v0.1.0',
      '0.1.0-rc.1',
      '0.1.0-alpha',
      '0.1.0-alpha.01',
      '0.1.0+build',
      '',
    ])
      expect(isValidReleaseVersion(v), v).toBe(false)
  })
})

describe('compareReleaseVersions', () => {
  it('orders numerically and puts a prerelease before its release', () => {
    const sorted = ['0.10.0', '0.2.0', '0.2.0-beta.1', '0.2.0-alpha.3', '0.2.0-alpha.10']
      .sort(compareReleaseVersions)
    expect(sorted).toEqual([
      '0.2.0-alpha.3',
      '0.2.0-alpha.10',
      '0.2.0-beta.1',
      '0.2.0',
      '0.10.0',
    ])
  })
})

describe('proposeReleaseVersion', () => {
  const patch = { bump: 'patch', breaking: false }

  it('proposes 0.1.0 for the first release ever', () => {
    expect(
      proposeReleaseVersion({ releasedVersions: [], existingVersions: [], entries: [patch] })
    ).toBe('0.1.0')
  })

  it('bumps the patch of the latest released version', () => {
    expect(
      proposeReleaseVersion({
        releasedVersions: ['0.1.0', '0.1.4', '0.1.2'],
        existingVersions: ['0.1.0', '0.1.4', '0.1.2'],
        entries: [patch],
      })
    ).toBe('0.1.5')
  })

  it('bumps the minor for a breaking entry or a minor bump', () => {
    for (const entry of [
      { bump: 'patch', breaking: true },
      { bump: 'minor', breaking: false },
    ])
      expect(
        proposeReleaseVersion({
          releasedVersions: ['0.3.7'],
          existingVersions: ['0.3.7'],
          entries: [patch, entry],
        })
      ).toBe('0.4.0')
  })

  it('ignores prereleases and unreleased drafts when finding the latest release', () => {
    expect(
      proposeReleaseVersion({
        releasedVersions: ['0.2.0', '0.3.0-alpha.0'],
        existingVersions: ['0.2.0', '0.3.0-alpha.0', '0.2.1'],
        entries: [patch],
      })
    ).toBe('0.2.1')
  })

  it('numbers prereleases after the existing ones for the same base', () => {
    const base = {
      releasedVersions: ['0.2.0'],
      entries: [patch],
      pre: 'alpha' as const,
    }
    expect(proposeReleaseVersion({ ...base, existingVersions: ['0.2.0'] })).toBe(
      '0.2.1-alpha.0'
    )
    expect(
      proposeReleaseVersion({
        ...base,
        existingVersions: ['0.2.0', '0.2.1-alpha.0', '0.2.1-alpha.1', '0.2.1-beta.0'],
      })
    ).toBe('0.2.1-alpha.2')
  })
})

describe('canTransitionRelease', () => {
  const statuses: ReleaseStatus[] = ['draft', 'candidate', 'released', 'withdrawn']
  it('allows exactly draft→candidate→released and withdrawal from any live state', () => {
    const allowed = new Set([
      'draft>candidate',
      'candidate>released',
      'draft>withdrawn',
      'candidate>withdrawn',
      'released>withdrawn',
    ])
    for (const from of statuses)
      for (const to of statuses)
        expect(canTransitionRelease(from, to), `${from}>${to}`).toBe(
          allowed.has(`${from}>${to}`)
        )
  })
})

describe('consumer derivations', () => {
  it('counts released stable versions newer than the installed one', () => {
    expect(behindCount('0.2.0', ['0.1.0', '0.2.0', '0.2.1', '0.3.0', '0.4.0-alpha.0'])).toBe(2)
    expect(behindCount('0.3.0', ['0.3.0'])).toBe(0)
  })

  it('flags a breaking release newer than the installed version only', () => {
    const released = [
      { version: '0.2.0', breaking: true },
      { version: '0.3.0', breaking: false },
    ]
    expect(breakingAvailable('0.1.0', released)).toBe(true)
    expect(breakingAvailable('0.2.0', released)).toBe(false)
  })
})
