import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { docsContentHash, docsPathHash } from './docs-unit-tools.js'
import { openDocsSources } from './docs-sources.js'
import { connectedGateway, extra } from './gateway/test-support.js'

const folders: string[] = []
let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
  await Promise.all(
    folders.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  )
})

/** A repository whose committed `src/a.ts` differs from the working file. */
async function repository() {
  const root = await mkdtemp(join(tmpdir(), 'docs-sources-'))
  folders.push(root)
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
      { encoding: 'utf8' }
    ).trim()
  git('init', '--quiet')
  await mkdir(join(root, 'src'))
  await writeFile(join(root, 'src/a.ts'), 'committed\n')
  await symlink('/etc/hostname', join(root, 'src/out'))
  git('add', '.')
  git('commit', '--quiet', '-m', 'first')
  await writeFile(join(root, 'src/a.ts'), 'edited\n')
  return { root, sha: git('rev-parse', 'HEAD') }
}

describe('docs.write sources', () => {
  it('reads the checkout of a named folder, or a commit of it', async () => {
    const { root, sha } = await repository()
    const folder = join(root, 'src')
    const working = await openDocsSources(folder, undefined, docsPathHash)
    expect(await working.hash('src/a.ts')).toBe(docsContentHash('edited\n'))
    const committed = await openDocsSources(folder, 'HEAD', docsPathHash)
    expect(await committed.hash('src/a.ts')).toBe(
      docsContentHash('committed\n')
    )
    await expect(committed.hash('src/gone.ts')).rejects.toThrow(
      `'src/gone.ts' is missing, looked for in commit ${sha}`
    )
    await expect(working.hash('src/gone.ts')).rejects.toThrow(
      "'src/gone.ts' is missing, looked for in"
    )
  })

  it('refuses a path that leaves the repository, also through a link', async () => {
    const { root } = await repository()
    for (const commit of [undefined, 'HEAD']) {
      const sources = await openDocsSources(root, commit, docsPathHash)
      await expect(sources.hash('src/out')).rejects.toThrow()
      await expect(sources.hash('../x')).rejects.toThrow()
    }
    await expect(
      openDocsSources(root, '--output=/tmp/x', docsPathHash)
    ).rejects.toThrow('is not in')
  })

  it('is what docs.write sends for directory and commit', async () => {
    const { root } = await repository()
    const g = await connectedGateway()
    close = g.close
    const write = vi.spyOn(g.operator.docs, 'writeUnits').mockResolvedValue({
      data: { published: [], errors: [], replayed: true },
      error: null,
    })
    await g.registry.dispatch(
      'docs.write',
      {
        project: 'prj_1',
        directory: root,
        commit: 'HEAD',
        units: [
          {
            unitKey: 'module:src/a',
            kind: 'module',
            title: 'A',
            summary: 'A module',
            fields: {},
            sections: [{ heading: 'Purpose', markdown: 'Does a thing.' }],
            sources: [{ path: 'src/a.ts' }],
            confidence: 'observed',
          },
        ],
      },
      extra
    )
    expect(write.mock.calls[0]?.[2].units[0]?.sources[0]?.hash).toBe(
      docsContentHash('committed\n')
    )
  })
})
