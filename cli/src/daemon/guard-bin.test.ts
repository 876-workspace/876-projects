import { mkdtemp, readdir, readlink, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { guardBinDir, guardedPath, guardScriptBeside, installGuardBin } from './guard-bin.js'

const dirs: string[] = []
async function temp() {
  const dir = await mkdtemp(join(tmpdir(), 'eight76-guard-bin-'))
  dirs.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('guard bin (PROJ-216)', () => {
  it('links every guarded tool, including tsc, tsgo, vitest, next and pnpm, to the guard script', async () => {
    const root = await temp()
    const bin = guardBinDir(root)
    await installGuardBin(bin, '/opt/eight76/dist/guard.sh')
    const names = await readdir(bin)
    for (const tool of ['tsc', 'tsgo', 'vitest', 'next', 'pnpm'])
      expect(names).toContain(tool)
    for (const name of names)
      expect(await readlink(join(bin, name))).toBe('/opt/eight76/dist/guard.sh')
  })

  it('repoints links after an upgrade, drops retired tools and keeps files it did not make', async () => {
    const bin = join(await temp(), 'guard-bin')
    await installGuardBin(bin, '/old/guard.sh', ['tsc', 'retired'])
    await writeFile(join(bin, 'notes.txt'), 'mine')
    await installGuardBin(bin, '/new/guard.sh', ['tsc', 'vitest'])
    expect((await readdir(bin)).sort()).toEqual(['notes.txt', 'tsc', 'vitest'])
    expect(await readlink(join(bin, 'tsc'))).toBe('/new/guard.sh')
  })

  it('replaces a dangling or foreign link for a guarded tool', async () => {
    const bin = join(await temp(), 'guard-bin')
    await installGuardBin(bin, '/a/guard.sh', [])
    await symlink('/nowhere/tsc', join(bin, 'tsc'))
    await installGuardBin(bin, '/a/guard.sh', ['tsc'])
    expect(await readlink(join(bin, 'tsc'))).toBe('/a/guard.sh')
  })

  it('puts the guard first on PATH exactly once', () => {
    expect(guardedPath('/usr/bin:/bin', '/h/.876/guard-bin')).toBe('/h/.876/guard-bin:/usr/bin:/bin')
    expect(guardedPath('/usr/bin:/h/.876/guard-bin:/bin', '/h/.876/guard-bin')).toBe(
      '/h/.876/guard-bin:/usr/bin:/bin'
    )
    expect(guardedPath('', '/g')).toBe('/g')
  })

  it('finds guard.sh beside the daemon bundle only when it was built', () => {
    expect(guardScriptBeside('/x/dist/daemon.js', (path) => path === '/x/dist/guard.sh')).toBe(
      '/x/dist/guard.sh'
    )
    expect(guardScriptBeside('/x/dist/daemon.js', () => false)).toBeNull()
  })
})
