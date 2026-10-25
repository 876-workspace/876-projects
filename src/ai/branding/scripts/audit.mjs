// Brand coverage audit. Static checks always run (CI-safe, no network):
// manifest freshness, SVG sanitization, duplicate detection, monochrome
// plausibility. Pass --catalogue-json <path> to add catalogue coverage
// (which entities resolve to bundled assets vs initials fallback).
// Coverage gaps are informational: unknown runtime entities must stay valid.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { looksMonochrome, validateBrandSvg } from './sanitize.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const assetsDir = join(root, 'assets')
const CATEGORIES = ['providers', 'models', 'harnesses', 'organizations']

const failures = []
const warnings = []
const notes = []

function listAssetFiles() {
  const files = []
  for (const category of CATEGORIES) {
    let entries = []
    try {
      entries = readdirSync(join(assetsDir, category))
    } catch {
      continue
    }
    for (const file of entries.sort()) {
      if (file.endsWith('.svg')) files.push(`${category}/${file.slice(0, -4)}`)
    }
  }
  return files.sort()
}

// Independent text-level parse of the generated manifest (the audit must not
// share the generator's code path to count as verification).
function parseManifest() {
  const text = readFileSync(join(root, '../../../sdk/src/shared/ai-branding/manifest.ts'), 'utf8')
  const entries = new Map()
  const blocks = text.matchAll(/'([^']+)': \{\n((?:    [^}]*\n)+?)  \},/g)
  for (const [, key, body] of blocks) {
    const url = body.match(/url: '([^']+)'/)?.[1]
    const monochrome = /monochrome: true/.test(body)
    const file = body.match(/file: '([^']+)'/)?.[1]
    entries.set(key, { url, monochrome, file })
  }
  return entries
}

// 1. Manifest freshness (delegates to the generator's own --check).
const fresh = spawnSync(
  'node',
  [join(root, 'scripts', 'generate-manifest.mjs'), '--check'],
  { encoding: 'utf8' }
)
if (fresh.status !== 0)
  failures.push('manifest is stale (run manifest:generate)')

// 2. Every asset sanitizes.
const assetKeys = listAssetFiles()
for (const key of assetKeys) {
  const svg = readFileSync(join(assetsDir, `${key}.svg`), 'utf8')
  const result = validateBrandSvg(svg)
  if (!result.ok) failures.push(`${key}.svg unsafe: ${result.reason}`)
}

// 3. Manifest covers exactly the files on disk.
const manifest = parseManifest()
for (const key of assetKeys) {
  if (!manifest.has(key)) failures.push(`asset without manifest entry: ${key}`)
}
for (const key of manifest.keys()) {
  if (!assetKeys.includes(key))
    failures.push(`manifest entry without file: ${key}`)
}

// 4. Duplicate content (informational: review whether the keys should share
// one file via the organization fallback instead).
const hashes = new Map()
for (const key of assetKeys) {
  const svg = readFileSync(join(assetsDir, `${key}.svg`), 'utf8')
  const hash = createHash('sha256').update(svg).digest('hex').slice(0, 12)
  if (!hashes.has(hash)) hashes.set(hash, [])
  hashes.get(hash).push(key)
}
for (const keys of hashes.values()) {
  if (keys.length > 1) notes.push(`duplicate bytes: ${keys.join(', ')}`)
}

// 5. Monochrome plausibility (warning only; human confirms brand intent).
for (const key of assetKeys) {
  const svg = readFileSync(join(assetsDir, `${key}.svg`), 'utf8')
  const meta = manifest.get(key)
  const mono = looksMonochrome(svg)
  if (meta?.monochrome && !mono)
    warnings.push(`${key}: marked monochrome but uses multiple colours`)
  if (!meta?.monochrome && mono)
    warnings.push(`${key}: single-colour mark not flagged monochrome`)
}

function resolveCoverage(kind, entity) {
  const explicit = entity.iconKey ?? entity.logoKey
  const candidates =
    kind === 'models'
      ? [
          explicit,
          entity.key ? `models/${entity.key}` : null,
          entity.providerKey ? `providers/${entity.providerKey}` : null,
        ]
      : kind === 'harnesses'
        ? [
            explicit,
            entity.key ? `harnesses/${entity.key}` : null,
            entity.organizationKey
              ? `organizations/${entity.organizationKey}`
              : null,
          ]
        : [explicit, entity.key ? `${kind}/${entity.key}` : null]
  for (const candidate of candidates) {
    if (candidate && manifest.has(candidate))
      return { iconKey: candidate, via: 'asset' }
  }
  return { iconKey: null, via: 'initials' }
}

let coverage = null
let catalogueData = null
const catalogueFlag = process.argv.indexOf('--catalogue-json')
if (catalogueFlag >= 0) {
  const path = process.argv[catalogueFlag + 1]
  if (!path) failures.push('--catalogue-json needs a file path')
  else {
    const catalogue = JSON.parse(readFileSync(path, 'utf8'))
    catalogueData = catalogue
    coverage = {}
    for (const kind of ['providers', 'models', 'harnesses', 'organizations']) {
      const entities = catalogue[kind] ?? []
      const missing = []
      const broken = []
      let bundled = 0
      for (const entity of entities) {
        const resolved = resolveCoverage(kind, entity)
        if (resolved.via === 'asset') bundled += 1
        else missing.push(entity.key)
        const explicit = entity.iconKey ?? entity.logoKey
        if (explicit && !manifest.has(explicit)) broken.push(explicit)
      }
      coverage[kind] = { total: entities.length, bundled, missing, broken }
    }
  }
}

process.stdout.write('AI Branding Coverage\n\n')
for (const key of assetKeys) process.stdout.write(`  bundled  ${key}\n`)
if (coverage) {
  for (const [kind, stats] of Object.entries(coverage)) {
    process.stdout.write(
      `\n${kind} ${stats.bundled} / ${stats.total} have bundled assets\n`
    )
    for (const key of stats.missing)
      process.stdout.write(`  initials  ${key}\n`)
    for (const key of stats.broken)
      process.stdout.write(`  broken iconKey  ${key}\n`)
  }
  const referenced = new Set()
  for (const kind of ['providers', 'models', 'harnesses', 'organizations']) {
    for (const entity of catalogueData[kind] ?? []) {
      const resolved = resolveCoverage(kind, entity)
      if (resolved.iconKey) referenced.add(resolved.iconKey)
    }
  }
  const unused = assetKeys.filter((key) => !referenced.has(key))
  if (unused.length > 0) {
    process.stdout.write(
      '\nUnused bundled assets (available for catalogue adoption):\n'
    )
    for (const key of unused) process.stdout.write(`  ${key}\n`)
  }
}
for (const note of notes) process.stdout.write(`\nnote: ${note}\n`)
for (const warning of warnings) process.stdout.write(`\nwarning: ${warning}\n`)
for (const failure of failures) process.stderr.write(`\nerror: ${failure}\n`)

process.exit(failures.length > 0 ? 1 : 0)
