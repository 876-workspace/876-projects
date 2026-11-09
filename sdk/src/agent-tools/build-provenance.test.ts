import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  checkBuildCurrency,
  computeSourceHash,
  buildCommandFor,
  describeBuildCurrency,
  formatBuildProvenance,
  readBuildInfo,
  readSourceState,
  type BuildInfo,
} from './build-provenance'

let repo: string

function git(...args: string[]) {
  execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
}

function write(path: string, content: string) {
  mkdirSync(join(repo, path, '..'), { recursive: true })
  writeFileSync(join(repo, path), content)
}

function recordBuild(pkg: 'cli' | 'mcp', sourceHash: string) {
  const info: BuildInfo = {
    package: pkg,
    commit: 'abc',
    dirty: false,
    sourceHash,
    builtAt: '2026-11-08T00:00:00.000Z',
  }
  write(`${pkg}/dist/build-info.json`, JSON.stringify(info))
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'build-provenance-'))
  git('init', '-q')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  git('config', 'commit.gpgsign', 'false')
  write('cli/src/cli.ts', 'export const a = 1\n')
  write('mcp/src/index.ts', 'export const b = 1\n')
  write('sdk/src/index.ts', 'export const c = 1\n')
  write('.gitignore', 'dist\n')
  git('add', '.')
  git('commit', '-q', '-m', 'init')
})

afterEach(() => rmSync(repo, { recursive: true, force: true }))

describe('computeSourceHash', () => {
  it('is stable across touch and content-preserving rewrites', () => {
    const before = computeSourceHash(repo)
    const later = new Date(Date.now() + 60_000)
    utimesSync(join(repo, 'cli/src/cli.ts'), later, later)
    expect(computeSourceHash(repo)).toBe(before)
    write('cli/src/cli.ts', 'export const a = 1\n')
    expect(computeSourceHash(repo)).toBe(before)
  })

  it('changes when a tracked file changes and returns when it is restored', () => {
    const before = computeSourceHash(repo)
    write('cli/src/cli.ts', 'export const a = 2\n')
    const edited = computeSourceHash(repo)
    expect(edited).not.toBe(before)
    write('cli/src/cli.ts', 'export const a = 3\n')
    expect(computeSourceHash(repo)).not.toBe(edited)
    write('cli/src/cli.ts', 'export const a = 1\n')
    expect(computeSourceHash(repo)).toBe(before)
  })

  it('changes for untracked, deleted and staged files', () => {
    const before = computeSourceHash(repo)
    write('mcp/src/new.ts', 'export {}\n')
    const untracked = computeSourceHash(repo)
    expect(untracked).not.toBe(before)
    write('mcp/src/new.ts', 'export const x = 1\n')
    expect(computeSourceHash(repo)).not.toBe(untracked)
    unlinkSync(join(repo, 'sdk/src/index.ts'))
    expect(computeSourceHash(repo)).not.toBe(untracked)
  })

  it('ignores files outside the bundled source trees', () => {
    const before = computeSourceHash(repo)
    write('docs/readme.md', 'hello\n')
    write('cli/package.json', '{}\n')
    expect(computeSourceHash(repo)).toBe(before)
  })

  it('reports commit and dirty state for a build', () => {
    const clean = readSourceState(repo)
    expect(clean.dirty).toBe(false)
    expect(clean.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(clean.sourceHash).toBe(computeSourceHash(repo))
    write('cli/src/cli.ts', 'export const a = 9\n')
    expect(readSourceState(repo).dirty).toBe(true)
  })
})

describe('checkBuildCurrency', () => {
  it('is missing without build-info.json', () => {
    expect(checkBuildCurrency(repo, join(repo, 'cli')).status).toBe('missing')
  })

  it('is missing for a malformed build-info.json', () => {
    write('cli/dist/build-info.json', '{"package":"cli"}')
    expect(readBuildInfo(join(repo, 'cli'))).toBeNull()
    expect(checkBuildCurrency(repo, join(repo, 'cli')).status).toBe('missing')
  })

  it('is current, then stale after an edit, never from touch alone', () => {
    recordBuild('cli', computeSourceHash(repo))
    const pkg = join(repo, 'cli')
    expect(checkBuildCurrency(repo, pkg).status).toBe('current')
    const later = new Date(Date.now() + 60_000)
    utimesSync(join(repo, 'cli/src/cli.ts'), later, later)
    expect(checkBuildCurrency(repo, pkg).status).toBe('current')
    write('cli/src/cli.ts', 'export const a = 2\n')
    const result = checkBuildCurrency(repo, pkg)
    expect(result.status).toBe('stale')
    expect(result.info?.package).toBe('cli')
    expect(describeBuildCurrency(result)).toBe(
      'stale — run pnpm agent-tools:build'
    )
  })

  it('is unknown outside a git checkout', () => {
    const plain = mkdtempSync(join(tmpdir(), 'build-provenance-plain-'))
    try {
      const result = checkBuildCurrency(plain, join(plain, 'cli'))
      expect(result.status).toBe('unknown')
      expect(describeBuildCurrency(result)).toBe('unknown (installed package)')
    } finally {
      rmSync(plain, { recursive: true, force: true })
    }
  })

  it.each([
    ['current', 'current'],
    ['missing', 'missing'],
  ] as const)('describes %s', (status, text) => {
    expect(describeBuildCurrency({ status })).toBe(text)
  })
})

describe('formatBuildProvenance', () => {
  it('adds commit, source hash and build time when the bundle records them', () => {
    const info: BuildInfo = {
      package: 'cli',
      commit: '06e5664dedc1c0c9cbe33e4c79038591afcf69f8',
      dirty: true,
      sourceHash: '1a3cfb4661c828d91373ba091761a982016baa9b',
      builtAt: '2026-11-08T19:20:00.000Z',
    }
    expect(formatBuildProvenance({ status: 'current', info })).toBe(
      'current (commit 06e5664, dirty, source 1a3cfb4661c8, built 2026-11-08T19:20:00.000Z)'
    )
    expect(formatBuildProvenance({ status: 'missing' })).toBe('missing')
    expect(buildCommandFor('/repo')).toBe('pnpm --dir /repo agent-tools:build')
  })
})
