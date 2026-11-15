import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  changesetsByPackage,
  isolateChangesetsForPackages,
  parseChangesetMarkdown,
  readChangesets,
} from './changesets.js'

const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function makeRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eight76-changesets-test-'))
  tempDirs.push(dir)
  fs.mkdirSync(path.join(dir, '.changeset'), { recursive: true })
  return dir
}

describe('changesets', () => {
  it('parses front matter and summary per package without external deps', () => {
    const parsed = parseChangesetMarkdown(
      `---\n"@876/a": patch\n'@876/b': minor\n---\n\nAdd new feature and fix bug.\n`,
      'happy-fox.md'
    )
    expect(parsed.packages).toEqual({
      '@876/a': 'patch',
      '@876/b': 'minor',
    })
    expect(parsed.summary).toBe('Add new feature and fix bug.')
  })

  it('rejects major bumps under v0 rules', () => {
    expect(() =>
      parseChangesetMarkdown(
        `---\n"@876/a": major\n---\n\nBreaking\n`,
        'bad.md'
      )
    ).toThrow(/only patch and minor are allowed/i)
  })

  it('reads .changeset/*.md ignoring README.md and groups by package', () => {
    const repo = makeRepo()
    fs.writeFileSync(path.join(repo, '.changeset', 'README.md'), '# Changesets\n')
    fs.writeFileSync(
      path.join(repo, '.changeset', 'one.md'),
      `---\n"@876/core": patch\n---\n\nFix core bug\n`
    )
    fs.writeFileSync(
      path.join(repo, '.changeset', 'two.md'),
      `---\n"@876/core": minor\n"@876/cli": patch\n---\n\nUpdate API\n`
    )

    const entries = readChangesets(repo)
    expect(entries.map((e) => e.file)).toEqual(['one.md', 'two.md'])

    const grouped = changesetsByPackage(entries)
    expect(grouped.get('@876/core')).toEqual([
      {
        file: 'one.md',
        filePath: '.changeset/one.md',
        packageName: '@876/core',
        bump: 'patch',
        summary: 'Fix core bug',
      },
      {
        file: 'two.md',
        filePath: '.changeset/two.md',
        packageName: '@876/core',
        bump: 'minor',
        summary: 'Update API',
      },
    ])
    expect(grouped.get('@876/cli')).toEqual([
      {
        file: 'two.md',
        filePath: '.changeset/two.md',
        packageName: '@876/cli',
        bump: 'patch',
        summary: 'Update API',
      },
    ])
  })

  it('isolates unchosen and multi-package changesets and restores exactly on failure', () => {
    const repo = makeRepo()
    const chosenOnly = `---\n"@876/core": patch\n---\n\nCore fix\n`
    const unchosenOnly = `---\n"@876/web": minor\n---\n\nWeb feature\n`
    const shared = `---\n"@876/core": minor\n"@876/web": patch\n---\n\nShared change\n`

    fs.writeFileSync(path.join(repo, '.changeset', 'a-chosen.md'), chosenOnly)
    fs.writeFileSync(path.join(repo, '.changeset', 'b-unchosen.md'), unchosenOnly)
    fs.writeFileSync(path.join(repo, '.changeset', 'c-shared.md'), shared)

    const isolation = isolateChangesetsForPackages(repo, new Set(['@876/core']))
    expect(isolation.movedCount).toBe(1)
    expect(isolation.splitCount).toBe(1)

    // During versioning, only chosen packages appear in .changeset/
    expect(fs.existsSync(path.join(repo, '.changeset', 'b-unchosen.md'))).toBe(false)
    expect(fs.readFileSync(path.join(repo, '.changeset', 'a-chosen.md'), 'utf8')).toBe(
      chosenOnly
    )
    const splitRemaining = parseChangesetMarkdown(
      fs.readFileSync(path.join(repo, '.changeset', 'c-shared.md'), 'utf8'),
      'c-shared.md'
    )
    expect(splitRemaining.packages).toEqual({ '@876/core': 'minor' })
    expect(splitRemaining.summary).toBe('Shared change')

    // Simulate failure: exact original files must be restored
    isolation.restore(false)
    expect(fs.readFileSync(path.join(repo, '.changeset', 'a-chosen.md'), 'utf8')).toBe(
      chosenOnly
    )
    expect(fs.readFileSync(path.join(repo, '.changeset', 'b-unchosen.md'), 'utf8')).toBe(
      unchosenOnly
    )
    expect(fs.readFileSync(path.join(repo, '.changeset', 'c-shared.md'), 'utf8')).toBe(
      shared
    )
    expect(fs.existsSync(isolation.tempDir)).toBe(false)
  })

  it('restores moved files and unchosen split entries on success', () => {
    const repo = makeRepo()
    const chosenOnly = `---\n"@876/core": patch\n---\n\nCore fix\n`
    const unchosenOnly = `---\n"@876/web": minor\n---\n\nWeb feature\n`
    const shared = `---\n"@876/core": minor\n"@876/web": patch\n---\n\nShared change\n`

    fs.writeFileSync(path.join(repo, '.changeset', 'a-chosen.md'), chosenOnly)
    fs.writeFileSync(path.join(repo, '.changeset', 'b-unchosen.md'), unchosenOnly)
    fs.writeFileSync(path.join(repo, '.changeset', 'c-shared.md'), shared)

    const isolation = isolateChangesetsForPackages(repo, new Set(['@876/core']))
    // Simulate `pnpm changeset version` consuming the active files
    fs.rmSync(path.join(repo, '.changeset', 'a-chosen.md'))
    fs.rmSync(path.join(repo, '.changeset', 'c-shared.md'))

    isolation.restore(true)

    expect(fs.existsSync(path.join(repo, '.changeset', 'a-chosen.md'))).toBe(false)
    expect(fs.readFileSync(path.join(repo, '.changeset', 'b-unchosen.md'), 'utf8')).toBe(
      unchosenOnly
    )
    const remainingShared = parseChangesetMarkdown(
      fs.readFileSync(path.join(repo, '.changeset', 'c-shared.md'), 'utf8'),
      'c-shared.md'
    )
    expect(remainingShared.packages).toEqual({ '@876/web': 'patch' })
    expect(remainingShared.summary).toBe('Shared change')
  })
})
