import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))

const excludedDirectories = new Set([
  '.git',
  'node_modules',
  '.pnpm',
  '.venv',
  'vendor',
  '.next',
  '.turbo',
  '.cache',
  '.source',
  '.vercel',
  '.wrangler',
  'dist',
  'build',
  'out',
  'coverage',
  'generated',
  '_generated',
  'recovery',
  'recoveries',
  '.recovery',
  'archive',
  'archives',
  '.archive',
  '.backups',
  'worktrees',
])

function filesUnder(root, directory) {
  const absolute = path.join(root, directory)
  if (!existsSync(absolute)) return []
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    if (
      entry.isSymbolicLink() ||
      (entry.isDirectory() && excludedDirectories.has(entry.name))
    )
      return []
    const name = path.posix.join(directory, entry.name)
    return entry.isDirectory() ? filesUnder(root, name) : [name]
  })
}

function imports(source) {
  const text = source
    .replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '')
    .replace(/`[^`\n]*`/g, '')
  return [...text.matchAll(/^@([^\s]+)$|@([~\w./-]+\.md)\b/gm)].map(
    (match) => match[1] ?? match[2]
  )
}

// Routing uses Markdown links, repository-root .agents paths, and charter imports.
// Examples in fenced code blocks are not routing edges.
function references(source, filename) {
  const text = source.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '')
  const targets = new Set()
  for (const match of text.matchAll(/\[[^\]]+\]\(([^\s)]+)\)/g)) {
    const target = match[1].split('#')[0]
    if (!target || /^(?:[a-z]+:|\/)/i.test(target)) continue
    targets.add(
      path.posix.normalize(
        path.posix.join(path.posix.dirname(filename), target)
      )
    )
  }
  for (const match of text.matchAll(
    /(?<![\w/])\.agents\/(?:rules|skills)\/[\w./-]+\.(?:md|yaml|mjs)/g
  )) {
    targets.add(match[0])
  }
  for (const target of imports(source)) {
    targets.add(
      path.posix.normalize(
        path.posix.join(path.posix.dirname(filename), target)
      )
    )
  }
  return [...targets]
}

export function checkInstructions(root = repositoryRoot) {
  const errors = []
  const rules = filesUnder(root, '.agents/rules').filter((p) =>
    p.endsWith('.md')
  )
  const skills = filesUnder(root, '.agents/skills').filter((p) =>
    p.endsWith('.md')
  )
  const wrappers = filesUnder(root, '.claude/skills').filter((p) =>
    p.endsWith('.md')
  )
  const roots = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md']
  const localInstructions = filesUnder(root, '').filter(
    (file) =>
      !roots.includes(file) &&
      ['AGENTS.md', 'CLAUDE.md'].includes(path.posix.basename(file))
  )
  const lineBudgets = new Map([
    ['AGENTS.md', 200],
    ['CLAUDE.md', 25],
    ['GEMINI.md', 25],
    ...localInstructions.map((file) => [
      file,
      path.posix.basename(file) === 'AGENTS.md' ? 100 : 25,
    ]),
    ...rules
      .filter((file) => file.endsWith('/index.md'))
      .map((file) => [file, 100]),
  ])
  const sources = new Map()
  for (const file of [
    ...roots,
    ...localInstructions,
    ...rules,
    ...skills,
    ...wrappers,
  ]) {
    if (!existsSync(path.join(root, file))) {
      errors.push(`Missing instruction file: ${file}`)
      continue
    }
    sources.set(file, readFileSync(path.join(root, file), 'utf8'))
  }
  const edges = new Map()
  for (const [file, source] of sources) {
    const targets = references(source, file)
    edges.set(file, targets)
    for (const target of targets) {
      if (target.startsWith('../') || !existsSync(path.join(root, target))) {
        errors.push(`${file}: broken reference ${target}`)
      }
    }
    if (source.includes('.claude/rules/'))
      errors.push(`${file}: obsolete Claude rule reference`)
    if (file.startsWith('.agents/rules/') && !file.endsWith('/index.md')) {
      if (
        !source.includes('**Read when:**') ||
        !source.includes('**Skip when:**')
      ) {
        errors.push(`${file}: missing read/skip triggers`)
      }
    }
    const basename = path.posix.basename(file)
    const limit = lineBudgets.get(file)
    if (limit && source.trimEnd().split('\n').length > limit) {
      errors.push(`${file}: exceeds ${limit}-line budget`)
    }
    const eagerImports = imports(source)
    if (eagerImports.length && basename !== 'CLAUDE.md')
      errors.push(`${file}: eager instruction import`)
    if (basename === 'CLAUDE.md' && eagerImports.join('\n') !== 'AGENTS.md') {
      errors.push(`${file} must import only @AGENTS.md`)
    }
  }
  const automaticRules = filesUnder(root, '.claude/rules').filter((p) =>
    p.endsWith('.md')
  )
  if (automaticRules.length)
    errors.push('Do not recreate .claude/rules; use canonical on-demand rules')

  const reached = new Set()
  function visit(file) {
    if (reached.has(file)) return
    reached.add(file)
    for (const target of edges.get(file) ?? []) visit(target)
  }
  visit('AGENTS.md')
  for (const target of edges.get('AGENTS.md') ?? []) {
    if (target.startsWith('.agents/rules/') && !target.endsWith('/index.md')) {
      errors.push(`AGENTS.md must route through an index: ${target}`)
    }
  }
  // Skills are independently discoverable on-demand entrypoints.
  for (const file of skills.filter((p) => p.endsWith('/SKILL.md'))) visit(file)
  for (const file of rules) {
    if (!reached.has(file)) errors.push(`Orphaned rule: ${file}`)
  }
  const hashes = new Map()
  for (const [file, source] of sources) {
    if (
      !file.startsWith('.agents/rules/') &&
      !file.startsWith('.agents/skills/')
    )
      continue
    if (source.length < 500 || file.endsWith('/index.md')) continue
    const normalized = source.replace(/\s+/g, ' ').trim()
    const hash = createHash('sha256').update(normalized).digest('hex')
    if (hashes.has(hash))
      errors.push(
        `Duplicate canonical content: ${file} and ${hashes.get(hash)}`
      )
    hashes.set(hash, file)
  }
  for (const file of wrappers.filter((p) => p.endsWith('/SKILL.md'))) {
    const canonical = file.replace('.claude/skills/', '.agents/skills/')
    if (!(edges.get(file) ?? []).includes(canonical))
      errors.push(`${file}: must reference ${canonical}`)
    if ((sources.get(file) ?? '').trimEnd().split('\n').length > 20)
      errors.push(`${file}: wrapper exceeds 20 lines`)
  }
  return {
    errors,
    rules: rules.length,
    indexes: rules.filter((p) => p.endsWith('/index.md')).length,
    localInstructions: localInstructions.length,
    roots: Object.fromEntries(
      roots.map((file) => [
        file,
        {
          bytes: Buffer.byteLength(sources.get(file) ?? ''),
          lines: (sources.get(file) ?? '').trimEnd().split('\n').length,
        },
      ])
    ),
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = checkInstructions()
  if (result.errors.length) {
    console.error(result.errors.join('\n'))
    process.exitCode = 1
  } else if (process.argv.includes('--report')) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(
      `Instruction hygiene passed: ${result.rules} rule files, ${result.indexes} indexes, ${result.localInstructions} local instruction files.`
    )
  }
}
