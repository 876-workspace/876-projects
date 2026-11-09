import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { captureBaseline, changesSince, checkScope } from './baseline.js'

let repo: string
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), '876-baseline-'))
  git('init', '-q')
  git('config', 'user.email', 't@example.com')
  git('config', 'user.name', 't')
  await mkdir(join(repo, 'src'))
  await writeFile(join(repo, 'src', 'a.ts'), 'a\n')
  await writeFile(join(repo, 'old.ts'), 'old\n')
  git('add', '.')
  git('commit', '-qm', 'init')
})
afterEach(() => rm(repo, { recursive: true, force: true }))

describe('baseline and changes', () => {
  it('is null outside a git work tree', async () => {
    const plain = await mkdtemp(join(tmpdir(), '876-plain-'))
    expect(await captureBaseline(plain)).toBeNull()
    await rm(plain, { recursive: true })
  })

  it('excludes pre-existing dirt but reports what changed since', async () => {
    await writeFile(join(repo, 'old.ts'), 'dirty before\n')
    const baseline = (await captureBaseline(repo))!
    expect(Object.keys(baseline.dirty)).toEqual(['old.ts'])
    await writeFile(join(repo, 'src', 'a.ts'), 'changed\n')
    await writeFile(join(repo, 'new.ts'), 'new\n')
    const changes = await changesSince(baseline)
    expect(changes.paths).toEqual(['new.ts', 'src/a.ts'])
    expect(changes.diffStat).toContain('src/a.ts')
    expect(changes.diffStat).not.toContain('old.ts')
  })

  it('reports further edits to a file that was already dirty', async () => {
    await writeFile(join(repo, 'old.ts'), 'dirty before\n')
    const baseline = (await captureBaseline(repo))!
    await writeFile(join(repo, 'old.ts'), 'dirty again\n')
    expect((await changesSince(baseline)).paths).toEqual(['old.ts'])
  })

  it('reports no changes for an untouched tree', async () => {
    const baseline = (await captureBaseline(repo))!
    expect(await changesSince(baseline)).toEqual({ paths: [], diffStat: '' })
  })
})

describe('checkScope', () => {
  const paths = ['src/a.ts', 'src/deep/b.ts', 'docs/x.md', 'secrets/key.pem']

  it('flags paths outside scopePaths and forbidden hits', () => {
    expect(checkScope(paths, ['src', 'docs/*.md'], ['secrets/**'])).toEqual({
      inScope: ['src/a.ts', 'src/deep/b.ts', 'docs/x.md'],
      outsideScope: ['secrets/key.pem'],
      forbidden: ['secrets/key.pem'],
    })
  })

  it('treats an empty scope as unrestricted', () => {
    expect(checkScope(paths, [], []).outsideScope).toEqual([])
  })

  it('matches ** globs', () => {
    expect(checkScope(paths, ['src/**/*.ts'], []).outsideScope).toEqual([
      'docs/x.md',
      'secrets/key.pem',
    ])
  })
})
