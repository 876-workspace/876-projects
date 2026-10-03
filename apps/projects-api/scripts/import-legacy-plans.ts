/**
 * Import existing plans/** into 876 Projects as implemented work.
 *
 * Idempotent legacy importer. Uses the projects-api service layer directly
 * (projects / issues / delivery / wiki / development-links / labels) — not raw SQL.
 *
 * For each run directory under plans/<month>/<run>/ (plan.md, briefs/**, reports/**, HANDOFF.md):
 * - picks a Projects project by app/product keywords (via projects.list), fallback PROJ
 * - matches an existing issue by explicit identifier, else title search; else creates
 *   an issue titled from the plan H1 (status done, label legacy-import)
 * - creates an ImplementationRun with sourceRef = run dir path (idempotent)
 * - stores plan.md as WikiPage kind implementation-plan (HANDOFF.md as handoff)
 * - each brief file -> ImplementationBrief (completed); each report file -> AgentExecution
 *   (implementer, completed, accepted) with harness/route/model mapping
 * - PR numbers / commit SHAs explicitly named in plan.md -> dev links on the issue
 *
 * Import-only completion bypass: runs are flipped to completed via
 * delivery.repository.updateRun directly (explicit import-only path, not a public
 * route) so the completion gate (open checks/criteria) does not block legacy imports.
 * All other writes go through the service layer. Dry run (--dry-run) writes nothing.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { prisma } from '../src/db/index.js'
import { disconnectDb } from '../src/db/index.js'
import * as projectsService from '../src/modules/projects/index.js'
import * as issuesService from '../src/modules/issues/index.js'
import * as deliveryRuns from '../src/modules/delivery/delivery.service.js'
import * as deliveryRepo from '../src/modules/delivery/delivery.repository.js'
import {
  buildLegacyBackfillReport,
  legacyBackfillSourceRef,
} from '../src/modules/delivery/delivery.report-service.js'
import * as wikiService from '../src/modules/wiki/index.js'
import * as devLinksService from '../src/modules/development-links/index.js'
import * as labelsService from '../src/modules/labels/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../src/platform/timestamps.js'
import { generateId } from '../src/platform/ids.js'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../../..')
const PLANS_ROOT = path.join(REPO_ROOT, 'plans')
const TOP_REPORTS_ROOT = path.join(REPO_ROOT, 'reports')

const TENANT_ID = 'prjten_e59c0709fe2046558a8c5109259dc3e1'
const FALLBACK_PROJECT_KEY = 'PROJ'
const EXCLUDE_PREFIX = 'plans/sep/27-projects-delivery'
const LEGACY_ISSUE_TITLE = 'Legacy implementation history'
const LEGACY_LABEL = 'legacy-import'
const NEEDS_ASSOC_LABEL = 'needs-association'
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
const EXTRA_OUTSIDE_RUN_REF = 'legacy/extra-outside-files'

const KNOWN_PROJECT_KEYS = new Set([
  'BILL',
  'BOOKS',
  'CAR',
  'CHAT',
  'CONSOLE',
  'COUR',
  'CRM',
  'ENT',
  'ENTR',
  'HR',
  'INV',
  'PROJ',
  'TRI',
  'WIDG',
  'WORK',
])

type Counts = {
  runsDiscovered: number
  runsCreated: number
  runsExisting: number
  issuesMatched: number
  issuesCreated: number
  briefsCreated: number
  briefsSkipped: number
  executionsCreated: number
  executionsSkipped: number
  wikiCreated: number
  wikiSkipped: number
  devLinksCreated: number
  devLinksSkipped: number
  legacyReportsAttached: number
  unmatchedLegacyRuns: number
  nonTextSkipped: number
  extraWikiCreated: number
  extraWikiSkipped: number
  outsideWikiCreated: number
  outsideWikiSkipped: number
  binarySkipped: number
}

type RunInfo = {
  runDir: string
  absDir: string
  planPath: string
  planContent: string
  h1: string
  briefFiles: Array<{ abs: string; rel: string; tool: string; name: string }>
  reportFiles: Array<{ abs: string; rel: string; tool: string; name: string }>
  handoffPath: string | null
  handoffContent: string | null
}

const warnings: string[] = []

function arg(name: string): boolean {
  return process.argv.includes(name)
}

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
    if (e.isDirectory()) {
      out.push(...(await walkFiles(full)))
    } else if (e.isFile()) {
      out.push(full)
    }
  }
  return out
}

function extractH1(markdown: string, fallback: string): string {
  const lines = markdown.split('\n')
  for (const line of lines) {
    const m = line.match(/^#\s+(.+?)\s*$/)
    if (m) return m[1].trim().slice(0, 300)
  }
  return fallback.slice(0, 300)
}

function cleanTitleForSearch(h1: string): string {
  return h1
    .replace(/^implementation plan:\s*/i, '')
    .replace(/^brief\s*[—–-]\s*/i, '')
    .trim()
}

function extractPlanSummary(planContent: string): string {
  const lines = planContent.split('\n')
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    if (/^#\s+/.test(lines[i])) {
      start = i + 1
      break
    }
  }
  const overviewIdx = lines.findIndex(
    (l, i) => i >= start && /^##\s+overview/i.test(l)
  )
  let chunk: string
  if (overviewIdx >= 0) {
    const section: string[] = []
    for (
      let i = overviewIdx + 1;
      i < lines.length && section.join('\n').length < 2000;
      i++
    ) {
      if (/^##\s+/.test(lines[i])) break
      section.push(lines[i])
    }
    chunk = section.join('\n').trim()
  } else {
    chunk = lines.slice(start).join('\n').trim()
  }
  if (!chunk) chunk = planContent.slice(0, 2000)
  return truncate(chunk, 2000)
}

function extractBranch(planContent: string): {
  working: string | null
  base: string | null
} {
  const branchRe = /\*\*[^*]*branch[^*]*\*\*:\s*`([^`]+)`/i
  const m = planContent.match(branchRe)
  let working: string | null = null
  let base: string | null = null
  if (m) {
    working = m[1].trim().slice(0, 200).split(/\s+/)[0] ?? null
    if (working && working.length === 0) working = null
  }
  const baseRe =
    /\(from\s+`([^`]+)`\s+@|\(cut from\s+`([^`]+)`\s+@|\bBase:\s*`([^`]+)`/i
  const b = planContent.match(baseRe)
  if (b) base = (b[1] ?? b[2] ?? b[3] ?? '').trim().slice(0, 200) || null
  return { working, base }
}

function extractHeaderIssue(planContent: string): string | null {
  const headerRe =
    /^\s*-\s*\*\*(?:issue|projects issue|epic)\b[^:]*:\s*\**\s*`?([A-Z]{2,10}-\d+)`?/im
  const m = planContent.match(headerRe)
  if (m) {
    const key = m[1].toUpperCase()
    const proj = key.split('-')[0]
    if (KNOWN_PROJECT_KEYS.has(proj)) return key
  }
  return null
}

function extractAllIdentifiers(planContent: string): string[] {
  const re = /\b([A-Z]{2,10})-(\d+)\b/g
  const seen = new Set<string>()
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(planContent)) !== null) {
    const proj = m[1].toUpperCase()
    if (!KNOWN_PROJECT_KEYS.has(proj)) continue
    if (proj === 'PR') continue
    const ident = `${proj}-${m[2]}`
    if (!seen.has(ident)) {
      seen.add(ident)
      out.push(ident)
    }
  }
  return out
}

function extractParentRun(planContent: string): string | null {
  const re =
    /(?:parent\s*run|supersedes?)\s*:\s*`?((?:plans\/)?(?:aug|sep|jul)\/[a-z0-9][a-z0-9\-_/]*)\/?`?/i
  const m = planContent.match(re)
  if (m) {
    let p = m[1].trim().replace(/\/+$/g, '')
    if (!p.startsWith('plans/')) p = `plans/${p}`
    return p
  }
  const bare = planContent.match(
    /`(plans\/(?:aug|sep|jul)\/[a-z0-9][a-z0-9\-_]*)`?/i
  )
  if (
    bare &&
    /parent|supersede/i.test(
      planContent.slice(Math.max(0, (bare.index ?? 0) - 80), bare.index ?? 0)
    )
  ) {
    return bare[1].replace(/\/+$/g, '')
  }
  return null
}

function extractPRNumbers(planContent: string): number[] {
  const re = /PR\s+#(\d{1,5})/g
  const seen = new Set<number>()
  let m: RegExpExecArray | null
  while ((m = re.exec(planContent)) !== null) {
    const n = Number(m[1])
    if (n >= 1 && n <= 99999) seen.add(n)
  }
  return [...seen].slice(0, 20)
}

function extractCommitSHAs(planContent: string): string[] {
  const re = /\b[0-9a-f]{7,40}\b/g
  const seen = new Set<string>()
  let m: RegExpExecArray | null
  const lower = planContent
  while ((m = re.exec(planContent)) !== null) {
    const sha = m[0].toLowerCase()
    if (!/[a-f]/.test(sha)) continue
    if (/^[0-9]+$/.test(sha)) continue
    const idx = m.index
    const ctx = lower.slice(Math.max(0, idx - 60), idx + 60).toLowerCase()
    const explicit =
      /sha|commit|merge|branch|main|cut from|from `main`|@|base|pr #|checked out/.test(
        ctx
      )
    if (!explicit) continue
    if (seen.size >= 20) break
    seen.add(sha)
  }
  return [...seen]
}

const PROJECT_KEYWORDS: Array<{ key: string; words: string[] }> = [
  {
    key: 'COUR',
    words: [
      'courier',
      'couriers',
      'mailbox',
      'warehouse receiving',
      'shipping address',
    ],
  },
  {
    key: 'BILL',
    words: [
      'billing',
      'commercial engine',
      'account ledger',
      'sales receipt',
      'banking foundation',
      'billing-api',
      'billing runtime',
    ],
  },
  {
    key: 'INV',
    words: [
      'invoice',
      'quote',
      'credit note',
      'price list',
      'customer import',
      'invoice dashboard',
      'customer activity',
      'transaction accordion',
      'global add',
      'invoice docs',
      'email settings',
      'document template',
      'expenses domain',
      'payment',
      'refund',
      'receivable',
    ],
  },
  { key: 'CRM', words: ['crm', 'support desk', 'request note'] },
  { key: 'CONSOLE', words: ['console'] },
  {
    key: 'PROJ',
    words: [
      '876 projects',
      'projects phase',
      'projects-',
      'delivery module',
      'implementation run',
      'task list',
      'milestone',
      'gantt',
      'work breakdown',
      'wbs',
      'cycle',
    ],
  },
  {
    key: 'WORK',
    words: [
      'work service',
      'work widget',
      'work calendar',
      'productivity plane',
      'unified time',
      'time tracking',
    ],
  },
  { key: 'WIDG', words: ['widget'] },
  { key: 'BOOKS', words: ['books', 'accounting provider'] },
  { key: 'CHAT', words: ['876 chat', 'chat'] },
  { key: 'CAR', words: ['career', 'candidate', 'recruiting', 'job listing'] },
  {
    key: 'HR',
    words: ['  hr ', ' hr-', 'worker domain', 'employee profile', 'leave'],
  },
  { key: 'ENTR', words: ['enterprise'] },
  { key: 'ENT', words: ['enterprise self-service', 'enterprise work profile'] },
]

function mapProject(
  h1: string,
  runDir: string,
  planContent: string
): { key: string; confident: boolean } {
  const hay = `${h1}\n${runDir}\n${planContent.slice(0, 5000)}`.toLowerCase()
  const scores = new Map<string, number>()
  for (const entry of PROJECT_KEYWORDS) {
    let score = 0
    for (const w of entry.words) {
      if (hay.includes(w.toLowerCase())) score += w.length >= 8 ? 2 : 1
    }
    scores.set(entry.key, score)
  }
  let best = FALLBACK_PROJECT_KEY
  let bestScore = 0
  let ties = 0
  for (const [key, score] of scores) {
    if (score > bestScore) {
      bestScore = score
      best = key
      ties = 1
    } else if (score === bestScore && score > 0) {
      ties += 1
    }
  }
  if (bestScore === 0) return { key: FALLBACK_PROJECT_KEY, confident: false }
  if (ties > 1) {
    const tied = [...scores.entries()]
      .filter(([, s]) => s === bestScore)
      .map(([k]) => k)
    const hasBillInvTie = tied.includes('BILL') && tied.includes('INV')
    if (hasBillInvTie) {
      const billCount = (hay.match(/billing/g) ?? []).length
      const invCount = (hay.match(/invoice/g) ?? []).length
      if (billCount === invCount)
        return { key: FALLBACK_PROJECT_KEY, confident: false }
      return { key: billCount > invCount ? 'BILL' : 'INV', confident: true }
    }
    return { key: FALLBACK_PROJECT_KEY, confident: false }
  }
  return { key: best, confident: true }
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

const MODEL_ALIASES: Array<{ match: RegExp; key: string }> = [
  { match: /muse-spark-1\.3-contributor/i, key: 'muse-spark-1.3-contributor' },
  { match: /gpt-6-sol/i, key: 'gpt-6-sol' },
  { match: /gpt-6-luna/i, key: 'gpt-6-luna' },
  { match: /gpt-6-astra/i, key: 'gpt-6-astra' },
  { match: /gpt-5\.6-terra/i, key: 'gpt-5.6-terra' },
  { match: /gpt-5\.6-sol/i, key: 'gpt-5.6-sol' },
  { match: /gemini-3\.8-flash/i, key: 'gemini-3.8-flash' },
  { match: /gemini-3\.1-pro/i, key: 'gemini-3.1-pro' },
  { match: /claude-opus-5-5/i, key: 'claude-opus-5-5' },
  { match: /claude-sonnet-5/i, key: 'claude-sonnet-5' },
  { match: /deepseek-v4\.1-flash/i, key: 'deepseek-v4.1-flash' },
  { match: /deepseek-v4-pro/i, key: 'deepseek-v4-pro' },
]

function explicitModelKey(text: string): string | null {
  for (const alias of MODEL_ALIASES) {
    if (alias.match.test(text)) return alias.key
  }
  return null
}

function inferRoute(
  toolDir: string,
  fileContent: string,
  planContent: string
): {
  routeKey: string | null
  rawProfile: string | null
  modelKey: string | null
} {
  const harness = inferHarness(toolDir)
  const explicit = explicitModelKey(`${fileContent}\n${planContent}`)
  if (harness !== 'codex-cli')
    return { routeKey: null, rawProfile: null, modelKey: explicit }
  const combined = `${fileContent}\n${planContent}`
  const lower = combined.toLowerCase()
  const isMuse =
    toolDir.toLowerCase() === 'codex-muse' ||
    /-p\s+muse\b/i.test(combined) ||
    /muse profile/i.test(combined)
  const isOpenRouter = /-p\s+openrouter\b/i.test(combined)
  void lower
  if (isMuse)
    return {
      routeKey: 'muse',
      rawProfile: 'muse',
      modelKey: 'muse-spark-1.3-contributor',
    }
  if (isOpenRouter)
    return {
      routeKey: 'openrouter',
      rawProfile: 'openrouter',
      modelKey: explicit,
    }
  return { routeKey: 'native', rawProfile: 'native', modelKey: explicit }
}

async function createCompletedExecution(params: {
  runId: string
  briefId: string | null
  harnessKey: string | null
  routeKey: string | null
  rawProfile: string | null
  modelKey: string | null
  reportMarkdown: string
  reportSummary: string
}): Promise<void> {
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await deliveryRepo.createExecution({
    id: generateId('agentExecution'),
    tenantId: TENANT_ID,
    runId: params.runId,
    stepId: null,
    briefId: params.briefId,
    parentExecutionId: null,
    sourceRef: null,
    role: 'implementer',
    harnessKey: params.harnessKey,
    harnessVersion: null,
    routeKey: params.routeKey,
    rawProfile: params.rawProfile,
    modelKey: params.modelKey,
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    status: 'completed',
    startedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  try {
    await deliveryRepo.updateExecution(row.id, {
      reportMarkdown: params.reportMarkdown,
      reportSummary: params.reportSummary,
      reportOutcome: 'completed',
      status: 'completed',
      accepted: true,
      finishedAt: now,
      updatedAt: now,
    })
  } catch (e) {
    await prisma.agentExecution
      .delete({ where: { id: row.id } })
      .catch(() => null)
    throw e
  }
  // New imports write first-class reports directly instead of relying on a
  // later migration pass. Idempotent on the deterministic legacy sourceRef.
  const legacyRef = legacyBackfillSourceRef(row.id)
  const existingReport = await prisma.agentExecutionReport
    .findFirst({ where: { executionId: row.id, sourceRef: legacyRef } })
    .catch(() => null)
  if (!existingReport) {
    const mapped = buildLegacyBackfillReport({
      id: row.id,
      role: 'implementer',
      reportMarkdown: params.reportMarkdown,
      reportSummary: params.reportSummary,
      reportOutcome: 'completed',
      finishedAt: now,
      updatedAt: now,
    })
    if (mapped) {
      const count = await prisma.agentExecutionReport
        .count({ where: { executionId: row.id } })
        .catch(() => 0)
      await prisma.agentExecutionReport
        .create({
          data: {
            id: generateId('agentExecutionReport'),
            tenantId: TENANT_ID,
            executionId: row.id,
            sequence: count + 1,
            ...mapped,
          },
        })
        .catch((e: { code?: unknown }) => {
          if (e.code !== 'P2002') throw e
        })
    }
  }
}

async function main(): Promise<void> {
  const dryRun = arg('--dry-run')
  const organizationIdHolder: { id: string } = { id: '' }

  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } })
  if (!tenant) {
    console.error(`Tenant ${TENANT_ID} not found`)
    process.exit(1)
  }
  organizationIdHolder.id = tenant.organizationId
  const organizationId = tenant.organizationId
  console.log(`Tenant ${TENANT_ID} org ${organizationId} dryRun=${dryRun}`)

  const projList = await projectsService.list(organizationId, { limit: 100 })
  if (projList.error) {
    console.error(`projects.list failed: ${projList.error.message}`)
    process.exit(1)
  }
  const projectByKey = new Map(
    (projList.data?.items ?? []).map((p) => [p.key.toUpperCase(), p])
  )
  console.log(
    `Workspace projects: ${(projList.data?.items ?? []).map((p) => p.key).join(',')}`
  )
  if (!projectByKey.has(FALLBACK_PROJECT_KEY)) {
    console.error(`Fallback project ${FALLBACK_PROJECT_KEY} missing`)
    process.exit(1)
  }

  if (!dryRun) {
    await labelsService.resolveLabel(TENANT_ID, LEGACY_LABEL)
    await labelsService.resolveLabel(TENANT_ID, NEEDS_ASSOC_LABEL)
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
  console.log(
    `Discovered ${runDirs.length} run dirs (excluded ${EXCLUDE_PREFIX})`
  )

  const counts: Counts = {
    runsDiscovered: runDirs.length,
    runsCreated: 0,
    runsExisting: 0,
    issuesMatched: 0,
    issuesCreated: 0,
    briefsCreated: 0,
    briefsSkipped: 0,
    executionsCreated: 0,
    executionsSkipped: 0,
    wikiCreated: 0,
    wikiSkipped: 0,
    devLinksCreated: 0,
    devLinksSkipped: 0,
    legacyReportsAttached: 0,
    unmatchedLegacyRuns: 0,
    nonTextSkipped: 0,
    extraWikiCreated: 0,
    extraWikiSkipped: 0,
    outsideWikiCreated: 0,
    outsideWikiSkipped: 0,
    binarySkipped: 0,
  }

  const runsByDir = new Map<string, RunInfo>()
  for (const runDir of runDirs) {
    const absDir = path.join(REPO_ROOT, runDir)
    const planPath = path.join(absDir, 'plan.md')
    let planContent = ''
    try {
      planContent = await fs.readFile(planPath, 'utf8')
    } catch (e) {
      warnings.push(`${runDir}: cannot read plan.md (${String(e)})`)
      continue
    }
    const h1 = extractH1(planContent, runDir)
    const briefRoot = path.join(absDir, 'briefs')
    const reportRoot = path.join(absDir, 'reports')
    const briefAbs = await walkFiles(briefRoot)
    const reportAbs = await walkFiles(reportRoot)
    const toEntry = (abs: string, root: string) => {
      const rel = path.relative(absDir, abs)
      const parts = rel.split(path.sep)
      const tool = parts.length >= 3 ? parts[1] : ''
      return {
        abs,
        rel: path.relative(REPO_ROOT, abs),
        tool,
        name: path.basename(abs),
      }
    }
    const briefFiles = briefAbs
      .filter((f) => {
        const b = path.basename(f).toLowerCase()
        if (b === 'readme.md') return false
        if (!TEXT_EXTS.has(path.extname(b))) {
          counts.nonTextSkipped += 1
          return false
        }
        return true
      })
      .map((f) => toEntry(f, briefRoot))
      .sort((a, b) => a.rel.localeCompare(b.rel))
    const reportFiles = reportAbs
      .filter((f) => {
        const b = path.basename(f).toLowerCase()
        if (b === 'readme.md') return false
        if (!TEXT_EXTS.has(path.extname(b))) {
          counts.nonTextSkipped += 1
          return false
        }
        return true
      })
      .map((f) => toEntry(f, reportRoot))
      .sort((a, b) => a.rel.localeCompare(b.rel))
    let handoffPath: string | null = null
    let handoffContent: string | null = null
    try {
      const hp = path.join(absDir, 'HANDOFF.md')
      handoffContent = await fs.readFile(hp, 'utf8')
      handoffPath = hp
    } catch {
      handoffPath = null
    }
    runsByDir.set(runDir, {
      runDir,
      absDir,
      planPath,
      planContent,
      h1,
      briefFiles,
      reportFiles,
      handoffPath,
      handoffContent,
    })
  }

  const issueCache = new Map<
    string,
    { id: string; identifier: string; projectKey: string }
  >()
  let legacyIssue: { id: string; identifier: string } | null = null
  // Read through a function: the variable is assigned inside a closure, which
  // control-flow narrowing cannot see, so a direct read narrows to `null`.
  const currentLegacyIssue = () => legacyIssue

  async function ensureLegacyIssue(): Promise<{
    id: string
    identifier: string
  }> {
    if (legacyIssue) return legacyIssue
    const found = await issuesService.list(organizationId, {
      q: LEGACY_ISSUE_TITLE,
      limit: 10,
    })
    const exact = found.data?.items.find(
      (i) =>
        i.title.toLowerCase() === LEGACY_ISSUE_TITLE.toLowerCase() &&
        i.projectKey === FALLBACK_PROJECT_KEY
    )
    if (exact) {
      legacyIssue = { id: exact.id, identifier: exact.identifier }
      return legacyIssue
    }
    if (dryRun) {
      legacyIssue = { id: 'dry-run-legacy', identifier: 'PROJ-?' }
      return legacyIssue
    }
    const created = await issuesService.create(organizationId, {
      projectId: FALLBACK_PROJECT_KEY,
      title: LEGACY_ISSUE_TITLE,
      description:
        'Catch-all for legacy plan runs that could not be confidently associated to a specific issue. Created by the legacy plans import; labelled needs-association for later triage.',
      status: 'done',
      labelIds: [LEGACY_LABEL, NEEDS_ASSOC_LABEL],
    })
    if (created.error) {
      throw new Error(
        `Cannot create legacy history issue: ${created.error.message}`
      )
    }
    counts.issuesCreated += 1
    legacyIssue = { id: created.data.id, identifier: created.data.identifier }
    console.log(`Created legacy issue ${legacyIssue.identifier}`)
    return legacyIssue
  }

  async function resolveIssueForRun(
    run: RunInfo,
    projectKey: string,
    confident: boolean,
    depth = 0
  ): Promise<{
    id: string
    identifier: string
    projectKey: string
    matched: boolean
  }> {
    const cacheKey = run.runDir
    const cached = issueCache.get(cacheKey)
    if (cached) return { ...cached, matched: true }

    const headerIdent = extractHeaderIssue(run.planContent)
    const candidates: string[] = []
    if (headerIdent) candidates.push(headerIdent)
    for (const ident of extractAllIdentifiers(run.planContent)) {
      if (!candidates.includes(ident)) candidates.push(ident)
    }
    for (const ident of candidates.slice(0, 5)) {
      const res = await issuesService.retrieve(organizationId, ident)
      if (!res.error && res.data) {
        const rec = {
          id: res.data.id,
          identifier: res.data.identifier,
          projectKey: res.data.projectKey,
        }
        issueCache.set(cacheKey, rec)
        return { ...rec, matched: true }
      }
    }

    const searchTitle = cleanTitleForSearch(run.h1)
    if (searchTitle.length >= 4) {
      const listed = await issuesService.list(organizationId, {
        q: searchTitle.slice(0, 80),
        limit: 10,
      })
      if (!listed.error && listed.data) {
        const norm = searchTitle.toLowerCase()
        const exact = listed.data.items.find(
          (i) =>
            i.title.toLowerCase() === run.h1.toLowerCase() ||
            i.title.toLowerCase() === norm
        )
        if (exact) {
          const rec = {
            id: exact.id,
            identifier: exact.identifier,
            projectKey: exact.projectKey,
          }
          issueCache.set(cacheKey, rec)
          return { ...rec, matched: true }
        }
        const contains = listed.data.items.find((i) => {
          const t = i.title.toLowerCase()
          return norm.length > 12 && (t.includes(norm) || norm.includes(t))
        })
        if (contains && confident) {
          const rec = {
            id: contains.id,
            identifier: contains.identifier,
            projectKey: contains.projectKey,
          }
          issueCache.set(cacheKey, rec)
          return { ...rec, matched: true }
        }
      }
    }

    if (depth < 4) {
      const parent = extractParentRun(run.planContent)
      if (parent && runsByDir.has(parent) && parent !== run.runDir) {
        const parentRun = runsByDir.get(parent)!
        const parentMapped = mapProject(
          parentRun.h1,
          parent,
          parentRun.planContent
        )
        const parentIssue = await resolveIssueForRun(
          parentRun,
          parentMapped.key,
          parentMapped.confident,
          depth + 1
        )
        issueCache.set(cacheKey, {
          id: parentIssue.id,
          identifier: parentIssue.identifier,
          projectKey: parentIssue.projectKey,
        })
        return { ...parentIssue, matched: true }
      }
    }

    if (!confident) {
      const leg = await ensureLegacyIssue()
      const rec = {
        id: leg.id,
        identifier: leg.identifier,
        projectKey: FALLBACK_PROJECT_KEY,
      }
      if (!dryRun) issueCache.set(cacheKey, rec)
      return { ...rec, matched: true }
    }

    const summary = extractPlanSummary(run.planContent)
    if (dryRun) {
      const rec = {
        id: `dry-run-${run.runDir}`,
        identifier: 'DRY-RUN',
        projectKey,
      }
      return { ...rec, matched: false }
    }
    const created = await issuesService.create(organizationId, {
      projectId: projectKey,
      title: (cleanTitleForSearch(run.h1) || run.h1).slice(0, 300),
      description: summary,
      status: 'done',
      labelIds: [LEGACY_LABEL],
    })
    if (created.error) {
      warnings.push(
        `${run.runDir}: issue create failed (${created.error.message}); falling back to legacy issue`
      )
      const leg = await ensureLegacyIssue()
      return {
        id: leg.id,
        identifier: leg.identifier,
        projectKey: FALLBACK_PROJECT_KEY,
        matched: true,
      }
    }
    counts.issuesCreated += 1
    const rec = {
      id: created.data.id,
      identifier: created.data.identifier,
      projectKey: created.data.projectKey,
    }
    issueCache.set(cacheKey, rec)
    return { ...rec, matched: false }
  }

  function completeRunForImportNote(): void {
    void 0
  }
  completeRunForImportNote()

  for (const runDir of runDirs) {
    const run = runsByDir.get(runDir)!
    try {
      const mapped = mapProject(run.h1, runDir, run.planContent)
      const projectKey = projectByKey.has(mapped.key)
        ? mapped.key
        : FALLBACK_PROJECT_KEY
      const issue = await resolveIssueForRun(run, projectKey, mapped.confident)
      if (
        issue.matched &&
        issue.identifier !== 'DRY-RUN' &&
        !issue.identifier.startsWith('dry-run')
      ) {
        if (!dryRun && !issueCache.has(runDir)) {
        }
      }
      if (!dryRun) {
        if (issue.identifier === currentLegacyIssue()?.identifier) {
          counts.unmatchedLegacyRuns += 1
        } else if (issue.matched) {
          counts.issuesMatched += 1
        }
      } else {
        if (issue.identifier === 'DRY-RUN' || issue.identifier === 'PROJ-?') {
          if (!mapped.confident) counts.unmatchedLegacyRuns += 1
        } else if (issue.matched) {
          counts.issuesMatched += 1
        }
      }

      const { working, base } = extractBranch(run.planContent)
      const strategy = run.briefFiles.length > 0 ? 'delegated' : 'direct'
      const runTitle = run.h1.slice(0, 300)

      let runId: string
      let runCreated = false
      if (dryRun) {
        runId = `dry-run-${runDir}`
      } else {
        const issueRefForRun = issue.id.startsWith('dry-run')
          ? `${FALLBACK_PROJECT_KEY}-1`
          : issue.identifier
        const created = await deliveryRuns.createRun(
          organizationId,
          issueRefForRun,
          {
            title: runTitle,
            strategy: strategy as 'direct' | 'delegated',
            baseBranch: base,
            workingBranch: working,
            sourceRef: runDir,
          }
        )
        if (created.error) {
          if (issue.identifier !== issueRefForRun) {
            const retry = await deliveryRuns.createRun(
              organizationId,
              issue.identifier,
              {
                title: runTitle,
                strategy: strategy as 'direct' | 'delegated',
                baseBranch: base,
                workingBranch: working,
                sourceRef: runDir,
              }
            )
            if (retry.error)
              throw new Error(
                `createRun failed: ${retry.error.message} (issue ${issue.identifier})`
              )
            runId = retry.data.run.id
            runCreated = retry.data.created
          } else {
            throw new Error(
              `createRun failed: ${created.error.message} (issue ${issue.identifier})`
            )
          }
        } else {
          runId = created.data.run.id
          runCreated = created.data.created
        }
        if (runCreated) counts.runsCreated += 1
        else counts.runsExisting += 1
      }

      if (!dryRun) {
        // Import-only bulk path (not a public route): briefs go straight through
        // delivery.repository — one list plus one insert per brief — with the same
        // key uniqueness, title/body truncation, and completed status the service
        // applies. Idempotent on brief key.
        const existingBriefRows = await deliveryRepo
          .listBriefsByRun(TENANT_ID, runId)
          .catch(() => [])
        const existingKeys = new Set(existingBriefRows.map((b) => b.key))
        const preExistingKeys = new Set(existingKeys)
        const briefIdByKey = new Map<string, string>()
        for (const b of existingBriefRows)
          briefIdByKey.set(b.key.toLowerCase(), b.id)
        let briefPosition = existingBriefRows.length
        for (const bf of run.briefFiles) {
          let content = ''
          try {
            content = await fs.readFile(bf.abs, 'utf8')
          } catch {
            warnings.push(`${runDir}: cannot read brief ${bf.rel}`)
            continue
          }
          const firstH1 = extractH1(
            content,
            path.basename(bf.name, path.extname(bf.name))
          )
          const baseKey = toKebab(
            path.basename(bf.name, path.extname(bf.name)),
            90
          )
          // Idempotency: the same file always derives the same base key. A base key
          // already present from a previous import means this file is done — skip.
          // Suffixes are only for distinct files within this run sharing a basename.
          if (preExistingKeys.has(baseKey)) {
            counts.briefsSkipped += 1
            continue
          }
          let key = baseKey
          let n = 0
          while (existingKeys.has(key)) {
            n += 1
            key = toKebab(`${baseKey}-${n}`, 100)
            if (n > 10) break
          }
          const now = toDbUnixSeconds(nowUnixSeconds())
          try {
            const row = await deliveryRepo.createBrief({
              id: generateId('implementationBrief'),
              tenantId: TENANT_ID,
              runId,
              stepId: null,
              key,
              title: firstH1.slice(0, 300),
              bodyMarkdown: truncate(content, 100000),
              status: 'completed',
              scopePaths: [],
              forbiddenPaths: [],
              recommendedCapability: null,
              position: briefPosition,
              createdAt: now,
              updatedAt: now,
            })
            briefPosition += 1
            counts.briefsCreated += 1
            existingKeys.add(key)
            briefIdByKey.set(key.toLowerCase(), row.id)
          } catch (e) {
            const msg = String(e)
            if (
              msg.includes('P2002') ||
              msg.includes('Unique constraint') ||
              msg.includes('unique')
            ) {
              counts.briefsSkipped += 1
              existingKeys.add(key)
            } else {
              warnings.push(
                `${runDir}: brief create failed for ${bf.rel} (${msg.slice(0, 200)})`
              )
            }
          }
        }

        // Import-only bulk path (not a public route): executions go straight through
        // delivery.repository — one list plus create/update per report — with the
        // final completed/accepted state set directly. Idempotent on fingerprint.
        const execRows = await deliveryRepo
          .listExecutionsByRun(TENANT_ID, runId)
          .catch(() => [])
        const existingExecFingerprints = new Set(
          execRows.map(
            (e) =>
              `${e.harnessKey ?? 'null'}::${(e.reportMarkdown ?? '').slice(0, 200)}::${(e.reportMarkdown ?? '').length}`
          )
        )
        for (const rf of run.reportFiles) {
          let content = ''
          try {
            content = await fs.readFile(rf.abs, 'utf8')
          } catch {
            warnings.push(`${runDir}: cannot read report ${rf.rel}`)
            continue
          }
          const harnessKey = inferHarness(rf.tool)
          const { routeKey, rawProfile, modelKey } = inferRoute(
            rf.tool,
            content,
            run.planContent
          )
          const reportMarkdown = truncate(content, 100000)
          const fp = `${harnessKey ?? 'null'}::${reportMarkdown.slice(0, 200)}::${reportMarkdown.length}`
          if (existingExecFingerprints.has(fp)) {
            counts.executionsSkipped += 1
            continue
          }
          const baseNoExt = path
            .basename(rf.name, path.extname(rf.name))
            .toLowerCase()
          let briefId: string | null = null
          for (const [k, id] of briefIdByKey) {
            if (
              k === toKebab(baseNoExt, 90).toLowerCase() ||
              k.includes(toKebab(baseNoExt, 60).toLowerCase().slice(0, 20))
            ) {
              briefId = id
              break
            }
          }
          try {
            await createCompletedExecution({
              runId,
              briefId,
              harnessKey,
              routeKey,
              rawProfile,
              modelKey,
              reportMarkdown,
              reportSummary: truncate(content.slice(0, 500), 5000),
            })
            counts.executionsCreated += 1
            existingExecFingerprints.add(fp)
          } catch (e) {
            warnings.push(
              `${runDir}: execution create failed for ${rf.rel} (${String(e).slice(0, 200)})`
            )
          }
        }

        const wikiSlugBase = toSlug(runDir)
        const planSlug = toSlug(`${wikiSlugBase}-plan`).slice(0, 200)
        const handoffSlug = toSlug(`${wikiSlugBase}-handoff`).slice(0, 200)
        const wikiIssueRef = issue.identifier
        const wikiProjectKey = projectByKey.has(projectKey)
          ? projectKey
          : FALLBACK_PROJECT_KEY
        async function ensureWikiPage(
          slug: string,
          title: string,
          body: string,
          kind: 'implementation-plan' | 'handoff'
        ): Promise<void> {
          const existing = await wikiService
            .retrievePage(organizationId, wikiProjectKey, slug)
            .catch(() => null)
          if (existing && !existing.error && existing.data) {
            counts.wikiSkipped += 1
            return
          }
          const created = await wikiService.createPage(
            organizationId,
            wikiProjectKey,
            {
              title: title.slice(0, 300),
              body: truncate(body, 100000),
              slug,
              issueId: issue.id.startsWith('dry-run') ? null : issue.id,
              implementationRunId: runId,
              kind,
            }
          )
          if (created.error) {
            const msg = created.error.message ?? String(created.error)
            if (msg.includes('slug-taken') || msg.includes('taken')) {
              counts.wikiSkipped += 1
              return
            }
            warnings.push(`${runDir}: wiki create failed (${slug}: ${msg})`)
            return
          }
          counts.wikiCreated += 1
        }
        await ensureWikiPage(
          planSlug,
          `Implementation plan: ${run.h1}`.slice(0, 300),
          run.planContent,
          'implementation-plan'
        )
        if (run.handoffContent) {
          await ensureWikiPage(
            handoffSlug,
            `Handoff: ${run.h1}`.slice(0, 300),
            run.handoffContent,
            'handoff'
          )
        } else {
          counts.wikiSkipped += 0
        }

        const prs = extractPRNumbers(run.planContent)
        const shas = extractCommitSHAs(run.planContent)
        if (
          (prs.length > 0 || shas.length > 0) &&
          !issue.id.startsWith('dry-run')
        ) {
          const existingLinks = await devLinksService
            .list(organizationId, issue.identifier)
            .catch(
              () =>
                ({ data: [], error: null }) as unknown as {
                  data: Array<{ url: string }>
                  error: null
                }
            )
          const existingUrls = new Set(
            (existingLinks.data ?? []).map((l) => l.url)
          )
          for (const pr of prs) {
            const url = `https://github.com/876-delivery/876-delivery/pull/${pr}`
            if (existingUrls.has(url)) {
              counts.devLinksSkipped += 1
              continue
            }
            const res = await devLinksService.create(
              organizationId,
              issue.identifier,
              {
                kind: 'pull-request',
                url,
                label: `PR #${pr}`,
                externalId: `legacy-pr-${pr}`,
                implementationRunId: runId,
              }
            )
            if (res.error) {
              warnings.push(
                `${runDir}: dev link PR #${pr} failed (${res.error.message})`
              )
              continue
            }
            counts.devLinksCreated += 1
            existingUrls.add(url)
          }
          for (const sha of shas.slice(0, 10)) {
            const url = `https://github.com/876-delivery/876-delivery/commit/${sha}`
            if (existingUrls.has(url)) {
              counts.devLinksSkipped += 1
              continue
            }
            const res = await devLinksService.create(
              organizationId,
              issue.identifier,
              {
                kind: 'commit',
                url,
                label: `commit ${sha.slice(0, 8)}`,
                externalId: `legacy-commit-${sha}`,
                implementationRunId: runId,
              }
            )
            if (res.error) {
              warnings.push(
                `${runDir}: dev link commit ${sha.slice(0, 8)} failed (${res.error.message})`
              )
              continue
            }
            counts.devLinksCreated += 1
            existingUrls.add(url)
          }
        }

        // Import-only completion bypass (not a public route): flip the run to
        // completed directly so the open-checks/criteria gate does not block legacy imports.
        try {
          const now = toDbUnixSeconds(nowUnixSeconds())
          await deliveryRepo.updateRun(runId, {
            status: 'completed',
            completedAt: now,
            updatedAt: now,
          })
        } catch (e) {
          warnings.push(
            `${runDir}: import completion bypass failed (${String(e)})`
          )
        }
      } else {
        counts.briefsSkipped += 0
      }

      if ((runDirs.indexOf(runDir) + 1) % 20 === 0) {
        console.log(
          `Progress ${runDirs.indexOf(runDir) + 1}/${runDirs.length} ...`
        )
      }
    } catch (e) {
      warnings.push(
        `${runDir}: failed (${e instanceof Error ? e.message : String(e)})`
      )
    }
  }

  async function isLegacyIdentifier(_ident: string): Promise<boolean> {
    return false
  }

  const topReports = (await walkFiles(TOP_REPORTS_ROOT)).filter((f) =>
    f.endsWith('.md')
  )
  const legacyTop = topReports.filter((f) => {
    const b = path.basename(f).toLowerCase()
    if (b === 'readme.md') return false
    return true
  })
  console.log(`Top-level legacy reports: ${legacyTop.length}`)
  for (const abs of legacyTop) {
    const base = path.basename(abs, '.md')
    const dateM = base.match(/(\d{4})-(\d{2})-(\d{2})/)
    const slugPart = base.replace(/^\d{4}-\d{2}-\d{2}-/, '').toLowerCase()
    let bestRun: string | null = null
    let bestScore = 0
    for (const [runDir, run] of runsByDir) {
      const runSlug = path
        .basename(runDir)
        .replace(/^\d{2}-/, '')
        .toLowerCase()
      const runDay = path.basename(runDir).slice(0, 2)
      let score = 0
      if (slugPart === runSlug) score += 10
      const slugWords = new Set(slugPart.split('-'))
      const runWords = new Set(runSlug.split('-'))
      let overlap = 0
      for (const w of slugWords) if (runWords.has(w)) overlap += 1
      score += overlap
      if (
        dateM &&
        runDir.includes('/sep/') &&
        dateM[2] === '09' &&
        runDay === dateM[3]
      )
        score += 3
      if (score > bestScore) {
        bestScore = score
        bestRun = runDir
      }
    }
    const confident = bestRun !== null && bestScore >= 5 && slugPart.length > 0
    if (dryRun) {
      console.log(
        `DRY legacy report ${path.relative(REPO_ROOT, abs)} -> ${confident ? bestRun : '(unmatched, legacy history)'} score=${bestScore}`
      )
      continue
    }
    let content = ''
    try {
      content = await fs.readFile(abs, 'utf8')
    } catch {
      warnings.push(`top report ${abs}: cannot read`)
      continue
    }
    if (confident && bestRun) {
      const targetRun = runsByDir.get(bestRun)!
      const mapped = mapProject(targetRun.h1, bestRun, targetRun.planContent)
      const issue = await resolveIssueForRun(
        targetRun,
        mapped.key,
        mapped.confident
      )
      const runRow = await deliveryRepo.retrieveRunBySourceRef(
        TENANT_ID,
        bestRun
      )
      if (!runRow) {
        warnings.push(
          `top report ${base}: matched run ${bestRun} has no run row`
        )
        continue
      }
      const harnessKey = inferHarness('gpt-web')
      const reportMarkdown = truncate(content, 100000)
      // Import-only bulk path: repository-direct create/update (see main loop).
      const execRows = await deliveryRepo
        .listExecutionsByRun(TENANT_ID, runRow.id)
        .catch(() => [])
      const fp = `${harnessKey}::${reportMarkdown.slice(0, 200)}::${reportMarkdown.length}`
      const exists = execRows.some(
        (e) =>
          `${e.harnessKey ?? 'null'}::${(e.reportMarkdown ?? '').slice(0, 200)}::${(e.reportMarkdown ?? '').length}` ===
          fp
      )
      if (exists) {
        counts.executionsSkipped += 1
        continue
      }
      try {
        await createCompletedExecution({
          runId: runRow.id,
          briefId: null,
          harnessKey,
          routeKey: null,
          rawProfile: null,
          modelKey: explicitModelKey(content),
          reportMarkdown,
          reportSummary: truncate(`Legacy top-level report ${base}`, 5000),
        })
        counts.executionsCreated += 1
        counts.legacyReportsAttached += 1
      } catch (e) {
        warnings.push(
          `top report ${base}: execution create failed (${String(e).slice(0, 200)})`
        )
      }
    } else {
      const leg = await ensureLegacyIssue()
      const legRunRef = `legacy/top-reports`
      let legRun = await deliveryRepo.retrieveRunBySourceRef(
        TENANT_ID,
        legRunRef
      )
      if (!legRun) {
        const created = await deliveryRuns.createRun(
          organizationId,
          leg.identifier,
          {
            title: 'Legacy top-level reports',
            strategy: 'direct',
            sourceRef: legRunRef,
          }
        )
        if (!created.error) {
          legRun = await deliveryRepo.retrieveRunBySourceRef(
            TENANT_ID,
            legRunRef
          )
          if (legRun) {
            const now = toDbUnixSeconds(nowUnixSeconds())
            await deliveryRepo
              .updateRun(legRun.id, {
                status: 'completed',
                completedAt: now,
                updatedAt: now,
              })
              .catch(() => null)
          }
        }
      }
      if (!legRun) {
        warnings.push(
          `top report ${base}: cannot ensure legacy top-reports run`
        )
        continue
      }
      const harnessKey = inferHarness('gpt-web')
      const reportMarkdown = truncate(content, 100000)
      // Import-only bulk path: repository-direct create/update (see main loop).
      const execRows = await deliveryRepo
        .listExecutionsByRun(TENANT_ID, legRun.id)
        .catch(() => [])
      const fp = `${harnessKey}::${reportMarkdown.slice(0, 200)}::${reportMarkdown.length}`
      const exists = execRows.some(
        (e) =>
          `${e.harnessKey ?? 'null'}::${(e.reportMarkdown ?? '').slice(0, 200)}::${(e.reportMarkdown ?? '').length}` ===
          fp
      )
      if (exists) {
        counts.executionsSkipped += 1
        continue
      }
      try {
        await createCompletedExecution({
          runId: legRun.id,
          briefId: null,
          harnessKey,
          routeKey: null,
          rawProfile: null,
          modelKey: explicitModelKey(content),
          reportMarkdown,
          reportSummary: truncate(`Legacy top-level report ${base}`, 5000),
        })
        counts.executionsCreated += 1
        counts.legacyReportsAttached += 1
      } catch (e) {
        warnings.push(
          `top report ${base}: execution create failed (${String(e).slice(0, 200)})`
        )
      }
    }
  }

  // Backfill uncovered text files as WikiPage kind document (idempotent by slug).
  // - extra markdown/text inside a run dir -> document linked to that run
  // - files outside any run dir -> document on the PROJ-241 legacy run
  // - binary files -> listed with size, never stored
  const binaryFiles: Array<{ rel: string; size: number }> = []
  let dryRunExtraWouldCreate = 0
  let dryRunOutsideWouldCreate = 0

  async function ensureDocumentPage(params: {
    slug: string
    title: string
    body: string
    issueId: string | null
    runId: string | null
    projectKey: string
    rel: string
    bucket: 'extra' | 'outside'
  }): Promise<void> {
    const existing = await wikiService
      .retrievePage(organizationId, params.projectKey, params.slug)
      .catch(() => null)
    if (existing && !existing.error && existing.data) {
      if (params.bucket === 'extra') counts.extraWikiSkipped += 1
      else counts.outsideWikiSkipped += 1
      return
    }
    if (dryRun) {
      if (params.bucket === 'extra') dryRunExtraWouldCreate += 1
      else dryRunOutsideWouldCreate += 1
      return
    }
    const created = await wikiService.createPage(
      organizationId,
      params.projectKey,
      {
        title: params.title.slice(0, 300),
        body: truncate(params.body, 100000),
        slug: params.slug,
        issueId: params.issueId,
        implementationRunId: params.runId,
        kind: 'document',
      }
    )
    if (created.error) {
      const msg = created.error.message ?? String(created.error)
      if (msg.includes('slug-taken') || msg.includes('taken')) {
        if (params.bucket === 'extra') counts.extraWikiSkipped += 1
        else counts.outsideWikiSkipped += 1
        return
      }
      warnings.push(
        `${params.rel}: document wiki create failed (${params.slug}: ${msg})`
      )
      return
    }
    if (params.bucket === 'extra') {
      counts.extraWikiCreated += 1
      counts.wikiCreated += 1
    } else {
      counts.outsideWikiCreated += 1
      counts.wikiCreated += 1
    }
  }

  {
    const allPlanFiles = await walkFiles(PLANS_ROOT)
    const allTopFiles = await walkFiles(TOP_REPORTS_ROOT)
    const allFiles = [...allPlanFiles, ...allTopFiles].sort()
    const runSet = new Set(runDirs)
    const findRunDir = (rel: string): string | null => {
      for (const rd of runSet) {
        if (rel === rd || rel.startsWith(rd + '/')) return rd
      }
      return null
    }

    let outsideRunId: string | null = null
    let outsideIssueId: string | null = null
    const outsideProjectKey = FALLBACK_PROJECT_KEY
    async function ensureOutsideRun(): Promise<boolean> {
      if (dryRun) return true
      const leg = await ensureLegacyIssue()
      outsideIssueId = leg.id
      const existing = await deliveryRepo.retrieveRunBySourceRef(
        TENANT_ID,
        EXTRA_OUTSIDE_RUN_REF
      )
      if (existing) {
        outsideRunId = existing.id
        return true
      }
      const created = await deliveryRuns.createRun(
        organizationId,
        leg.identifier,
        {
          title: 'Legacy files outside run dirs',
          strategy: 'direct',
          sourceRef: EXTRA_OUTSIDE_RUN_REF,
        }
      )
      if (created.error) {
        warnings.push(`outside run ensure failed (${created.error.message})`)
        return false
      }
      const row = await deliveryRepo.retrieveRunBySourceRef(
        TENANT_ID,
        EXTRA_OUTSIDE_RUN_REF
      )
      if (!row) {
        warnings.push('outside run ensure failed (no row after create)')
        return false
      }
      outsideRunId = row.id
      const now = toDbUnixSeconds(nowUnixSeconds())
      await deliveryRepo
        .updateRun(row.id, {
          status: 'completed',
          completedAt: now,
          updatedAt: now,
        })
        .catch(() => null)
      return true
    }

    const hasOutsideFiles = allFiles.some((abs) => {
      const rel = path.relative(REPO_ROOT, abs)
      if (
        rel.startsWith(EXCLUDE_PREFIX) ||
        rel.includes('27-projects-delivery')
      )
        return false
      if (BINARY_EXTS.has(path.extname(abs).toLowerCase())) return false
      if (findRunDir(rel) !== null) return false
      if (rel.startsWith('reports/')) {
        const b = path.basename(abs).toLowerCase()
        if (b !== 'readme.md' && TEXT_EXTS.has(path.extname(abs).toLowerCase()))
          return false
      }
      return true
    })
    if (hasOutsideFiles && !dryRun) {
      await ensureOutsideRun()
    } else if (hasOutsideFiles && dryRun) {
      const leg = await ensureLegacyIssue().catch(() => null)
      if (leg) outsideIssueId = leg.id
    }

    for (const abs of allFiles) {
      const rel = path.relative(REPO_ROOT, abs)
      if (
        rel.startsWith(EXCLUDE_PREFIX) ||
        rel.includes('27-projects-delivery')
      )
        continue
      const ext = path.extname(abs).toLowerCase()
      if (BINARY_EXTS.has(ext)) {
        let size = 0
        try {
          const st = await fs.stat(abs)
          size = st.size
        } catch {
          size = 0
        }
        binaryFiles.push({ rel, size })
        counts.binarySkipped += 1
        continue
      }
      const rd = findRunDir(rel)
      if (rd !== null) {
        const base = path.basename(abs)
        if (base === 'plan.md' || base === 'HANDOFF.md') continue
        if (rel.includes('/briefs/')) {
          if (base.toLowerCase() !== 'readme.md' && TEXT_EXTS.has(ext)) continue
        } else if (rel.includes('/reports/')) {
          if (base.toLowerCase() !== 'readme.md' && TEXT_EXTS.has(ext)) continue
        }
        let content = ''
        try {
          content = await fs.readFile(abs, 'utf8')
        } catch {
          let size = 0
          try {
            const st = await fs.stat(abs)
            size = st.size
          } catch {
            size = 0
          }
          binaryFiles.push({ rel, size })
          counts.binarySkipped += 1
          continue
        }
        const run = runsByDir.get(rd)
        if (!run) continue
        const mapped = mapProject(run.h1, rd, run.planContent)
        const projectKey = projectByKey.has(mapped.key)
          ? mapped.key
          : FALLBACK_PROJECT_KEY
        let issueId: string | null = null
        let runId: string | null = null
        if (!dryRun) {
          const issue = await resolveIssueForRun(
            run,
            mapped.key,
            mapped.confident
          )
          issueId = issue.id.startsWith('dry-run') ? null : issue.id
          const row = await deliveryRepo.retrieveRunBySourceRef(TENANT_ID, rd)
          if (!row) {
            warnings.push(`${rel}: no run row for ${rd}`)
            continue
          }
          runId = row.id
        } else {
          const row = await deliveryRepo
            .retrieveRunBySourceRef(TENANT_ID, rd)
            .catch(() => null)
          if (row) runId = row.id
        }
        const slug = toSlug(rel).slice(0, 200)
        const title = `Legacy extra: ${rel}`.slice(0, 300)
        await ensureDocumentPage({
          slug,
          title,
          body: content,
          issueId,
          runId,
          projectKey,
          rel,
          bucket: 'extra',
        })
      } else {
        if (rel.startsWith('reports/')) {
          const b = path.basename(abs).toLowerCase()
          if (b !== 'readme.md' && TEXT_EXTS.has(ext)) continue
        }
        let content = ''
        try {
          content = await fs.readFile(abs, 'utf8')
        } catch {
          let size = 0
          try {
            const st = await fs.stat(abs)
            size = st.size
          } catch {
            size = 0
          }
          binaryFiles.push({ rel, size })
          counts.binarySkipped += 1
          continue
        }
        if (dryRun && !outsideIssueId) {
          const leg = await ensureLegacyIssue().catch(() => null)
          if (leg) outsideIssueId = leg.id
        }
        const slug = toSlug(rel).slice(0, 200)
        const title = `Legacy file: ${rel}`.slice(0, 300)
        await ensureDocumentPage({
          slug,
          title,
          body: content,
          issueId: outsideIssueId,
          runId: outsideRunId,
          projectKey: outsideProjectKey,
          rel,
          bucket: 'outside',
        })
      }
    }
    binaryFiles.sort((a, b) => a.rel.localeCompare(b.rel))
    if (binaryFiles.length > 0) {
      console.log(`BINARY_SKIPPED (${binaryFiles.length}):`)
      for (const b of binaryFiles) console.log(`- ${b.rel} (${b.size} bytes)`)
    } else {
      console.log('BINARY_SKIPPED (0)')
    }
    if (dryRun) {
      console.log(
        `DRY-RUN extra/outside would create: extra~${dryRunExtraWouldCreate}, outside~${dryRunOutsideWouldCreate}, binary~${binaryFiles.length} (listed, not stored)`
      )
    }
  }

  console.log('IMPORT SUMMARY ' + JSON.stringify(counts))
  if (dryRun) {
    console.log(
      `DRY-RUN would create: runs~${runDirs.length} (checked), issues/briefs/executions/wiki/devlinks not written`
    )
  }
  if (warnings.length > 0) {
    console.log(`WARNINGS (${warnings.length}):`)
    for (const w of warnings.slice(0, 100)) console.log(`- ${w}`)
    if (warnings.length > 100)
      console.log(`... and ${warnings.length - 100} more`)
  } else {
    console.log('WARNINGS (0)')
  }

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
