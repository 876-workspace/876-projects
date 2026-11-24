import fs from 'node:fs'
import path from 'node:path'
import { PLAN_DOCUMENT_MAX_BYTES } from '@876/projects'
import type { PlanImportResult, PlanReconcileChange } from '@876/projects'
import { mergePlanImportResults, planImportBatches } from './plans-batches.js'
import { formatPlanImportSummary } from '@876/projects/planning-folder'
import type { DelegationApi } from './daemon/delegations.js'
import { resolveDelegationApi } from './daemon/delegations.js'

export type FolderFile = { path: string; content: string }

export type PlansDeps = {
  cwd: string
  homeDir?: string
  api?: DelegationApi | null
  print: (line: string) => void
}

export function readFolder(
  dir: string,
  baseDir: string = dir,
  oversizedFiles: string[] = []
): FolderFile[] {
  const result: FolderFile[] = []

  function walk(currentDir: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (
          entry.name.startsWith('.') ||
          entry.name === 'tools' ||
          entry.name === 'node_modules'
        ) {
          continue
        }
        walk(path.join(currentDir, entry.name))
      } else if (entry.isFile()) {
        if (!/\.(md|txt|json|yaml|yml|csv)$/i.test(entry.name)) {
          continue
        }
        const fullPath = path.join(currentDir, entry.name)
        const relPath = path
          .relative(baseDir, fullPath)
          .split(path.sep)
          .join('/')
        const stats = fs.statSync(fullPath)
        if (stats.size > PLAN_DOCUMENT_MAX_BYTES) {
          oversizedFiles.push(relPath)
          continue
        }
        const content = fs.readFileSync(fullPath, 'utf8')
        result.push({ path: relPath, content })
        if (result.length > 500) {
          throw new Error(`Too many files in ${dir} (more than 500).`)
        }
      }
    }
  }

  walk(dir)
  return result
}

export function toKebabTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
}

export function formatDateYYYYMMDD(secondsOrMs?: number | null): string {
  if (!secondsOrMs) return new Date().toISOString().slice(0, 10)
  const ms = secondsOrMs > 1e11 ? secondsOrMs : secondsOrMs * 1000
  return new Date(ms).toISOString().slice(0, 10)
}

export function formatBriefFile(
  brief: {
    key: string
    title: string
    bodyMarkdown: string
    size?: string | null
    parentSections?: string[] | null
  },
  parentKey: string | null
): string {
  const hasSize = Boolean(brief.size)
  const hasParent = Boolean(parentKey)
  const hasParentSections =
    Array.isArray(brief.parentSections) && brief.parentSections.length > 0

  if (!hasSize && !hasParent && !hasParentSections) {
    return brief.bodyMarkdown
  }

  const fm: string[] = ['---']
  if (hasSize) {
    fm.push(`size: ${brief.size}`)
  }
  if (hasParent) {
    fm.push(`parent: ${parentKey}`)
  }
  if (hasParentSections) {
    fm.push('parentSections:')
    for (const sec of brief.parentSections!) {
      fm.push(`  - ${sec}`)
    }
  }
  fm.push('---')

  const body = brief.bodyMarkdown.replace(/^\n+/, '')
  return `${fm.join('\n')}\n\n${body}`
}

export function formatBriefNotesFile(
  briefKey: string,
  briefTitle: string,
  notes: readonly {
    kind: string
    briefRevision?: number | null
    createdAt?: number | null
    bodyMarkdown: string
  }[]
): string {
  const lines: string[] = [
    `# Notes for ${briefKey}${briefTitle ? ` — ${briefTitle}` : ''}`,
    '',
    `Read \`${briefKey}.md\` first.`,
  ]
  const chronological = [...notes].reverse()
  for (const note of chronological) {
    const datePart = note.createdAt ? `${formatDateYYYYMMDD(note.createdAt)} ` : ''
    const revPart = note.briefRevision ? ` (r${note.briefRevision})` : ''
    lines.push(
      '',
      `## ${datePart}[${note.kind}]${revPart}`,
      '',
      note.bodyMarkdown.trim()
    )
  }
  return `${lines.join('\n')}\n`
}

export function formatDecisionFile(decision: {
  number: number
  /** The number of the Decision this one replaces; the folder format records one. */
  supersedes?: number | null
  title: string
  status: string
  category?: string | null
  adrNumber?: number | null
  bodyMarkdown?: string | null
  alternatives?: unknown
  consequencesMarkdown?: string | null
  decidedAt?: number | null
  createdAt?: number | null
}): string {
  const nn = String(decision.number).padStart(2, '0')
  const when = decision.decidedAt ?? decision.createdAt

  const fm = [
    '---',
    `id: D${nn}`,
    `status: ${decision.status}`,
    ...(when ? [`date: ${formatDateYYYYMMDD(when)}`] : []),
    ...(decision.supersedes ? [`supersedes: ${decision.supersedes}`] : []),
    ...(decision.category ? [`category: ${decision.category}`] : []),
    ...(decision.adrNumber ? [`adrNumber: ${decision.adrNumber}`] : []),
    '---',
  ].join('\n')

  const body = decision.bodyMarkdown?.trim() ?? ''
  const sections: string[] = [
    `# D${nn}: ${decision.title}`,
    '',
    '## Status',
    '',
    decision.status,
    ...(body
      ? body.startsWith('## ')
        ? ['', body]
        : ['', '## Decision', '', body]
      : []),
  ]

  if (
    Array.isArray(decision.alternatives) &&
    decision.alternatives.length > 0
  ) {
    const lines = decision.alternatives.map((alt: unknown) => {
      if (typeof alt === 'string') {
        return alt.startsWith('- ') ? alt : `- ${alt}`
      }
      if (
        alt &&
        typeof alt === 'object' &&
        'option' in alt &&
        'reason' in alt &&
        typeof (alt as { option: unknown }).option === 'string' &&
        typeof (alt as { reason: unknown }).reason === 'string'
      ) {
        const item = alt as { option: string; reason: string }
        return `- ${item.option}: ${item.reason}`
      }
      return `- ${JSON.stringify(alt)}`
    })
    sections.push('', '## Alternatives considered', '', lines.join('\n'))
  }

  if (decision.consequencesMarkdown && decision.consequencesMarkdown.trim()) {
    sections.push(
      '',
      '## Consequences',
      '',
      decision.consequencesMarkdown.trim()
    )
  }

  return `${fm}\n\n${sections.join('\n')}\n`
}

/** The value after a flag; undefined when the flag is absent or followed by another flag. */
function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  const value = index === -1 ? undefined : args[index + 1]
  return value === undefined || value.startsWith('--') ? undefined : value
}

async function resolveProjectIdHelper(
  projectsClient: DelegationApi['projects']['projects'],
  organizationId: string,
  projectOrKey: string
): Promise<
  | { id: string; error: null }
  | { id: null; error: { code: string; message: string } }
> {
  if (projectOrKey.startsWith('prj_')) {
    return { id: projectOrKey, error: null }
  }
  let startingAfter: string | undefined
  do {
    const listed = await projectsClient.list(organizationId, {
      limit: 100,
      includeArchived: true,
      ...(startingAfter ? { startingAfter } : {}),
    })
    if (listed.error) return { id: null, error: listed.error }
    const found = listed.data.data.find(
      (project) => project.key.toUpperCase() === projectOrKey.toUpperCase()
    )
    if (found) return { id: found.id, error: null }
    if (!listed.data.has_more) break
    startingAfter = listed.data.data.at(-1)?.id
  } while (startingAfter)

  return {
    id: null,
    error: {
      code: 'projects/project-not-found',
      // TODO(guidance): Project-key lookup failure text for planning-folder commands.
      message: 'TODO(guidance): Project-key lookup failure text.',
    },
  }
}

export async function plansImportCommand(
  args: string[],
  deps: PlansDeps
): Promise<number> {
  const project = flagValue(args, '--project')
  const issue = flagValue(args, '--issue')
  const goal = flagValue(args, '--goal')
  const dryRun = args.includes('--dry-run')

  const nonFlagArgs: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (
      args[i] === '--project' ||
      args[i] === '--issue' ||
      args[i] === '--goal'
    ) {
      i++
    } else if (args[i] === '--dry-run') {
      // skip
    } else if (!args[i]!.startsWith('--')) {
      nonFlagArgs.push(args[i]!)
    }
  }

  const folderArg = nonFlagArgs[0]
  if (
    !folderArg ||
    !project ||
    (args.includes('--issue') && !issue) ||
    (args.includes('--goal') && !goal)
  ) {
    deps.print(
      'Usage: eight76 plans import <folder> --project <id|key> [--issue <key>] [--goal <key|name>] [--dry-run]'
    )
    return 1
  }

  const folderPath = path.isAbsolute(folderArg)
    ? folderArg
    : path.resolve(deps.cwd, folderArg)

  if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
    deps.print(`Folder not found: ${folderArg}`)
    return 1
  }

  const folderName = path.basename(folderPath)

  let files: FolderFile[]
  const oversizedFiles: string[] = []
  try {
    files = readFolder(folderPath, folderPath, oversizedFiles)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    deps.print(message)
    return 1
  }

  let lastImportedAt: number | undefined
  let manifestIssue: string | undefined
  let manifestGoal: string | undefined
  const manifestFile = files.find((f) => f.path === 'manifest.json')
  if (manifestFile) {
    try {
      const parsed = JSON.parse(manifestFile.content)
      if (typeof parsed.importedAt === 'number') {
        lastImportedAt = parsed.importedAt
      }
      if (typeof parsed.issue === 'string' && parsed.issue.trim()) {
        manifestIssue = parsed.issue.trim()
      }
      if (typeof parsed.goal === 'string' && parsed.goal.trim()) {
        manifestGoal = parsed.goal.trim()
      } else if (parsed.goal && typeof parsed.goal === 'object') {
        const key =
          typeof parsed.goal.key === 'string' && parsed.goal.key.trim()
            ? parsed.goal.key.trim()
            : undefined
        const name =
          typeof parsed.goal.name === 'string' && parsed.goal.name.trim()
            ? parsed.goal.name.trim()
            : undefined
        manifestGoal = key ?? name
      }
    } catch {
      // ignore unparseable manifest
    }
  }
  const effectiveIssue = issue ?? manifestIssue
  const effectiveGoal = goal ?? manifestGoal

  const apiFiles = files.filter((f) => f.path !== 'manifest.json')

  const api =
    deps.api ??
    (await resolveDelegationApi(deps.homeDir ?? process.env.HOME ?? ''))
  if (!api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }

  const resolved = await resolveProjectIdHelper(
    api.projects.projects,
    api.organizationId,
    project
  )
  if (resolved.error) {
    deps.print(
      `Could not resolve project ${project}: ${resolved.error.message}`
    )
    return 1
  }
  const projectId = resolved.id

  const { batches, notUploaded } = dryRun
    ? { batches: [apiFiles], notUploaded: [] }
    : planImportBatches(apiFiles)
  const results: PlanImportResult[] = []
  for (const [index, batch] of batches.entries()) {
    if (batches.length > 1) {
      deps.print(
        `Importing ${folderName}: group ${index + 1} of ${batches.length}`
      )
    }
    let res = await api.projects.delivery.planImports.create(
      api.organizationId,
      projectId,
      {
        folder: folderName,
        files: batch,
        issue: effectiveIssue,
        ...(effectiveGoal !== undefined ? { goal: effectiveGoal } : {}),
        dryRun,
        lastImportedAt,
      }
    )
    // A group is idempotent, so a transient server failure (a slow database
    // transaction, a function timeout) is retried before the import stops.
    for (
      let attempt = 1;
      res.error && isTransientImportError(res.error.code) && attempt < 4;
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 3000))
      res = await api.projects.delivery.planImports.create(
        api.organizationId,
        projectId,
        {
          folder: folderName,
          files: batch,
          issue: effectiveIssue,
          ...(effectiveGoal !== undefined ? { goal: effectiveGoal } : {}),
          dryRun,
          lastImportedAt,
        }
      )
    }
    if (res.error) {
      deps.print(`Could not import ${folderName}: ${res.error.message}`)
      // TODO(guidance): Planning-folder API error code and details output format.
      deps.print(res.error.code)
      if (res.error.details !== undefined) {
        deps.print(JSON.stringify(res.error.details))
      }
      if (batches.length > 1) {
        deps.print(
          `Groups 1 to ${index} were imported; run the command again to continue.`
        )
      }
      return 1
    }
    results.push(res.data)
  }

  const result = mergePlanImportResults(results, notUploaded)
  const summaryLines = formatPlanImportSummary(
    folderName,
    result.items,
    result.problems,
    { documents: result.documents, skippedTools: result.skippedTools }
  ).split('\n')
  for (const line of summaryLines) {
    deps.print(line)
  }
  for (const filePath of oversizedFiles) {
    deps.print(`Not sent: ${filePath}. Larger than 512 KB.`)
  }

  const conflicts = result.items.filter((i) => i.action === 'conflict').length
  // With conflicts the previous import time stays: advancing it would make the 876-side
  // edits that caused them look older than the last import, and the next run would overwrite them.
  const importedAt =
    conflicts > 0 ? lastImportedAt : Math.floor(Date.now() / 1000)
  if (!dryRun && importedAt !== undefined) {
    const manifest = {
      schemaVersion: 1,
      importedAt,
      project,
      planId: result.planId,
      runId: result.runId,
      issueId: result.issueId,
      ...(result.goalId ? { goalId: result.goalId } : {}),
      files: {} as Record<
        string,
        { kind: string; id: string | null; action: string }
      >,
    }
    for (const item of result.items) {
      manifest.files[item.path] = {
        kind: item.kind,
        id: item.id,
        action: item.action,
      }
    }
    if (
      result.planId &&
      result.documents.created +
        result.documents.updated +
        result.documents.unchanged >
        0
    ) {
      const documentsRes = await api.projects.plans.documents.list(
        api.organizationId,
        result.planId
      )
      if (documentsRes.error) {
        deps.print(documentsRes.error.message)
        return 1
      }
      const importedPaths = new Set(apiFiles.map((file) => file.path))
      const notUploaded = new Set(
        result.documents.notUploaded.map((file) => file.path)
      )
      for (const document of documentsRes.data.data) {
        if (
          !importedPaths.has(document.path) ||
          notUploaded.has(document.path)
        ) {
          continue
        }
        // The import result aggregates document actions; the list describes their stored state.
        manifest.files[document.path] = {
          kind: document.kind,
          id: document.id,
          action: 'unchanged',
        }
      }
    }
    const manifestPath = path.join(folderPath, 'manifest.json')
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(manifest, null, 2) + '\n',
      'utf8'
    )
  }

  return conflicts > 0 ? 3 : 0
}

export async function plansExportCommand(
  args: string[],
  deps: PlansDeps
): Promise<number> {
  const project = flagValue(args, '--project')
  const force = args.includes('--force')

  const nonFlagArgs: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--project') {
      i++
    } else if (args[i] === '--force') {
      // skip
    } else if (!args[i]!.startsWith('--')) {
      nonFlagArgs.push(args[i]!)
    }
  }

  const planId = nonFlagArgs[0]
  const folderArg = nonFlagArgs[1]

  if (!planId || !folderArg || !project) {
    deps.print(
      'Usage: eight76 plans export <planId> <folder> --project <id|key> [--force]'
    )
    return 1
  }

  const folderPath = path.isAbsolute(folderArg)
    ? folderArg
    : path.resolve(deps.cwd, folderArg)

  const api =
    deps.api ??
    (await resolveDelegationApi(deps.homeDir ?? process.env.HOME ?? ''))
  if (!api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }

  const resolved = await resolveProjectIdHelper(
    api.projects.projects,
    api.organizationId,
    project
  )
  if (resolved.error) {
    deps.print(
      `Could not resolve project ${project}: ${resolved.error.message}`
    )
    return 1
  }
  const projectId = resolved.id

  const planRes = await api.projects.plans.retrieve(
    api.organizationId,
    projectId,
    planId
  )
  if (planRes.error) {
    deps.print(`Could not retrieve plan ${planId}: ${planRes.error.message}`)
    return 1
  }
  const plan = planRes.data

  const exportRes = await api.projects.plans.export(
    api.organizationId,
    projectId,
    planId,
    { format: 'markdown' }
  )
  if (exportRes.error) {
    deps.print(`Could not export plan ${planId}: ${exportRes.error.message}`)
    return 1
  }
  const planBody = exportRes.data.body

  const issueRef =
    plan.page?.issueId ||
    plan.associations?.find(
      (a: { targetType?: string; targetId?: string }) =>
        a.targetType === 'issue'
    )?.targetId

  type RunEntry = {
    id: string
    issueId?: string | null
    planId?: string | null
    createdAt?: number | null
    number?: number | null
  }

  let run: RunEntry | null = null
  if (issueRef) {
    const runsRes = await api.projects.delivery.runs.list(
      api.organizationId,
      issueRef
    )
    if (runsRes.error) {
      deps.print(
        `Could not list runs for issue ${issueRef}: ${runsRes.error.message}`
      )
      return 1
    }
    // Only this Plan's Runs: the import sets planId on the Run it creates.
    const candidateRuns = (runsRes.data.data as RunEntry[]).filter(
      (r: RunEntry) => r.planId === planId
    )
    candidateRuns.sort(
      (a: RunEntry, b: RunEntry) =>
        (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
        (b.number ?? 0) - (a.number ?? 0)
    )
    run = candidateRuns[0] ?? null
  }

  if (!run && plan.pinnedRuns && plan.pinnedRuns.length > 0) {
    run = { id: plan.pinnedRuns[plan.pinnedRuns.length - 1]!.id }
  }

  let briefs: Array<{
    id: string
    key: string
    title: string
    bodyMarkdown: string
    size?: string | null
    parentBriefId?: string | null
    parentSections?: string[] | null
  }> = []
  if (run?.id) {
    const briefsRes = await api.projects.delivery.briefs.list(
      api.organizationId,
      run.id
    )
    if (briefsRes.error) {
      deps.print(
        `Could not list briefs for run ${run.id}: ${briefsRes.error.message}`
      )
      return 1
    }
    briefs = briefsRes.data?.data ?? []
  }

  const decisionsRes = await api.projects.delivery.planDecisions.list(
    api.organizationId,
    planId
  )
  if (decisionsRes.error) {
    deps.print(
      `Could not list decisions for plan ${planId}: ${decisionsRes.error.message}`
    )
    return 1
  }
  const decisions = decisionsRes.data?.data ?? []

  const filesToWrite: Array<{
    path: string
    content: string
    kind: string
    id: string | null
  }> = []

  filesToWrite.push({
    path: 'plan.md',
    content: planBody,
    kind: 'plan',
    id: plan.id,
  })

  const briefById = new Map(briefs.map((b) => [b.id, b]))
  for (const b of briefs) {
    // A key is a file name: one with a path separator or `..` would write outside briefs/.
    if (/[\\/]|\.\./.test(b.key)) {
      deps.print(`skipped: brief ${b.id}: key ${b.key} is not a file name`)
      continue
    }
    const parentKey = b.parentBriefId
      ? (briefById.get(b.parentBriefId)?.key ?? null)
      : null
    const content = formatBriefFile(b, parentKey)
    filesToWrite.push({
      path: `briefs/${b.key}.md`,
      content,
      kind: 'brief',
      id: b.id,
    })
    if (api.projects.delivery.briefs.notes?.list) {
      const notesRes = await api.projects.delivery.briefs.notes.list(
        api.organizationId,
        b.id,
        { limit: 100 }
      )
      if (!notesRes.error && notesRes.data.data.length > 0) {
        filesToWrite.push({
          path: `briefs/${b.key}.notes.md`,
          content: formatBriefNotesFile(b.key, b.title, notesRes.data.data),
          kind: 'note',
          id: b.id,
        })
      }
    }
  }

  const numberById = new Map(decisions.map((d) => [d.id, d.number]))
  for (const d of decisions) {
    if (!d.number) {
      deps.print(`skipped: decision ${d.id}: it has no number`)
      continue
    }
    const nn = String(d.number).padStart(2, '0')
    const kebab = toKebabTitle(d.title)
    const relPath = `decisions/D${nn}-${kebab}.md`
    // A Decision supersedes the ones that name it as their replacement.
    const superseded = decisions
      .filter((other) => other.supersededById === d.id)
      .map((other) => numberById.get(other.id))
      .find((n): n is number => typeof n === 'number')
    const content = formatDecisionFile({
      ...d,
      number: d.number,
      supersedes: superseded ?? null,
    })
    filesToWrite.push({
      path: relPath,
      content,
      kind: 'decision',
      id: d.id,
    })
  }

  const documentsRes = await api.projects.plans.documents.list(
    api.organizationId,
    planId
  )
  if (documentsRes.error) {
    deps.print(documentsRes.error.message)
    return 1
  }
  for (const document of documentsRes.data.data) {
    const segments = document.path.split('/')
    if (segments.includes('tools')) continue
    if (
      path.isAbsolute(document.path) ||
      path.win32.isAbsolute(document.path) ||
      document.path.includes('\\') ||
      segments.some(
        (segment) => !segment || segment === '.' || segment === '..'
      ) ||
      document.path === 'manifest.json' ||
      filesToWrite.some((file) => file.path === document.path)
    ) {
      deps.print(document.path)
      return 1
    }
    const documentRes = await api.projects.plans.documents.get(
      api.organizationId,
      planId,
      document.path
    )
    if (documentRes.error) {
      deps.print(documentRes.error.message)
      return 1
    }
    filesToWrite.push({
      path: document.path,
      content: documentRes.data.body,
      kind: document.kind,
      id: document.id,
    })
  }

  const manifest = {
    schemaVersion: 1,
    importedAt: Math.floor(Date.now() / 1000),
    project,
    planId: plan.id,
    runId: run?.id ?? null,
    issueId: run?.issueId ?? plan.page?.issueId ?? null,
    files: {} as Record<
      string,
      { kind: string; id: string | null; action: string }
    >,
  }
  for (const f of filesToWrite) {
    manifest.files[f.path] = {
      kind: f.kind,
      id: f.id,
      action: 'unchanged',
    }
  }
  filesToWrite.push({
    path: 'manifest.json',
    content: JSON.stringify(manifest, null, 2) + '\n',
    kind: 'manifest',
    id: null,
  })

  if (!force) {
    const existingFiles = filesToWrite.filter((f) =>
      fs.existsSync(path.join(folderPath, f.path))
    )
    if (existingFiles.length > 0) {
      for (const f of existingFiles) {
        deps.print(`exists: ${f.path}`)
      }
      return 3
    }
  }

  for (const f of filesToWrite) {
    const fullPath = path.join(folderPath, f.path)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, f.content, 'utf8')
  }

  return 0
}

export async function plansReconcileCommand(
  args: string[],
  deps: PlansDeps
): Promise<number> {
  const project = flagValue(args, '--project')
  const plan = flagValue(args, '--plan')
  const goal = flagValue(args, '--goal')
  const limitRaw = flagValue(args, '--limit')
  const apply = args.includes('--apply')

  let limit: number | undefined
  if (args.includes('--limit')) {
    const parsed = limitRaw !== undefined ? Number(limitRaw) : NaN
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      deps.print(
        'Usage: eight76 plans reconcile --project <id|key> [--plan <id|key>] [--goal <key|name>] [--limit <1-100>] [--apply]'
      )
      return 1
    }
    limit = parsed
  }

  if (
    !project ||
    (args.includes('--plan') && !plan) ||
    (args.includes('--goal') && !goal)
  ) {
    deps.print(
      'Usage: eight76 plans reconcile --project <id|key> [--plan <id|key>] [--goal <key|name>] [--limit <1-100>] [--apply]'
    )
    return 1
  }

  const api =
    deps.api ??
    (await resolveDelegationApi(deps.homeDir ?? process.env.HOME ?? ''))
  if (!api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }

  const resolved = await resolveProjectIdHelper(
    api.projects.projects,
    api.organizationId,
    project
  )
  if (resolved.error) {
    deps.print(
      `Could not resolve project ${project}: ${resolved.error.message}`
    )
    return 1
  }

  if (!apply) {
    const res = await api.projects.delivery.planReconcile.run(
      api.organizationId,
      resolved.id,
      {
        ...(plan ? { plan } : {}),
        ...(goal ? { goal } : {}),
        dryRun: true,
      }
    )
    if (res.error) {
      deps.print(
        `Could not reconcile plans for ${project}: ${res.error.message}`
      )
      return 1
    }

    const { changes, warnings } = res.data
    deps.print(
      `Dry run: ${changes.length} change(s), ${warnings.length} warning(s).`
    )
    if (changes.length === 0) {
      deps.print('No changes needed.')
    } else {
      for (const change of changes) {
        deps.print(
          `- ${change.record}: ${change.from ?? 'missing'} -> ${change.to} (${change.reason})`
        )
      }
    }
    for (const warning of warnings) {
      deps.print(`Warning: ${warning}`)
    }
    return 0
  }

  const allChanges: PlanReconcileChange[] = []
  const allWarnings: string[] = []
  const seenWarnings = new Set<string>()
  const seenCursors = new Set<string>()
  let cursor: string | undefined
  let batchNumber = 0

  while (true) {
    batchNumber += 1
    const res = await api.projects.delivery.planReconcile.run(
      api.organizationId,
      resolved.id,
      {
        ...(plan ? { plan } : {}),
        ...(goal ? { goal } : {}),
        dryRun: false,
        ...(limit !== undefined ? { limit } : {}),
        ...(cursor !== undefined ? { cursor } : {}),
      }
    )
    if (res.error) {
      deps.print(
        `Could not reconcile plans for ${project}: ${res.error.message}`
      )
      if (batchNumber > 1 && cursor !== undefined) {
        deps.print(
          `Completed ${batchNumber - 1} batch(es) (${allChanges.length} change(s), ${allWarnings.length} warning(s)); resume cursor: ${cursor}`
        )
      }
      return 1
    }

    const { changes, warnings, nextCursor } = res.data
    allChanges.push(...changes)
    for (const warning of warnings) {
      if (!seenWarnings.has(warning)) {
        seenWarnings.add(warning)
        allWarnings.push(warning)
      }
    }

    if (nextCursor || batchNumber > 1) {
      deps.print(
        nextCursor
          ? `Batch ${batchNumber}: ${changes.length} change(s), ${warnings.length} warning(s) (continuing)...`
          : `Batch ${batchNumber}: ${changes.length} change(s), ${warnings.length} warning(s).`
      )
    }

    if (!nextCursor) {
      break
    }
    if (seenCursors.has(nextCursor)) {
      deps.print(
        `Could not reconcile plans for ${project}: server returned repeated cursor "${nextCursor}".`
      )
      return 1
    }
    seenCursors.add(nextCursor)
    cursor = nextCursor
  }

  deps.print(
    `Applied ${allChanges.length} change(s), ${allWarnings.length} warning(s).`
  )
  if (allChanges.length === 0) {
    deps.print('No changes needed.')
  } else {
    for (const change of allChanges) {
      deps.print(
        `- ${change.record}: ${change.from ?? 'missing'} -> ${change.to} (${change.reason})`
      )
    }
  }
  for (const warning of allWarnings) {
    deps.print(`Warning: ${warning}`)
  }

  return 0
}

function isTransientImportError(code: string | undefined) {
  return (
    code === 'projects/internal-error' || code === 'projects/invalid-response'
  )
}
