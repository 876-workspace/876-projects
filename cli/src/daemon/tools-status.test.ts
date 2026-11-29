import { describe, expect, it } from 'vitest'

import { emptyRefreshRecord } from './local-tools-refresh.js'
import { describeToolsStatus, formatToolsStatus } from './tools-status.js'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const base = {
  running: A,
  installed: { commit: A, builtAt: 2000 },
  originMain: A,
  refresh: emptyRefreshRecord(),
  repo: '/r',
}

describe('describeToolsStatus', () => {
  it('shows installed, running and refresh as separate facts and recommends nothing when current', () => {
    const s = describeToolsStatus({
      ...base,
      refresh: { ...emptyRefreshRecord(), result: 'ok', builtSha: B, at: 1 },
    })
    expect(s.recommendations).toEqual([])
    const lines = formatToolsStatus(s)
    expect(lines[0]).toBe(`installed tools build: ${A.slice(0, 12)}`)
    expect(lines[1]).toBe(`running daemon build: ${A.slice(0, 12)}`)
    expect(lines[2]).toContain(`last scheduled refresh: built ${B.slice(0, 12)}`)
  })

  it('recommends a rebuild only when installed differs from origin/main', () => {
    expect(
      describeToolsStatus({ ...base, originMain: B }).recommendations
    ).toEqual(['pnpm --dir /r agent-tools:build'])
    expect(
      describeToolsStatus({ ...base, originMain: null }).recommendations
    ).toEqual([])
  })

  it('recommends a daemon restart when the running build differs from the installed one', () => {
    const s = describeToolsStatus({ ...base, running: B })
    expect(s.recommendations).toEqual(['eight76 daemon stop && eight76 daemon start'])
    expect(
      describeToolsStatus({ ...base, running: 'unknown' }).recommendations
    ).toEqual([])
  })

  it('does not present a failed refresh older than a later build as current', () => {
    const failed = {
      ...emptyRefreshRecord(),
      result: 'failed' as const,
      at: 1000,
      error: 'host busy: the heavy lock was not granted',
      builtSha: B,
    }
    const s = describeToolsStatus({ ...base, refresh: failed })
    expect(s.refreshSuperseded).toBe(true)
    expect(s.lastRefresh).toContain('superseded')
    expect(s.recommendations).toEqual([])
    const newer = describeToolsStatus({
      ...base,
      installed: { commit: A, builtAt: 500 },
      refresh: failed,
    })
    expect(newer.refreshSuperseded).toBe(false)
  })
})
