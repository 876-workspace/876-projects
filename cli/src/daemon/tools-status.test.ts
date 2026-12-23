import { describe, expect, it } from 'vitest'

import { emptyRefreshRecord } from './local-tools-refresh.js'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  describeToolsStatus,
  formatToolsStatus,
  readInstalledTools,
  resolveCliCheckout,
} from './tools-status.js'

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
    expect(s.recommendations).toEqual(['eight76 daemon restart'])
    expect(s.restartFailed).toBe(false)
    expect(
      describeToolsStatus({ ...base, running: 'unknown' }).recommendations
    ).toEqual([])
  })

  it('says when the automatic restart into the installed build did not take effect', () => {
    const line = 'automatic restart did not take effect; see daemon.log'
    const status = (running: string, restartAttemptedSha: string | null) =>
      formatToolsStatus(
        describeToolsStatus({
          ...base,
          running,
          refresh: { ...emptyRefreshRecord(), restartAttemptedSha },
        })
      )
    expect(status(B, A)).toContain(line)
    expect(status(B, 'c'.repeat(40))).not.toContain(line)
    expect(status(B, null)).not.toContain(line)
    expect(status(A, A)).not.toContain(line)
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

  it('treats a failure before the build completed as superseded', () => {
    const s = describeToolsStatus({
      ...base,
      installed: { commit: A, builtAt: 500 },
      refresh: {
        ...emptyRefreshRecord(),
        result: 'failed',
        at: 1000,
        error: 'host busy: the heavy lock was not granted',
        buildCompletedAt: 1500,
      },
    })
    expect(s.refreshSuperseded).toBe(true)
  })
})

describe('installed build from the running CLI', () => {
  const checkout = (commit: string) => {
    const root = mkdtempSync(join(tmpdir(), 'cli-co-'))
    const dist = join(root, 'cli', 'dist')
    mkdirSync(dist, { recursive: true })
    writeFileSync(join(dist, 'cli.js'), '')
    writeFileSync(
      join(dist, 'build-info.json'),
      JSON.stringify({
        package: 'cli',
        commit,
        dirty: false,
        sourceHash: 'h',
        builtAt: '2026-01-01T00:00:00.000Z',
      })
    )
    return { root, entry: join(dist, 'cli.js') }
  }

  it('resolves the checkout and build from the CLI entry, not the fixed repo', async () => {
    const other = checkout('c'.repeat(40))
    const fixed = checkout('d'.repeat(40))
    expect(resolveCliCheckout(other.entry)?.repo).toBe(other.root)
    const got = await readInstalledTools(fixed.root, other.entry)
    expect(got.installed?.commit).toBe('c'.repeat(40))
    expect(got.repo).toBe(other.root)
    const fallback = await readInstalledTools(fixed.root, '/nonexistent/x.js')
    expect(fallback.installed?.commit).toBe('d'.repeat(40))
    expect(fallback.repo).toBe(fixed.root)
  })

  it('resolves the checkout when dist is a symlink into cli/.builds', () => {
    const root = mkdtempSync(join(tmpdir(), 'cli-co-'))
    const build = join(root, 'cli', '.builds', 'b1')
    mkdirSync(build, { recursive: true })
    writeFileSync(join(build, 'cli.js'), '')
    writeFileSync(join(build, 'build-info.json'), '{}')
    symlinkSync(join('.builds', 'b1'), join(root, 'cli', 'dist'), 'dir')
    expect(resolveCliCheckout(join(root, 'cli', 'dist', 'cli.js'))).toEqual({
      repo: root,
      pkgDir: join(root, 'cli'),
    })
  })
})
