// Deterministic icon acquisition. Probes pinned upstream sources in
// precedence order (explicit official URL, Lobe Icons, Simple Icons),
// sanitizes every fetch, and --apply writes assets + sources metadata +
// regenerated manifest. Anything unresolvable is reported, never invented.
// Usage: node scripts/sync.mjs [--catalogue-json <path>] [iconKeys...] [--apply]
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { looksMonochrome, validateBrandSvg } from './sanitize.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const CATEGORIES = ['providers', 'models', 'harnesses', 'organizations']

const overridesFile = JSON.parse(
  readFileSync(join(root, 'scripts', 'slug-overrides.json'), 'utf8')
)
const versions = overridesFile.versions
const licenses = overridesFile.licenses
const overrides = overridesFile.overrides ?? {}

function fail(message) {
  process.stderr.write(`[ai-branding sync] ${message}\n`)
  process.exit(2)
}

const args = process.argv.slice(2).filter((arg) => arg !== '--apply')
const apply = process.argv.includes('--apply')
let targets = []
const catalogueFlag = args.indexOf('--catalogue-json')
if (catalogueFlag >= 0) {
  const path = args[catalogueFlag + 1]
  if (!path) fail('--catalogue-json needs a file path')
  const catalogue = JSON.parse(readFileSync(path, 'utf8'))
  const manifestKeys = new Set(
    [
      ...readFileSync(
        join(root, '../../../sdk/src/shared/ai-branding/manifest.ts'),
        'utf8'
      ).matchAll(/^  '([^']+)': \{$/gm),
    ].map(([, key]) => key)
  )
  const wanted = new Set()
  for (const kind of ['providers', 'models', 'harnesses', 'organizations']) {
    for (const entity of catalogue[kind] ?? []) {
      const explicit = entity.iconKey ?? entity.logoKey
      if (explicit) wanted.add(explicit)
      else if (entity.key) wanted.add(`${kind}/${entity.key}`)
    }
  }
  targets = [...wanted].filter((key) => !manifestKeys.has(key)).sort()
  args.splice(catalogueFlag, 2)
}
targets.push(...args)

if (targets.length === 0)
  fail('usage: sync.mjs [--catalogue-json <path>] [iconKeys...] [--apply]')

for (const target of targets) {
  const [category, name] = target.split('/')
  if (
    !CATEGORIES.includes(category) ||
    !name ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)
  )
    fail(`invalid icon key: ${target}`)
}

function attemptsFor(iconKey) {
  const [category, name] = iconKey.split('/')
  const override = overrides[iconKey] ?? {}
  const attempts = []
  if (override.official)
    attempts.push({
      source: 'official',
      url: override.official,
      license: override.license,
    })
  if (category === 'organizations' || category === 'providers') {
    const slug = override.modelsDev ?? name
    attempts.push({
      source: 'models-dev',
      url: `https://models.dev/logos/${category === 'organizations' ? 'labs/' : ''}${slug}.svg`,
      license: 'MIT',
    })
  }
  if (override.lobe !== null) {
    const slug = override.lobe ?? name
    attempts.push({
      source: 'lobe-icons',
      url: `https://unpkg.com/@lobehub/icons-static-svg@${versions['lobe-icons']}/icons/${slug}.svg`,
      license: licenses['lobe-icons'],
    })
  }
  if (override.simpleIcons !== null) {
    const slug = override.simpleIcons ?? name
    attempts.push({
      source: 'simple-icons',
      url: `https://cdn.jsdelivr.net/npm/simple-icons@${versions['simple-icons']}/icons/${slug}.svg`,
      license: licenses['simple-icons'],
    })
  }
  return attempts
}

async function fetchText(url) {
  const response = await fetch(url, { redirect: 'follow' })
  if (response.status === 404) return { status: 404 }
  if (!response.ok) return { status: response.status }
  return { status: 200, text: await response.text() }
}

// Fail closed if the default cannot be fetched: otherwise a fallback logo may be bundled.
let defaultLogo
if (targets.some((key) => /^(organizations|providers)\//.test(key))) {
  const fetched = await fetchText('https://models.dev/logos/default.svg')
  if (fetched.status !== 200 || !fetched.text)
    fail('cannot fetch models.dev default logo')
  defaultLogo = fetched.text
}

const results = []
for (const iconKey of targets) {
  let resolved = null
  let lastReason = 'no source attempted'
  for (const attempt of attemptsFor(iconKey)) {
    let fetched
    try {
      fetched = await fetchText(attempt.url)
    } catch (error) {
      lastReason = `${attempt.source}: ${error.cause?.code ?? error.message}`
      continue
    }
    if (fetched.status === 404) {
      lastReason = `${attempt.source}: not found`
      continue
    }
    if (fetched.status !== 200 || !fetched.text) {
      lastReason = `${attempt.source}: HTTP ${fetched.status}`
      continue
    }
    if (attempt.source === 'models-dev' && fetched.text === defaultLogo) {
      lastReason = 'models-dev: default logo'
      continue
    }
    const checked = validateBrandSvg(fetched.text)
    if (!checked.ok) {
      lastReason = `${attempt.source}: rejected (${checked.reason})`
      continue
    }
    resolved = { ...attempt, svg: checked.svg }
    break
  }
  results.push({ iconKey, resolved, reason: resolved ? null : lastReason })
}

const sourcesPath = join(root, 'assets', 'sources.json')
if (apply) {
  const sources = JSON.parse(readFileSync(sourcesPath, 'utf8'))
  const today = new Date().toISOString().slice(0, 10)
  for (const { iconKey, resolved } of results) {
    if (!resolved) continue
    writeFileSync(join(root, 'assets', `${iconKey}.svg`), resolved.svg)
    sources[iconKey] = {
      source: resolved.source,
      sourceUrl: resolved.url,
      ...(resolved.license ? { license: resolved.license } : {}),
      monochrome: looksMonochrome(resolved.svg),
      verifiedAt: today,
    }
  }
  const ordered = { _comment: sources._comment }
  for (const key of Object.keys(sources)
    .filter((key) => !key.startsWith('_'))
    .sort())
    ordered[key] = sources[key]
  writeFileSync(sourcesPath, `${JSON.stringify(ordered, null, 2)}\n`)
  const regen = spawnSync(
    'node',
    [join(root, 'scripts', 'generate-manifest.mjs')],
    {
      encoding: 'utf8',
    }
  )
  if (regen.status !== 0) fail(`manifest regeneration failed: ${regen.stderr}`)
}

for (const { iconKey, resolved, reason } of results) {
  if (resolved)
    process.stdout.write(
      `${apply ? 'added' : 'would add'}  ${iconKey}  (${resolved.source} ${resolved.url})\n`
    )
  else process.stdout.write(`unresolved  ${iconKey}  (${reason})\n`)
}
if (!apply) process.stdout.write('\ndry run; pass --apply to write assets\n')
