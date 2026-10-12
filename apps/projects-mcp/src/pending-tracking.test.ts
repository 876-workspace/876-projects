import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  buildSourceRef,
  slugifySummary,
  writePendingTracking,
} from './pending-tracking'

describe('pending-tracking helper', () => {
  it('builds a stable source ref from harness, session, and slug', () => {
    expect(
      buildSourceRef({
        harness: 'muse-code',
        session: '20261012',
        slug: 'tracking-reliability',
      })
    ).toBe('pending:muse-code:20261012:tracking-reliability')
  })

  it('slugifies summaries into safe filename segments', () => {
    expect(slugifySummary('Tracking Reliability & MCP Integration!')).toBe(
      'tracking-reliability-mcp-integration'
    )
  })

  it('writes a valid reconciliation note without fabricating IDs', () => {
    const root = mkdtempSync(join(tmpdir(), 'pending-tracking-'))
    const { path, record } = writePendingTracking({
      root,
      harness: 'muse-code',
      session: '20261012',
      summary: 'Tracking reliability',
      projectHint: 'PROJ',
      now: new Date('2026-10-12T00:00:00Z'),
    })

    expect(path).toContain(
      '.876/pending-tracking/20261012-tracking-reliability.json'
    )
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk).toEqual({ ...record })
    expect(onDisk.version).toBe(1)
    expect(onDisk.issueHint).toBeNull()
    expect(onDisk.areasChanged).toEqual([])
  })

  it('requires a summary', () => {
    const root = mkdtempSync(join(tmpdir(), 'pending-tracking-'))
    expect(() =>
      writePendingTracking({ root, harness: 'x', session: 'y', summary: '  ' })
    ).toThrow('A summary is required.')
  })
})
