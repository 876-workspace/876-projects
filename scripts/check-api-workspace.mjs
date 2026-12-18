import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')
assert.equal(existsSync(resolve(root, 'src/server')), false, 'API source belongs in apps/api.')
assert.equal(existsSync(resolve(root, 'prisma')), false, 'The API owns its Prisma schema and migrations.')
assert.equal(existsSync(resolve(root, 'prisma.config.ts')), false, 'Prisma configuration belongs to the API package.')
assert.equal(JSON.parse(read('apps/api/package.json')).name, '@876/projects-api')
for (const path of [
  'package.json', 'pnpm-workspace.yaml', 'tsconfig.json', 'vitest.config.ts',
  'vitest.issues-browser.config.ts', 'eslint.ignores.mjs', '.gitignore', '.prettierignore',
  'apps/api/src/worker.ts', 'apps/api/wrangler.jsonc',
]) assert.doesNotMatch(read(path), /src\/server(?:\/|['"])/, `${path} references the retired API location.`)
const manifest = JSON.parse(read('package.json'))
for (const script of ['dev:api', 'build:api', 'start:api', 'test:api', 'generate', 'db:deploy'])
  assert.match(manifest.scripts[script], /--filter @876\/projects-api\b/, `${script} must delegate to the API package.`)
assert.match(read('apps/api/prisma/schema/schema.prisma'), /output\s*=\s*"\.\.\/\.\.\/src\/db\/generated\/prisma"/)
console.log('API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.')
