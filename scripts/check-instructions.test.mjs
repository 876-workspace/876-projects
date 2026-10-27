import assert from 'node:assert/strict'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { checkInstructions } from './check-instructions.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), '876-instructions-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  for (const name of ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.agents']) {
    cpSync(path.join(root, name), path.join(directory, name), {
      recursive: true,
    })
  }
  // Stub repository evidence linked by the charter and rules.
  for (const file of [
    'README.md',
    'docs/history/FREEZE.md',
    'docs/development/README.md',
    'docs/projects/domain-model.md',
    'docs/projects/modern-work-vocabulary/terminology.md',
    'docs/projects/mcp-agent-guide.md',
    'docs/projects/teams-core-contract.md',
    'docs/architecture/projects-delivery-lifecycle.md',
  ]) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
    writeFileSync(path.join(directory, file), '')
  }
  mkdirSync(path.join(directory, '.claude/skills/deployment'), {
    recursive: true,
  })
  return directory
}

test('the repository has reachable rules and valid lazy routing', () => {
  assert.deepEqual(checkInstructions(root).errors, [])
})

test('repository delivery plans are kept in Projects', () => {
  for (const directory of ['docs/delivery', 'plans']) {
    const absolute = path.join(root, directory)
    const files = existsSync(absolute)
      ? readdirSync(absolute, { recursive: true, withFileTypes: true }).filter(
          (entry) => entry.isFile()
        )
      : []
    assert.deepEqual(
      files,
      [],
      `${directory} contains repository delivery files`
    )
  }
})

function projectsInstructions(t) {
  const directory = fixture(t)
  const local = path.join(directory, 'apps/projects')
  mkdirSync(local, { recursive: true })
  for (const file of ['AGENTS.md', 'CLAUDE.md']) {
    writeFileSync(
      path.join(local, file),
      file === 'AGENTS.md' ? '# Projects local guidance\n' : '@AGENTS.md\n'
    )
  }
  return { directory, local }
}

test('discovers and accepts the Projects package charter and local shim', (t) => {
  const { directory } = projectsInstructions(t)
  const result = checkInstructions(directory)
  assert.deepEqual(result.errors, [])
  assert.equal(result.localInstructions, 2)
})

test('enforces local charter and shim budgets', (t) => {
  const { directory, local } = projectsInstructions(t)
  writeFileSync(path.join(local, 'AGENTS.md'), '# Local\n'.repeat(600))
  writeFileSync(
    path.join(local, 'CLAUDE.md'),
    '@AGENTS.md\n' + '\n'.repeat(26) + '# Oversized\n'
  )
  const { errors } = checkInstructions(directory)
  assert(errors.includes('apps/projects/AGENTS.md: exceeds 100-line budget'))
  assert(errors.includes('apps/projects/CLAUDE.md: exceeds 25-line budget'))
})

test('rejects local eager detailed imports, including inline imports', (t) => {
  const { directory, local } = projectsInstructions(t)
  writeFileSync(
    path.join(local, 'AGENTS.md'),
    'Read @../../.agents/rules/api-backend.md before working.\n'
  )
  writeFileSync(
    path.join(local, 'CLAUDE.md'),
    '@AGENTS.md\n@../../.agents/rules/api-backend.md\n'
  )
  const { errors } = checkInstructions(directory)
  assert(errors.includes('apps/projects/AGENTS.md: eager instruction import'))
  assert(errors.includes('apps/projects/CLAUDE.md must import only @AGENTS.md'))
})

test('rejects a broken local shim instead of importing another package charter', (t) => {
  const { directory, local } = projectsInstructions(t)
  writeFileSync(path.join(local, 'CLAUDE.md'), '@../other/AGENTS.md\n')
  const { errors } = checkInstructions(directory)
  assert(
    errors.includes(
      'apps/projects/CLAUDE.md: broken reference apps/other/AGENTS.md'
    )
  )
  assert(errors.includes('apps/projects/CLAUDE.md must import only @AGENTS.md'))
  writeFileSync(path.join(local, 'CLAUDE.md'), '@AGENTS.md\n')
  rmSync(path.join(local, 'AGENTS.md'))
  assert(
    checkInstructions(directory).errors.includes(
      'apps/projects/CLAUDE.md: broken reference apps/projects/AGENTS.md'
    )
  )
})

test('checks deeply nested instruction references and obsolete rule paths', (t) => {
  const directory = fixture(t)
  const local = path.join(directory, 'packages/example/tools')
  mkdirSync(local, { recursive: true })
  writeFileSync(
    path.join(local, 'AGENTS.md'),
    'See [missing guide](missing.md) and `.claude/rules/api-backend.md`.\n'
  )
  const { errors } = checkInstructions(directory)
  assert(
    errors.includes(
      'packages/example/tools/AGENTS.md: broken reference packages/example/tools/missing.md'
    )
  )
  assert(
    errors.includes(
      'packages/example/tools/AGENTS.md: obsolete Claude rule reference'
    )
  )
})

test('excludes dependency, generated, build, and recovery instruction copies', (t) => {
  const { directory } = projectsInstructions(t)
  for (const location of [
    'node_modules/example',
    'apps/example/.next/server',
    'packages/example/src/generated',
    'packages/example/src/_generated',
    'recovery/snapshot',
    'docs/archive/old',
    '.claude/worktrees/old',
  ]) {
    const local = path.join(directory, location)
    mkdirSync(local, { recursive: true })
    writeFileSync(
      path.join(local, 'AGENTS.md'),
      '# Too long\n'.repeat(600) + '@missing.md\n'
    )
    writeFileSync(path.join(local, 'CLAUDE.md'), '@missing.md\n')
  }
  const result = checkInstructions(directory)
  assert.deepEqual(result.errors, [])
  assert.equal(result.localInstructions, 2)
})

test('rejects a broken domain route and an orphaned rule', (t) => {
  const directory = fixture(t)
  const index = path.join(directory, '.agents/rules/storage/index.md')
  writeFileSync(
    index,
    readFileSync(index, 'utf8').replace(
      '../storage-architecture.md',
      '../missing.md'
    )
  )
  writeFileSync(
    path.join(directory, '.agents/rules/unrouted.md'),
    '# Unrouted\n\n**Read when:** needed.\n\n**Skip when:** unrelated.\n'
  )
  const { errors } = checkInstructions(directory)
  assert(
    errors.some((s) => s.includes('broken reference .agents/rules/missing.md'))
  )
  assert(errors.includes('Orphaned rule: .agents/rules/unrouted.md'))
})

test('rejects automatic rules and eager detail imports', (t) => {
  const directory = fixture(t)
  mkdirSync(path.join(directory, '.claude/rules'))
  writeFileSync(
    path.join(directory, '.claude/rules/all.md'),
    '# Automatically loaded'
  )
  writeFileSync(
    path.join(directory, 'CLAUDE.md'),
    '@AGENTS.md\n@.agents/rules/api-backend.md\n'
  )
  const { errors } = checkInstructions(directory)
  assert(errors.includes('CLAUDE.md must import only @AGENTS.md'))
  assert(errors.some((s) => s.includes('Do not recreate .claude/rules')))
})

test('rejects growing roots, duplicate rules, and non-wrapper Claude skills', (t) => {
  const directory = fixture(t)
  writeFileSync(
    path.join(directory, 'AGENTS.md'),
    '\n'.repeat(201) + '# Over budget\n'
  )
  cpSync(
    path.join(directory, '.agents/rules/storage-architecture.md'),
    path.join(directory, '.agents/rules/duplicate.md')
  )
  writeFileSync(
    path.join(directory, '.claude/skills/deployment/SKILL.md'),
    '# Duplicated procedure\n'
  )
  const { errors } = checkInstructions(directory)
  assert(errors.includes('AGENTS.md: exceeds 200-line budget'))
  assert(errors.some((s) => s.includes('Duplicate canonical content:')))
  assert(
    errors.some((s) =>
      s.includes('must reference .agents/skills/deployment/SKILL.md')
    )
  )
})
