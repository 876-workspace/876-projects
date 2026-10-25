import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { afterEach, expect, it } from 'vitest'
import { observeLocalProjectSource } from './project-source-observation.js'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((path) => rm(path, { recursive: true, force: true }))
  )
})

it('observes a no-Git workspace without uploading manifest values or environment secrets', async () => {
  const path = await mkdtemp(join(tmpdir(), 'project-source-'))
  dirs.push(path)
  await writeFile(
    join(path, 'package.json'),
    JSON.stringify({
      dependencies: { express: 'SECRET_VALUE' },
      scripts: { dev: 'TOKEN_VALUE' },
    })
  )
  await writeFile(join(path, '.env'), 'PASSWORD=SECRET_ENV')
  const privateNames = [
    '.env.production',
    '.env.local',
    'credentials.json',
    'secret-key.txt',
    'private.pem',
  ]
  for (const name of privateNames)
    await writeFile(join(path, name), 'SECRET_CONTENT')
  const result = await observeLocalProjectSource(path)
  expect(result.observation.kind).toBe('workspace')
  expect(result.observation.vcs).toBeNull()
  expect(result.committed).toBe(false)
  expect(result.observation.manifests[0]?.dependencies).toEqual(['express'])
  expect(JSON.stringify(result)).not.toMatch(/SECRET|TOKEN_VALUE/)
  for (const name of ['.env', ...privateNames])
    expect(result.observation.workspaceEntries).not.toContain(name)
})

it('strips remote credentials and distinguishes uncommitted work', async () => {
  const path = await mkdtemp(join(tmpdir(), 'project-source-'))
  dirs.push(path)
  execFileSync('git', ['init', path])
  execFileSync('git', [
    '-C',
    path,
    'remote',
    'add',
    'origin',
    'https://user:SECRET_PASSWORD@github.com/acme/app.git?token=SECRET_TOKEN',
  ])
  const result = await observeLocalProjectSource(path)
  expect(result.observation.vcs?.remoteUrl).toBe('https://github.com/acme/app')
  expect(result.committed).toBe(false)
  expect(JSON.stringify(result)).not.toContain('SECRET')
})
