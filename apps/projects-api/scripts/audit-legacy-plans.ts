/**
 * Audit every file under plans/** and reports/** against 876 Projects.
 *
 * Categories mirror apps/projects-api/scripts/import-legacy-plans.ts:
 * - plan.md (exact) -> WikiPage kind implementation-plan, slug from run dir
 * - HANDOFF.md (exact) -> WikiPage kind handoff
 * - briefs/** text in a run dir (non-README, .md/.markdown/.txt) -> ImplementationBrief key from basename
 * - reports/** text in a run dir (non-README, .md/.markdown/.txt) -> AgentExecution fingerprint
 * - top-level reports/** (.md) -> AgentExecution fingerprint on matched or legacy run
 * - extra text inside a run dir -> WikiPage kind document, slug from relative path
 * - outside-run text -> WikiPage kind document on the PROJ-241 run, slug from relative path
 * - binary (png/jpg/etc.) -> skipped, listed with size; never stored
 * - excluded (plans/sep/27-projects-delivery) -> skipped, matches importer exclusion
 *
 * Uses the projects-api prisma client directly for bulk reads (no raw SQL).
 * Prints a per-category coverage table. Uncovered text must be 0 after backfill.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { prisma } from '../src/db/index.js'
import { disconnectDb } from '../src/db/index.js'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../../..')
const PLANS_ROOT = path.join(REPO_ROOT, 'plans')
const TOP_REPORTS_ROOT = path.join(REPO_ROOT, 'reports')

const TENANT_ID = 'prjten_e59c0709fe2046558a8c5109259dc3e1'
const EXCLUDE_PREFIX = 'plans/sep/27-projects-delivery'
const TEXT_EXTS = new Set(['.md', '.markdown', '.txt'])
const BINARY_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.bmp',
  '.pdf',
  '.zip',
  '.tar',
  '.gz',
  '.mp4',
  '.mov',
  '.woff',
  '.woff2',
])

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  const suffix = '\n\n… (truncated)'
  return value.slice(0, max - suffix.length) + suffix
}

function toKebab(value: string, maxLen: number): string {
  let s = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!s) s = 'item'
  if (s.length > maxLen) s = s.slice(0, maxLen).replace(/-+$/g, '') || 'item'
  return s
}

function toSlug(value: string): string {
  return toKebab(value, 200)
}

function inferHarness(toolDir: string): string | null {
  const d = toolDir.toLowerCase()
  if (d === 'codex') return 'codex-cli'
  if (d === 'codex-muse') return 'codex-cli'
  if (d === 'cline') return 'cline'
  if (d === 'opencode') return 'opencode'
  if (d === 'command-code') return 'command-code'
  if (d === 'gpt-web') return 'chatgpt-web'
  if (d === 'muse') return 'muse-code'
  return null
}

async function walkFiles(dir: string): Promise<string[]> {
  const out: string[] = []
  let entries: import('node:fs').Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walkFiles(full)))
    else if (e.isFile()) out.push(full)
  }
  return out
}

type Category =
  | 'plan'
  | 'handoff'
  | 'brief'
  | 'report'
  | 'top'
  | 'extra'
  | 'outside'
  | 'binary'
  | 'excluded'

async function main(): Promise<void> {
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } })
  if (!tenant) {
    console.error(`Tenant ${TENANT_ID} not found`)
    process.exit(1)
  }

  const planFiles = (await walkFiles(PLANS_ROOT)).filter((f) =>
    f.endsWith('/plan.md')
  )
  const runDirs: string[] = []
  for (const f of planFiles) {
    const rel = path.relative(REPO_ROOT, path.dirname(f))
    if (rel.startsWith(EXCLUDE_PREFIX)) continue
    if (rel.includes('27-projects-delivery')) continue
    runDirs.push(rel)
  }
  runDirs.sort()
  const runDirSet = new Set(runDirs)
  const inRun = (rel: string): string | null => {
    for (const rd of runDirSet) {
      if (rel === rd || rel.startsWith(rd + '/')) return rd
    }
    return null
  }

  const planAbs = await walkFiles(PLANS_ROOT)
  const topAbs = await walkFiles(TOP_REPORTS_ROOT)
  const allAbs = [...planAbs, ...topAbs].sort()

  type Row = { abs: string; rel: string; size: number; category: Category }
  const rows: Row[] = []
  for (const abs of allAbs) {
    const rel = path.relative(REPO_ROOT, abs)
    let size = 0
    try {
      const st = await fs.stat(abs)
      size = st.size
    } catch {
      size = 0
    }
    let category: Category
    if (
      rel.startsWith(EXCLUDE_PREFIX) ||
      rel.includes('27-projects-delivery')
    ) {
      category = 'excluded'
    } else {
      const ext = path.extname(abs).toLowerCase()
      if (BINARY_EXTS.has(ext)) {
        category = 'binary'
      } else {
        const base = path.basename(abs)
        const rd = inRun(rel)
        if (rel.startsWith('reports/')) {
          if (base.toLowerCase() === 'readme.md') category = 'outside'
          else if (TEXT_EXTS.has(ext)) category = 'top'
          else category = 'outside'
        } else if (rd === null) {
          category = 'outside'
          if (BINARY_EXTS.has(ext)) category = 'binary'
        } else if (base === 'plan.md') {
          category = 'plan'
        } else if (base === 'HANDOFF.md') {
          category = 'handoff'
        } else if (rel.includes('/briefs/')) {
          if (base.toLowerCase() === 'readme.md') category = 'extra'
          else if (TEXT_EXTS.has(ext)) category = 'brief'
          else category = 'extra'
        } else if (rel.includes('/reports/')) {
          if (base.toLowerCase() === 'readme.md') category = 'extra'
          else if (TEXT_EXTS.has(ext)) category = 'report'
          else category = 'binary'
        } else {
          category = 'extra'
        }
      }
    }
    rows.push({ abs, rel, size, category })
  }

  const runs = await (prisma as any).implementationRun.findMany({
    where: { tenantId: TENANT_ID },
  })
  const runBySourceRef = new Map<string, any>()
  for (const r of runs) {
    if (r.sourceRef) runBySourceRef.set(r.sourceRef, r)
  }

  const wikiPages = await (prisma as any).wikiPage.findMany({
    where: { tenantId: TENANT_ID },
  })
  const wikiSlugs = new Set<string>()
  for (const p of wikiPages) wikiSlugs.add(p.slug as string)

  const briefs = await (prisma as any).implementationBrief.findMany({
    where: { tenantId: TENANT_ID },
  })
  const briefKeysByRun = new Map<string, Set<string>>()
  for (const b of briefs) {
    const set = briefKeysByRun.get(b.runId) ?? new Set<string>()
    set.add(b.key as string)
    briefKeysByRun.set(b.runId, set)
  }

  const execs = await (prisma as any).agentExecution.findMany({
    where: { tenantId: TENANT_ID },
  })
  const fpByRun = new Map<string, Set<string>>()
  const fpGlobal = new Set<string>()
  for (const e of execs) {
    const fp = `${e.harnessKey ?? 'null'}::${(e.reportMarkdown ?? '').slice(0, 200)}::${(e.reportMarkdown ?? '').length}`
    fpGlobal.add(fp)
    const set = fpByRun.get(e.runId) ?? new Set<string>()
    set.add(fp)
    fpByRun.set(e.runId, set)
  }

  const counts: Record<
    Category,
    { total: number; covered: number; uncovered: number }
  > = {
    plan: { total: 0, covered: 0, uncovered: 0 },
    handoff: { total: 0, covered: 0, uncovered: 0 },
    brief: { total: 0, covered: 0, uncovered: 0 },
    report: { total: 0, covered: 0, uncovered: 0 },
    top: { total: 0, covered: 0, uncovered: 0 },
    extra: { total: 0, covered: 0, uncovered: 0 },
    outside: { total: 0, covered: 0, uncovered: 0 },
    binary: { total: 0, covered: 0, uncovered: 0 },
    excluded: { total: 0, covered: 0, uncovered: 0 },
  }
  const uncovered: Row[] = []
  const binaryList: Row[] = []

  for (const row of rows) {
    counts[row.category].total += 1
    if (row.category === 'excluded' || row.category === 'binary') {
      if (row.category === 'binary') binaryList.push(row)
      continue
    }
    let covered = false
    if (row.category === 'plan') {
      const rd = inRun(row.rel)!
      const base = toSlug(rd)
      const slug = toSlug(`${base}-plan`).slice(0, 200)
      covered = runBySourceRef.has(rd) && wikiSlugs.has(slug)
    } else if (row.category === 'handoff') {
      const rd = inRun(row.rel)!
      const base = toSlug(rd)
      const slug = toSlug(`${base}-handoff`).slice(0, 200)
      covered = runBySourceRef.has(rd) && wikiSlugs.has(slug)
    } else if (row.category === 'brief') {
      const rd = inRun(row.rel)!
      const run = runBySourceRef.get(rd)
      if (run) {
        const baseKey = toKebab(
          path.basename(row.abs, path.extname(row.abs)),
          90
        )
        const keys = briefKeysByRun.get(run.id)
        covered = !!keys && keys.has(baseKey)
      }
    } else if (row.category === 'report') {
      const rd = inRun(row.rel)!
      const run = runBySourceRef.get(rd)
      if (run) {
        let content = ''
        try {
          content = await fs.readFile(row.abs, 'utf8')
        } catch {
          content = ''
        }
        const relToRun = path.relative(path.join(REPO_ROOT, rd), row.abs)
        const parts = relToRun.split(path.sep)
        const tool = parts.length >= 3 ? parts[1] : ''
        const harness = inferHarness(tool)
        const reportMarkdown = truncate(content, 100000)
        const fp = `${harness ?? 'null'}::${reportMarkdown.slice(0, 200)}::${reportMarkdown.length}`
        const set = fpByRun.get(run.id)
        covered = !!set && set.has(fp)
      }
    } else if (row.category === 'top') {
      let content = ''
      try {
        content = await fs.readFile(row.abs, 'utf8')
      } catch {
        content = ''
      }
      const harness = inferHarness('gpt-web')
      const reportMarkdown = truncate(content, 100000)
      const fp = `${harness ?? 'null'}::${reportMarkdown.slice(0, 200)}::${reportMarkdown.length}`
      covered = fpGlobal.has(fp)
    } else if (row.category === 'extra' || row.category === 'outside') {
      const slug = toSlug(row.rel).slice(0, 200)
      covered = wikiSlugs.has(slug)
    }
    if (covered) counts[row.category].covered += 1
    else {
      counts[row.category].uncovered += 1
      uncovered.push(row)
    }
  }

  const total = rows.length
  const uncoveredText = uncovered.length
  console.log(`AUDIT total_files=${total} run_dirs=${runDirs.length}`)
  console.log('CATEGORY | TOTAL | COVERED | UNCOVERED')
  const order: Category[] = [
    'plan',
    'handoff',
    'brief',
    'report',
    'top',
    'extra',
    'outside',
    'binary',
    'excluded',
  ]
  for (const c of order) {
    const r = counts[c]
    console.log(
      `${c} | total=${r.total} covered=${r.covered} uncovered=${r.uncovered}`
    )
  }
  console.log(`UNCOVERED_TEXT_FILES=${uncoveredText}`)
  if (uncovered.length > 0) {
    console.log(`UNCOVERED (${uncovered.length}):`)
    for (const u of uncovered.slice(0, 200))
      console.log(`- ${u.rel} [${u.category}]`)
    if (uncovered.length > 200)
      console.log(`... and ${uncovered.length - 200} more`)
  } else {
    console.log('UNCOVERED (0)')
  }
  binaryList.sort((a, b) => a.rel.localeCompare(b.rel))
  console.log(`BINARY_SKIPPED (${binaryList.length}):`)
  for (const b of binaryList) console.log(`- ${b.rel} (${b.size} bytes)`)
  console.log(
    'AUDIT SUMMARY ' + JSON.stringify({ total, counts, uncoveredText })
  )

  await disconnectDb().catch(() => null)
}

main().catch(async (e) => {
  console.error(e)
  try {
    await disconnectDb()
  } catch {
    void 0
  }
  process.exit(1)
})
