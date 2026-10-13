#!/usr/bin/env node
/** Reject retired Projects vocabulary in current implementation sources. */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const roots = [
  'apps/projects/src',
  'apps/projects-api/src',
  'apps/projects-mcp/src',
  'packages/projects/src',
  'packages/projects-ui/src',
  'apps/console/src/features/projects',
]
const files = execFileSync('rg', ['--files', ...roots], {
  cwd: root,
  encoding: 'utf8',
})
  .trim()
  .split('\n')
const retired =
  /\b(?:epics?|initiatives?|outcomes?|project[ _-]phases?|implementation[ _-](?:plans?|steps?|runs?|briefs?)|phases?)\b/gi
const findings = []
for (const file of files) {
  if (
    !/\.(ts|tsx)$/.test(file) ||
    /\.(test|spec)\./.test(file) ||
    /\/__fixtures__\//.test(file)
  )
    continue
  const lines = readFileSync(join(root, file), 'utf8').split('\n')
  lines.forEach((line, index) => {
    for (const match of line.matchAll(retired)) {
      findings.push(`${file}:${index + 1}: ${match[0]}`)
    }
  })
}
for (const finding of findings) console.error(finding)
console.log(`Vocabulary check: ${findings.length} retired term(s).`)
process.exitCode = findings.length ? 1 : 0
