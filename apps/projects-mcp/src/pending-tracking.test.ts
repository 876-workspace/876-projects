import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  buildSourceRef,
  resolveTrackingRoot,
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
    const { path, record, created } = writePendingTracking({
      root,
      harness: 'muse-code',
      session: '20261012',
      summary: 'Tracking reliability',
      projectHint: 'PROJ',
      now: new Date('2026-10-12T00:00:00Z'),
    })

    expect(created).toBe(true)
    expect(dirname(path)).toBe(join(root, '.876/pending-tracking'))
    expect(basename(path)).toMatch(
      /^20261012-tracking-reliability-[0-9a-f]{10}\.json$/
    )
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk).toEqual({ ...record })
    expect(onDisk.version).toBe(1)
    expect(onDisk.issueHint).toBeNull()
    expect(onDisk.areasChanged).toEqual([])
  })

  it('gives different sessions different files for the same summary', () => {
    const root = mkdtempSync(join(tmpdir(), 'pending-tracking-'))
    const first = writePendingTracking({
      root,
      harness: 'muse-code',
      session: 'session-a',
      summary: 'Shared brief',
      now: new Date('2026-10-12T00:00:00Z'),
    })
    const second = writePendingTracking({
      root,
      harness: 'codex-cli',
      session: 'session-b',
      summary: 'Shared brief',
      now: new Date('2026-10-12T00:00:00Z'),
    })

    expect(first.path).not.toBe(second.path)
    expect(first.record.sourceRef).not.toBe(second.record.sourceRef)
    expect(JSON.parse(readFileSync(first.path, 'utf8')).sourceRef).toBe(
      first.record.sourceRef
    )
    expect(JSON.parse(readFileSync(second.path, 'utf8')).sourceRef).toBe(
      second.record.sourceRef
    )
  })

  it('merges repeat writes instead of erasing accumulated evidence', () => {
    const root = mkdtempSync(join(tmpdir(), 'pending-tracking-'))
    const input = {
      root,
      harness: 'muse-code',
      session: 'session-a',
      summary: 'Shared brief',
      now: new Date('2026-10-12T00:00:00Z'),
    }
    const first = writePendingTracking({
      ...input,
      areasChanged: ['a.ts'],
      verification: ['unit-test'],
    })
    const second = writePendingTracking({
      ...input,
      areasChanged: ['b.ts'],
      projectHint: 'PROJ',
    })

    expect(second.path).toBe(first.path)
    expect(second.created).toBe(false)
    expect(second.record.areasChanged).toEqual(['a.ts', 'b.ts'])
    expect(second.record.verification).toEqual(['unit-test'])
    expect(second.record.projectHint).toBe('PROJ')
  })

  it('requires a summary', () => {
    const root = mkdtempSync(join(tmpdir(), 'pending-tracking-'))
    expect(() =>
      writePendingTracking({ root, harness: 'x', session: 'y', summary: '  ' })
    ).toThrow('A summary is required.')
  })
})

describe('resolveTrackingRoot', () => {
  it('finds the repository root from a nested package directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'tracking-root-'))
    mkdirSync(join(root, '.git'))
    const nested = join(root, 'apps', 'projects-mcp')
    mkdirSync(nested, { recursive: true })

    expect(resolveTrackingRoot(nested)).toBe(root)
  })

  it('finds a worktree root marked by a .git file', () => {
    const root = mkdtempSync(join(tmpdir(), 'tracking-worktree-'))
    writeFileSync(join(root, '.git'), 'gitdir: /elsewhere/worktrees/x\n')
    const nested = join(root, 'apps', 'projects')
    mkdirSync(nested, { recursive: true })

    expect(resolveTrackingRoot(nested)).toBe(root)
  })

  it('falls back to the start directory when no root marker exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tracking-bare-'))

    expect(resolveTrackingRoot(dir)).toBe(dir)
  })
})
