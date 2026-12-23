// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearLastUsageSummaries,
  readLastUsageSummary,
  writeLastUsageSummary,
} from './last-usage-summary'
import { USAGE_FIXTURES, USAGE_NOW } from './usage-fixtures'

const viewer = { orgId: 'org_1', userId: 'usr_1' }
const KEY = '876:usage-summary:org_1:usr_1'
const summary = { ...USAGE_FIXTURES.claudeOnTrack, allUsage: true }
const DAY = 24 * 3600

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('last usage summary', () => {
  it('reads back what was written', () => {
    writeLastUsageSummary(viewer, summary, USAGE_NOW)
    expect(readLastUsageSummary(viewer, USAGE_NOW + 60)).toEqual({
      savedAt: USAGE_NOW,
      summary,
    })
  })

  it('keeps a reading for 24 hours, then removes it', () => {
    writeLastUsageSummary(viewer, summary, USAGE_NOW)
    expect(readLastUsageSummary(viewer, USAGE_NOW + DAY)).not.toBeNull()
    expect(readLastUsageSummary(viewer, USAGE_NOW + DAY + 1)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it.each([
    ['bad JSON', '{'],
    ['an old shape', JSON.stringify({ savedAt: USAGE_NOW, summary: {} })],
    ['another value', 'null'],
  ])('removes %s', (_name, raw) => {
    localStorage.setItem(KEY, raw)
    expect(readLastUsageSummary(viewer, USAGE_NOW)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('works without storage', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'key').mockImplementation(blocked)
    expect(() => {
      writeLastUsageSummary(viewer, summary, USAGE_NOW)
      clearLastUsageSummaries()
    }).not.toThrow()
    expect(readLastUsageSummary(viewer, USAGE_NOW)).toBeNull()
  })

  it('keeps two users and two organizations apart', () => {
    writeLastUsageSummary(viewer, summary, USAGE_NOW)
    expect(
      readLastUsageSummary({ ...viewer, userId: 'usr_2' }, USAGE_NOW)
    ).toBeNull()
    expect(
      readLastUsageSummary({ ...viewer, orgId: 'org_2' }, USAGE_NOW)
    ).toBeNull()
  })

  it('clears every summary and nothing else', () => {
    localStorage.setItem('theme', 'dark')
    writeLastUsageSummary(viewer, summary, USAGE_NOW)
    writeLastUsageSummary({ ...viewer, userId: 'usr_2' }, summary, USAGE_NOW)
    clearLastUsageSummaries()
    expect(localStorage.length).toBe(1)
    expect(localStorage.getItem('theme')).toBe('dark')
  })
})
