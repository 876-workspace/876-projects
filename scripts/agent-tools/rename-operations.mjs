#!/usr/bin/env node
// Rename legacy MCP tool names to their operation ids in the files given.
//
// Usage: node scripts/agent-tools/rename-operations.mjs [--check] <file>...
//
// Reads mcp/src/__fixtures__/legacy-operation-map.json (legacy name ->
// operation id, or `cli:<eight76 command>` for operator actions, whose id is
// read from the `legacy` field of mcp/src/operations/catalog.ts). In each
// file it rewrites a legacy name only where it names a tool:
//
//   1. a string literal that is exactly a legacy name, which covers
//      `registerTool('x'`, `name: 'x'`, `callTool('x'`, `name === 'x'`,
//      array, Set and Map entries;
//   2. an unquoted object key at the start of a line, in the files whose
//      tables are keyed by tool name (policy, features, notices, live
//      guidance, card triggers, authorization) and in tests;
//   3. `MCP_TOOL_POLICY.x` and `TOOL_FEATURES.x`, which become `['id']`.
//
// `delegate`, the one legacy name that is also an ordinary word, is rewritten
// only as the first argument of `registerTool(`/`callTool(` or after `name:`
// and `name ===`. Every other occurrence is printed, with its line, for a
// hand edit (prose in descriptions and error text). Run it per file, never on
// a directory. With --check nothing is written.
//
// Node built-ins only.

import { readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoDir = join(scriptDir, '..', '..')
const mapPath = join(repoDir, 'mcp/src/__fixtures__/legacy-operation-map.json')
const catalogPath = join(repoDir, 'mcp/src/operations/catalog.ts')

const KEYED_TABLE_FILES = new Set([
  'tool-policy.ts',
  'feature-policy.ts',
  'notice-appender.ts',
  'live-guidance.ts',
  'card-delivery.ts',
  'tool-authorization.ts',
  'work-authorization.ts',
])
const AMBIGUOUS = new Set(['delegate'])

function loadIds() {
  const map = JSON.parse(readFileSync(mapPath, 'utf8'))
  const catalog = readFileSync(catalogPath, 'utf8')
  const catalogIds = new Map()
  for (const block of catalog.matchAll(
    /^ {2}'([^']+)': \{\n((?: {4}.*\n)+?) {2}\},/gm
  )) {
    const legacy = /legacy: '([^']+)'/.exec(block[2])?.[1]
    if (legacy) catalogIds.set(legacy, block[1])
  }
  const ids = new Map()
  for (const [legacy, target] of Object.entries(map)) {
    const id = target.startsWith('cli:') ? catalogIds.get(legacy) : target
    if (!id) throw new Error(`No operation id for ${legacy}`)
    ids.set(legacy, id)
  }
  return ids
}

/** Split source into code and string-literal spans; comments count as code. */
function* spans(text) {
  let i = 0
  let start = 0
  while (i < text.length) {
    const c = text[i]
    const n = text[i + 1]
    if (c === '/' && n === '/') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
    } else if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
    } else if (c === "'" || c === '"' || c === '`') {
      yield { kind: 'code', from: start, to: i }
      let j = i + 1
      while (j < text.length && text[j] !== c) {
        if (text[j] === '\\') j += 1
        if (c !== '`' && text[j] === '\n') break
        j += 1
      }
      yield { kind: 'string', from: i, to: j + 1, quote: c }
      i = j + 1
      start = i
    } else i += 1
  }
  yield { kind: 'code', from: start, to: text.length }
}

function rewrite(file, text, ids) {
  const keyed =
    KEYED_TABLE_FILES.has(basename(file)) || file.endsWith('.test.ts')
  const names = [...ids.keys()].sort((a, b) => b.length - a.length)
  const alternation = names.join('|')
  const keyPattern = new RegExp(`^([ \\t]*)(${alternation})(\\??:)`, 'gm')
  const policyPattern = new RegExp(
    `\\b(MCP_TOOL_POLICY|TOOL_FEATURES)\\.(${alternation})\\b`,
    'g'
  )
  let out = ''
  let count = 0
  for (const span of spans(text)) {
    const piece = text.slice(span.from, span.to)
    if (span.kind === 'string') {
      const body = piece.slice(1, -1)
      const id = ids.get(body)
      const before = text.slice(Math.max(0, span.from - 40), span.from)
      const toolPosition = /(registerTool|callTool)\(\s*$|name\s*(:|===|!==)\s*$/.test(
        before
      )
      if (id && piece.endsWith(span.quote) && (!AMBIGUOUS.has(body) || toolPosition)) {
        out += `${span.quote}${id}${span.quote}`
        count += 1
      } else out += piece
      continue
    }
    let code = piece
    code = code.replace(policyPattern, (_m, table, legacy) => {
      count += 1
      return `${table}['${ids.get(legacy)}']`
    })
    if (keyed)
      code = code.replace(keyPattern, (match, indent, legacy, colon) => {
        if (AMBIGUOUS.has(legacy) && basename(file) !== 'tool-policy.ts')
          return match
        count += 1
        return `${indent}'${ids.get(legacy)}'${colon}`
      })
    out += code
  }
  return { out, count }
}

function leftovers(text, ids) {
  const names = [...ids.keys()].sort((a, b) => b.length - a.length)
  const known = new Set(ids.values())
  const pattern = new RegExp(`(?<![\\w-])(${names.join('|')})(?![\\w-])`, 'g')
  const found = []
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(pattern)) {
      // `access_request.create` and `execution.delegate` are operation ids,
      // not legacy names; only a bare name is left to edit.
      let from = match.index
      while (from > 0 && /[a-z0-9_.]/.test(line[from - 1])) from -= 1
      let to = match.index + match[1].length
      while (to < line.length && /[a-z0-9_.]/.test(line[to])) to += 1
      if (known.has(line.slice(from, to).replace(/\.$/, ''))) continue
      found.push({ line: index + 1, name: match[1] })
    }
  })
  return found
}

const args = process.argv.slice(2)
const check = args.includes('--check')
const files = args.filter((arg) => !arg.startsWith('--'))
if (files.length === 0) {
  console.error('Usage: rename-operations.mjs [--check] <file>...')
  process.exit(2)
}
const ids = loadIds()
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const { out, count } = rewrite(file, text, ids)
  if (!check && out !== text) writeFileSync(file, out)
  const rest = leftovers(out, ids)
  console.log(`${file}: ${count} rewritten, ${rest.length} left`)
  for (const item of rest) console.log(`  ${file}:${item.line} ${item.name}`)
}
