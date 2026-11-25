import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const guard = fileURLToPath(new URL('./guard-migrate.mjs', import.meta.url))

function runGuard(env) {
  return spawnSync(process.execPath, [guard, '--name', 'x'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...env },
  })
}

test('db:migrate refuses and names the offline diff and deploy steps', () => {
  const result = runGuard({})
  assert.equal(result.status, 1)
  assert.match(result.stderr, /REFUSING to run `prisma migrate dev`/)
  assert.match(result.stderr, /prisma migrate diff/)
  assert.match(result.stderr, /db:deploy/)
})

test('db:migrate refuses even when an override variable is set', () => {
  for (const env of [
    { ALLOW_MIGRATE_DEV: '1' },
    { ALLOW_MIGRATE_DEV: 'true' },
    { PROJECTS_ALLOW_MIGRATE_DEV: '1' },
  ]) {
    const result = runGuard(env)
    assert.equal(result.status, 1, JSON.stringify(env))
    assert.match(result.stderr, /REFUSING/)
  }
})

test('the guard never starts Prisma', () => {
  const source = readFileSync(guard, 'utf8')
  assert.doesNotMatch(source, /child_process|execFile|spawn|ALLOW_MIGRATE_DEV !==/)
})
