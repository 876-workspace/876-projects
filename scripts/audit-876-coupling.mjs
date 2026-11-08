import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = 'docs/implementation/standalone-decoupling'
const categories = {
  A: 'Product domain',
  B: 'Hosted provider',
  C: 'Generic provider contract',
  D: 'Branding',
  E: 'Environment',
  F: 'Fixture',
  G: 'Documentation/history',
  H: 'Wire/persisted identity',
  I: 'Extraction artifact',
}
const symbols =
  /@876\/[\w./-]+|\bAPI_876[\w]*|\bX-876[\w-]*|\bNEXT_PUBLIC_[\w]*876[\w]*|\bSESSION_COOKIE_NAME|\b876[-_.][\w.-]+|\b(?:WorkOS|Core|Billing|Storage|Communications|Time|Work|Console|Enterprise|efesto)\b/gi
const textExtensions = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.md',
  '.mdx',
  '.sql',
  '.prisma',
  '.html',
  '.txt',
])
const fixture =
  /(?:^|\/)(?:tests?|__tests__|__fixtures__|verification|spikes|evals)(?:\/|$)|\.(?:test|spec)\./

function classify(path, symbol) {
  if (fixture.test(path))
    return [
      'F',
      'keep',
      'L1',
      'Test or fixture evidence; not a runtime requirement.',
    ]
  if (/\.mdx?$/.test(path) || path.startsWith('.agents/'))
    return [
      'G',
      'keep',
      'L1',
      'Review for public documentation/history preparation.',
    ]
  if (
    path.includes('.env') ||
    /^(?:API_876|NEXT_PUBLIC_|SESSION_COOKIE_NAME)/i.test(symbol)
  )
    return [
      'E',
      'rename',
      'P3',
      'Centralize configuration; isolate optional hosted settings.',
    ]
  if (/^(?:x-876|876_sk|876-session|876\.richdoc)/i.test(symbol))
    return [
      'H',
      'keep',
      'R1',
      'Protocol or persisted identity; branding does not authorize changing it.',
    ]
  if (/host-contracts\/|providers\/[^/]+\/types\.ts$/.test(path))
    return [
      'C',
      'keep',
      'P3',
      'Normalize the existing narrow product/provider contract.',
    ]
  if (path === 'apps/api/src/providers/index.ts')
    return [
      'C',
      'keep',
      'P3',
      'Existing provider registry remains the public composition owner.',
    ]
  if (/providers\/(?:[^/]+\/)?local(?:[./-]|$)/.test(path))
    return [
      'A',
      'keep',
      'P3',
      'Preserve the working local implementation while narrowing its contract.',
    ]
  if (path.startsWith('apps/api/src/providers/'))
    return [
      'A',
      'keep',
      'P3',
      'Community provider code (local, S3, contracts); no 876 provider implementations are bundled.',
    ]
  if (/src\/lib\/auth\//.test(path))
    return [
      'B',
      'remove',
      'M6',
      'Hosted implementation or current identity assumption; move behind private composition.',
    ]
  if (path.startsWith('sdk/src/shared/'))
    return [
      'I',
      'remove',
      'M6',
      'Folded ecosystem source; retain active consumers until their owning migration.',
    ]
  if (/^@876\//.test(symbol) && !/^@876\/projects(?:\/|$)/.test(symbol))
    return [
      'I',
      'remove',
      'M6',
      'Private ecosystem import is not a community product dependency.',
    ]
  if (/workos/i.test(symbol))
    return [
      'B',
      'remove',
      'M6',
      'Identity vendor belongs to optional hosted implementation.',
    ]
  if (/876|efesto/i.test(symbol))
    return [
      'D',
      'rename',
      'P6',
      'Current product/package branding; public rename is deferred by the owner.',
    ]
  return [
    'A',
    'keep',
    'R1',
    'Generic product vocabulary alone does not imply an external service dependency.',
  ]
}

function inventory() {
  const paths = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean)
    .sort()
  const records = [],
    violations = [],
    inputs = []
  for (const path of new Set(paths)) {
    if (
      path.startsWith(output + '/') ||
      path === 'scripts/audit-876-coupling.mjs' ||
      /(?:^|\/)(?:node_modules|dist|\.next|\.git)\//.test(path) ||
      /lock\.yaml$/.test(path)
    )
      continue
    if (path.includes('.env') && !path.endsWith('.env.example')) continue
    if (!textExtensions.has(extname(path)) && !path.endsWith('.env.example'))
      continue
    if (!existsSync(resolve(root, path))) continue
    const source = readFileSync(resolve(root, path), 'utf8')
    if (source.includes('\0')) continue
    const runtime =
      /\.(?:[cm]?js|jsx|ts|tsx|py)$/.test(path) && !fixture.test(path)
    inputs.push({
      path,
      digest: createHash('sha256').update(source).digest('hex'),
    })
    const matches = new Map()
    const lines = source.split('\n')
    for (let index = 0; index < lines.length; index++) {
      const line = path.endsWith('.env.example')
        ? lines[index].split('=')[0]
        : lines[index]
      for (const match of line.matchAll(symbols)) {
        const symbol = /^876_(?:sk_|app_secret)/i.test(match[0])
          ? '876_sk_[redacted]'
          : match[0]
        const found = matches.get(symbol) ?? new Set()
        found.add(index + 1)
        matches.set(symbol, found)
      }
      if (
        runtime &&
        path.startsWith('apps/api/src/modules/') &&
        /from\s+['"][^'"]*(?:providers\/[^'"]*\/876|platform\/service-credential)/.test(
          line
        )
      )
        violations.push({
          path,
          line: index + 1,
          reason:
            'Domain imports hosted implementation/credential instead of provider contract.',
          phase: 'P3',
        })
    }
    for (const [symbol, locations] of [...matches].sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      const [classification, action, phase, reason] = classify(path, symbol)
      records.push({
        path,
        symbol,
        lines: [...locations],
        runtime,
        classification,
        action,
        phase,
        owner:
          classification === 'B'
            ? '876 hosted distribution'
            : 'Projects product',
        reason,
      })
    }
  }
  const manifests = [
    'package.json',
    'sdk/package.json',
    'mcp/package.json',
    'cli/package.json',
  ].map((path) => {
    const manifest = JSON.parse(readFileSync(resolve(root, path), 'utf8'))
    return {
      path,
      name: manifest.name,
      private: manifest.private ?? false,
      dependencies: Object.entries(manifest.dependencies ?? {}).map(
        ([name, range]) => ({
          name,
          range,
          availability:
            name === '@876/projects' || name === '@876/agent-runtime'
              ? 'Internal publishable workspace package'
              : name.startsWith('@876/')
                ? 'Private dependency: remove before community release'
                : 'Registry dependency',
        })
      ),
      exports: Object.keys(manifest.exports ?? {}).sort(),
    }
  })
  return { categories, inputs, records, violations, manifests }
}

function markdown(data) {
  const counts = Object.keys(categories).map((key) => {
    const rows = data.records.filter((record) => record.classification === key)
    return (
      '| ' +
      [
        key,
        categories[key],
        rows.length,
        rows.filter((row) => row.runtime).length,
      ].join(' | ') +
      ' |'
    )
  })
  return (
    '# Standalone coupling inventory\n\n' +
    'Regenerate with node scripts/audit-876-coupling.mjs; verify with --check.\n' +
    'JSON records each path/symbol, line locations, source digest, classification, owner, action and target slice. Source lines and environment values are not retained.\n\n' +
    '| Class | Meaning | Records | Runtime records |\n| --- | --- | ---: | ---: |\n' +
    counts.join('\n') +
    '\n\n' +
    '## Scope and limits\n\n' +
    'Includes tracked and non-ignored new textual files. Excludes generated inventory, this script, lockfiles, binary/build output and real environment files. Classifications are transparent path/symbol rules in the script; they distinguish lexical product vocabulary from external requirements. They are a migration queue, not a secret/history audit or proof of production readiness.\n\n' +
    '## Reviewed boundary violations\n\n' +
    (data.violations.length
      ? data.violations
          .map(
            (row) =>
              '- ' +
              row.path +
              ':' +
              row.line +
              ' — ' +
              row.reason +
              ' (' +
              row.phase +
              ')'
          )
          .join('\n')
      : 'No direct hosted implementation imports found in domain modules.') +
    '\n\n## Catalog reconciliation\n\n' +
    'See [catalog reconciliation](catalog-reconciliation.json) and the [product boundary](../../architecture/projects-product-boundary.md). Hosted milestones must be explicitly projected to product goals; existing commercial record IDs and plan grants remain intact. New Teams capability/permissions do not authorize an automatic plan grant.\n'
  )
}

const data = inventory()
if (!data.inputs.length || !data.records.length)
  throw new Error('Inventory scanned no source or found no symbols.')
if (data.records.some((row) => !categories[row.classification]))
  throw new Error('Unclassified record.')
const artifacts = [
  [output + '/inventory.json', JSON.stringify(data, null, 2) + '\n'],
  [output + '/inventory.md', markdown(data)],
]
for (const [path, content] of artifacts) {
  const absolute = resolve(root, path)
  if (process.argv.includes('--check')) {
    if (!existsSync(absolute) || readFileSync(absolute, 'utf8') !== content)
      throw new Error('Stale inventory: ' + path)
  } else {
    mkdirSync(dirname(absolute), { recursive: true })
    writeFileSync(absolute, content)
  }
}
console.log(
  'Coupling inventory: ' +
    data.inputs.length +
    ' files, ' +
    data.records.length +
    ' classified records, ' +
    data.violations.length +
    ' domain violations.'
)
