import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const installer = fileURLToPath(
  new URL('./allow-orchestrator-auto-mode.sh', import.meta.url)
)

test('merges the scoped rules with a backup and stays idempotent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-settings-'))
  const path = join(dir, 'settings.json')
  const original = {
    permissions: { allow: ['existing'], deny: ['keep'] },
    autoMode: {
      allow: ['$defaults'],
      soft_deny: ['public repo merge'],
      environment: ['existing'],
    },
    other: true,
  }
  writeFileSync(path, JSON.stringify(original))
  const run = () => execFileSync('bash', [installer, path], { stdio: 'pipe' })
  run()
  const first = readFileSync(path, 'utf8')
  run()
  assert.equal(readFileSync(path, 'utf8'), first)
  const result = JSON.parse(first)
  // Locks the rule set against silent broadening; intentional changes must
  // update this list together with the installer script.
  assert.deepEqual(result.permissions.allow, [
    'existing',
    'mcp__876-projects__*',
    'Bash(gh pr merge:*)',
    'Bash(eight76 agent run:*)',
    'Bash(codex exec:*)',
    'Bash(node /tmp/orch/mcp-call.mjs:*)',
    'Bash(pnpm dlx vercel deploy --prod:*)',
    'Bash(pnpm exec prisma migrate deploy:*)',
  ])
  assert.equal(result.autoMode.allow.length, 4)
  assert.equal(result.autoMode.allow[0], '$defaults')
  assert.ok(
    result.autoMode.allow.some((rule) =>
      rule.startsWith('Merging pull requests')
    )
  )
  assert.ok(
    result.autoMode.allow.some((rule) => rule.startsWith('Writes to the user'))
  )
  assert.ok(result.autoMode.allow.some((rule) => rule.startsWith('Deploying')))
  assert.deepEqual(result.autoMode.soft_deny, original.autoMode.soft_deny)
  assert.equal(result.autoMode.environment.length, 2)
  assert.ok(
    result.autoMode.environment.some((entry) =>
      entry.startsWith('~/projects/876-projects is a trusted repository')
    )
  )
  assert.equal(result.other, true)
  const backups = readdirSync(dir).filter((name) =>
    name.startsWith('settings.json.bak.')
  )
  assert.equal(backups.length, 2)
  assert.ok(
    backups.some(
      (name) =>
        readFileSync(join(dir, name), 'utf8') === JSON.stringify(original)
    )
  )
  rmSync(dir, { recursive: true, force: true })
})

test('refuses invalid JSON without changing it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-settings-'))
  const path = join(dir, 'settings.json')
  writeFileSync(path, '{invalid')
  assert.throws(() =>
    execFileSync('bash', [installer, path], { stdio: 'pipe' })
  )
  assert.equal(readFileSync(path, 'utf8'), '{invalid')
  assert.deepEqual(readdirSync(dir), ['settings.json'])
  rmSync(dir, { recursive: true, force: true })
})
