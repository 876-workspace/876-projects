import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { discoverProjectIdentity } from './project-identity-discovery.js'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  )
})
async function fixture() {
  const path = await mkdtemp(join(tmpdir(), 'projects-identity-'))
  directories.push(path)
  return path
}

it('observes FastAPI from a bounded pyproject manifest', async () => {
  const directory = await fixture()
  await writeFile(
    join(directory, 'pyproject.toml'),
    '[project]\nname = "sample"\ndependencies = ["fastapi>=0.100", "uvicorn"]\n'
  )
  expect(
    (await discoverProjectIdentity(directory, '', null)).manifests
  ).toContainEqual(
    expect.objectContaining({
      path: 'pyproject.toml',
      dependencies: ['fastapi'],
      language: 'Python',
    })
  )
})

it('reads only project-root metadata and emits dependency names without scripts or secrets', async () => {
  const directory = await fixture()
  await mkdir(join(directory, 'apps', 'example'), { recursive: true })
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ dependencies: { express: '1' } })
  )
  await writeFile(
    join(directory, 'apps', 'example', 'package.json'),
    JSON.stringify({
      dependencies: { next: '1' },
      devDependencies: { typescript: '1' },
      scripts: { start: 'SECRET_TOKEN' },
    })
  )
  const result = await discoverProjectIdentity(directory, 'apps/example', 'abc')
  expect(result).toEqual({
    rootPath: 'apps/example',
    observedRevision: 'abc',
    entityKinds: [],
    manifests: [
      {
        path: 'apps/example/package.json',
        dependencies: ['next', 'typescript'],
        language: 'TypeScript',
      },
    ],
  })
  expect(JSON.stringify(result)).not.toContain('SECRET_TOKEN')
})
it('rejects traversal, symlink escapes, malformed and oversized manifests', async () => {
  const directory = await fixture()
  const outside = await fixture()
  await expect(
    discoverProjectIdentity(directory, '../outside', null)
  ).rejects.toThrow()
  await symlink(outside, join(directory, 'escape'))
  await expect(
    discoverProjectIdentity(directory, 'escape', null)
  ).rejects.toThrow('inside')
  await writeFile(join(directory, 'package.json'), '{ malformed SECRET }')
  await expect(discoverProjectIdentity(directory, '', null)).rejects.toThrow(
    'Invalid package manifest JSON'
  )
  await writeFile(join(directory, 'package.json'), 'x'.repeat(65537))
  await expect(discoverProjectIdentity(directory, '', null)).rejects.toThrow(
    '64 KB'
  )
})
