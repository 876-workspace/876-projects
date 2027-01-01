import fs from 'node:fs'
import path from 'node:path'
import { createProjectsClient, PLAN_DOCUMENT_MAX_BYTES } from '@876/projects'
import type { Plan, PlanImportContent, PlanImportResult, PlanReconcileChange } from '@876/projects'
import { mergePlanImportResults, planImportBatches } from './plans-batches.js'
import {
  checkPlanningFolderWriting,
  formatPlanImportSummary,
  parsePlanningFolder,
  planImportGoal,
  planImportNewGoalName,
} from '@876/projects/planning-folder'
import type { DelegationApi } from './daemon/delegations.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import { resolveDaemonCredentials } from './daemon/api.js'
import { resolveCallingExecutionId } from './daemon/commands.js'
import { cliClientIdentity } from './version.js'

export type FolderFile = { path: string; content: string }

export type PlansDeps = {
  cwd: string
  homeDir?: string
  api?: DelegationApi | null
  print: (line: string) => void
}

type ImportManifestFile = {
  kind: string
  id: string | null
  action: string
  base?: PlanImportContent
}

function renderImportedContent(file: FolderFile, content: PlanImportContent): string {
  const frontMatter = file.content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  const body = String(content.body)
  if (file.path === 'runbook.md') return body
  if (file.path === 'plan.md') {
    const title = String(content.title)
    const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? 'Plan'
    const metadata = frontMatter?.[1]?.replace(/^title:.*(?:\r?\n|$)/m, '').trimEnd()
    const values = [metadata, title === heading ? null : `title: ${formatYamlScalar(title)}`].filter(Boolean)
    return values.length ? `---\n${values.join('\n')}\n---\n${body}` : body
  }
  const parsed = parsePlanningFolder([file])
  const brief = parsed.briefs[0]
  if (brief) {
    return formatBriefFile({
      ...brief,
      title: String(content.title),
      bodyMarkdown: body,
      size: content.size as string | null,
      parentSections: content.parentSections as string[],
      scopePaths: content.scopePaths as string[],
      forbiddenPaths: content.forbiddenPaths as string[],
    }, content.parent as string | null, brief.dependsOn)
  }
  const decision = parsed.decisions[0]
  if (decision) {
    const heading = `# D${String(decision.number).padStart(2, '0')}: ${String(content.title)}`
    const alternatives = decision.sections.alternatives
    const consequences = String(content.consequences)
    return [
      frontMatter?.[0].trimEnd(), heading, `## Status\n\n${decision.status}`,
      `## Decision\n\n${body}`,
      alternatives && `## Alternatives considered\n\n${alternatives}`,
      consequences && `## Consequences\n\n${consequences}`,
    ].filter(Boolean).join('\n\n') + '\n'
  }
  return file.content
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

function formatYamlScalar(value: string): string {
  if (
    value === '' ||
    /^(?:true|false|null|~|yes|no|on|off)$/i.test(value) ||
    /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) ||
    /^[*&!|>'"%@`,?[\]{}#\-\s]/.test(value) ||
    /:\s|\s#|[\r\n\t]|:$|\s$/.test(value)
  ) {
    return JSON.stringify(value)
  }
  return value
}

export function formatBriefFile(
  brief: {
    key: string
    title: string
    bodyMarkdown: string
    size?: string | null
    parentSections?: string[] | null
    scopePaths?: string[] | null
    forbiddenPaths?: string[] | null
    dependsOn?: string[] | null
  },
  parentKey: string | null,
  dependsOnKeys?: readonly string[] | null
): string {
  const hasSize = Boolean(brief.size)
  const hasParent = Boolean(parentKey)
  const hasParentSections =
    Array.isArray(brief.parentSections) && brief.parentSections.length > 0
  const hasScopePaths =
    Array.isArray(brief.scopePaths) && brief.scopePaths.length > 0
  const hasForbiddenPaths =
    Array.isArray(brief.forbiddenPaths) && brief.forbiddenPaths.length > 0
  const effectiveDependsOn =
    dependsOnKeys && dependsOnKeys.length > 0
      ? dependsOnKeys
      : Array.isArray(brief.dependsOn) && brief.dependsOn.length > 0
        ? brief.dependsOn
        : null
  const hasDependsOn = Boolean(effectiveDependsOn && effectiveDependsOn.length > 0)
  // Import reads the title from the body's first heading. A Brief whose body
  // has no matching heading (created through the API) keeps its title in the
  // front matter so a re-import does not blank or change it (R3-S4).
  const heading = brief.bodyMarkdown.match(/^#\s+(.+)$/m)
  const hasTitle = brief.title.trim() !== '' && heading?.[1].trim() !== brief.title.trim()

  if (
    !hasTitle &&
    !hasSize &&
    !hasParent &&
    !hasParentSections &&
    !hasScopePaths &&
    !hasForbiddenPaths &&
    !hasDependsOn
  ) {
    return brief.bodyMarkdown
  }

  const fm: string[] = ['---']
  if (hasTitle) {
    fm.push(`title: ${formatYamlScalar(brief.title.trim())}`)
  }
  if (hasSize) {
    fm.push(`size: ${brief.size}`)
  }
  if (hasParent) {
    fm.push(`parent: ${formatYamlScalar(parentKey!)}`)
  }
  if (hasParentSections) {
    fm.push('parentSections:')
    for (const sec of brief.parentSections!) {
      fm.push(`  - ${formatYamlScalar(sec)}`)
    }
  }
  if (hasScopePaths) {
    fm.push('scopePaths:')
    for (const scopePath of brief.scopePaths!) {
      fm.push(`  - ${formatYamlScalar(scopePath)}`)
    }
  }
  if (hasForbiddenPaths) {
    fm.push('forbiddenPaths:')
    for (const forbiddenPath of brief.forbiddenPaths!) {
      fm.push(`  - ${formatYamlScalar(forbiddenPath)}`)
    }
  }
  if (hasDependsOn) {
    fm.push('dependsOn:')
    for (const dep of effectiveDependsOn!) {
      fm.push(`  - ${formatYamlScalar(dep)}`)
    }
  }
  fm.push('---')

  // The stored text follows the closing `---` line untouched, so import reads
  // back exactly what is stored, whatever its leading newlines (R3-S4).
  return `${fm.join('\n')}\n${brief.bodyMarkdown}`
}

export function formatBriefNotesFile(
  briefKey: string,
  briefTitle: string,
  notes: readonly {
    id: string
    kind: string
    briefRevision?: number | null
    createdAt?: number | null
    resolvedAt?: number | null
    sourceRef?: string | null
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
    const resolvedPart = note.resolvedAt ? ' resolved' : ''
    // Re-importing the folder finds this note again by its id (no path/hash chars).
    const refPart = ` ref:${note.id}`
    const body = note.bodyMarkdown.trim()
    const longestTilde = (body.match(/~+/g) ?? []).reduce(
      (max, run) => Math.max(max, run.length),
      0
    )
    const fence = '~'.repeat(Math.max(4, longestTilde + 1))
    lines.push(
      '',
      `## ${datePart}[${note.kind}]${revPart}${resolvedPart}${refPart}`,
      '',
      // The text sits in one fenced block so headings inside a note never split the file.
      `${fence}note`,
      body,
      fence
    )
  }
  return `${lines.join('\n')}\n`
}

export function formatDecisionFile(decision: {
  number: number
  id?: string
  /** The number of the Decision this one replaces; the folder format records one. */
  supersedes?: number | null
  title: string
  status: string
  kind?: string | null
  /** Empty means the whole Plan; absent when the server did not say. */
  phases?: readonly { number: number }[]
  category?: string | null
  bodyMarkdown?: string | null
  alternatives?: unknown
  consequencesMarkdown?: string | null
  decidedAt?: number | null
  createdAt?: number | null
}): string {
  const nn = String(decision.number).padStart(2, '0')
  const when = decision.decidedAt ?? decision.createdAt
  // An open question is stored as proposed; the file has its own word for it.
  const status =
    decision.kind === 'open-question' && decision.status === 'proposed'
      ? 'open'
      : decision.status
  // `all` is written out, or the Briefs that name the Decision would add phases.
  const phases = decision.phases?.length
    ? `[${decision.phases.map((phase) => phase.number).join(', ')}]`
    : 'all'

  const fm = [
    '---',
    `id: D${nn}`,
    ...(decision.id ? [`recordId: ${decision.id}`] : []),
    `status: ${status}`,
    ...(decision.phases ? [`phases: ${phases}`] : []),
    ...(when ? [`date: ${formatDateYYYYMMDD(when)}`] : []),
    ...(decision.supersedes ? [`supersedes: ${decision.supersedes}`] : []),
    ...(decision.category ? [`category: ${decision.category}`] : []),
    '---',
  ].join('\n')

  const body = decision.bodyMarkdown?.trim() ?? ''
  const sections: string[] = [
    `# D${nn}: ${decision.title}`,
    '',
    '## Status',
    '',
    status,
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
  const prefer = flagValue(args, '--prefer')
  const dryRun = args.includes('--dry-run')

  const nonFlagArgs: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (
      args[i] === '--project' ||
      args[i] === '--issue' ||
      args[i] === '--goal' ||
      args[i] === '--prefer'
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
    (args.includes('--goal') && !goal) ||
    (args.includes('--prefer') && prefer !== 'repo' && prefer !== '876')
  ) {
    deps.print(
      'Usage: eight76 plans import <folder> --project <id|key> [--issue <key>] [--goal <key|name>] [--prefer repo|876] [--dry-run]'
    )
    return 1
  }

  const folderPath = path.resolve(deps.cwd, folderArg)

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
  let exportedSource: { projectId: string; folder: string | null } | undefined
  let manifestGoal: string | undefined
  let manifestFiles: Record<string, ImportManifestFile> = {}
  const manifestPath = path.join(folderPath, 'manifest.json')
  const manifestFile = files.find((f) => f.path === 'manifest.json')
  if (manifestFile || oversizedFiles.includes('manifest.json')) {
    try {
      const parsed = JSON.parse(manifestFile?.content ?? fs.readFileSync(manifestPath, 'utf8'))
      if (parsed.files && typeof parsed.files === 'object') manifestFiles = parsed.files
      if (typeof parsed.planId === 'string' && typeof parsed.projectId === 'string' &&
          (parsed.sourceFolder === null || (typeof parsed.sourceFolder === 'string' && safeFolderName(parsed.sourceFolder)))) {
        exportedSource = { projectId: parsed.projectId, folder: parsed.sourceFolder }
      }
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

  const apiFiles = files.filter((f) => f.path !== 'manifest.json').map((file) => {
    const base = manifestFiles[file.path]?.base
    return base ? { ...file, base } : file
  })

  const parsed = parsePlanningFolder(apiFiles)
  const goalCandidate = planImportGoal(parsed, effectiveGoal)
  const writingFindings = checkPlanningFolderWriting(parsed, {
    createIssue: !effectiveIssue && !parsed.issueKey,
    newGoalName: planImportNewGoalName(goalCandidate),
  })
  if (writingFindings.some((finding) => finding.severity === 'error')) {
    deps.print(`Could not import ${folderName}:`)
    for (const { path, message } of writingFindings)
      deps.print(`${path}: ${message}`)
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
  const projectId = resolved.id
  if (exportedSource && (exportedSource.projectId !== projectId || !exportedSource.folder)) {
    deps.print('This exported Plan has no matching import source in this project. Not importing a duplicate.')
    return 1
  }
  const importFolder = exportedSource?.folder ?? folderName

  const { batches, notUploaded } = dryRun
    ? { batches: [apiFiles], notUploaded: [] }
    : planImportBatches(apiFiles, parsed)
  const results: PlanImportResult[] = []
  const repoChanges = new Map<string, string>()
  const syncedBases = new Map<string, PlanImportContent>()
  let importFailed = false
  for (const [index, batch] of batches.entries()) {
    if (batches.length > 1) {
      deps.print(
        `Importing ${folderName}: group ${index + 1} of ${batches.length}`
      )
    }
    const request = {
      folder: importFolder,
      files: batch.map((file) => repoChanges.has(file.path)
        ? { ...file, content: repoChanges.get(file.path)!, base: syncedBases.get(file.path) }
        : file),
      issue: effectiveIssue,
      ...(effectiveGoal !== undefined ? { goal: effectiveGoal } : {}),
      ...(prefer === 'repo' || prefer === '876' ? { prefer } : {}),
      dryRun,
      lastImportedAt,
    } satisfies Parameters<typeof api.projects.delivery.planImports.create>[2]
    const sendGroup = async () => {
      const progress = setInterval(() => {
        deps.print(
          `Importing ${folderName}: waiting for group ${index + 1} of ${batches.length} to finish…`
        )
      }, 10_000)
      try {
        return await api.projects.delivery.planImports.create(
          api.organizationId,
          projectId,
          request
        )
      } finally {
        clearInterval(progress)
      }
    }
    let res = await sendGroup()
    // A group is idempotent, so a transient server failure (a slow database
    // transaction, a function timeout) is retried before the import stops.
    for (
      let attempt = 1;
      res.error && isTransientImportError(res.error.code) && attempt < 4;
      attempt++
    ) {
      deps.print(
        `Importing ${folderName}: retrying group ${index + 1} of ${batches.length} (attempt ${attempt + 1} of 4).`
      )
      await new Promise((resolve) => setTimeout(resolve, attempt * 3000))
      res = await sendGroup()
    }
    if (res.error) {
      deps.print(`Could not import ${folderName}: ${res.error.message}`)
      deps.print(res.error.code)
      const details = res.error.details
      const violations =
        details && typeof details === 'object' && 'violations' in details
          ? details.violations
          : undefined
      if (res.error.code === 'projects/plan-import-invalid' && Array.isArray(violations)) {
        for (const { path, message } of violations) deps.print(`${path}: ${message}`)
      } else if (details !== undefined) {
        deps.print(JSON.stringify(details))
      }
      if (index > 0) {
        deps.print(
          `Groups 1 to ${index} were imported; run the command again to continue.`
        )
      }
      if (res.error.code === 'network/timeout') {
        deps.print(
          'The server may still be importing this group. Wait for it to finish before retrying. Imported records are matched by source reference.'
        )
        if (!effectiveIssue) {
          deps.print(
            'Check whether the first import created an Issue. If it did, use its key with --issue when retrying to avoid creating a duplicate.'
          )
        }
        deps.print(
          'You can safely rerun the import with the same folder and Issue.'
        )
      }
      importFailed = true
      break
    }
    results.push(res.data)
    for (const file of request.files) {
      const entry = res.data.sync?.[file.path]
      if (entry?.base) syncedBases.set(file.path, entry.base)
      if (entry?.repo) repoChanges.set(file.path, renderImportedContent(file, entry.repo))
    }
  }

  if (results.length === 0 && importFailed) return 1
  const result = mergePlanImportResults(results, notUploaded)
  const summaryLines = formatPlanImportSummary(
    folderName,
    result.items,
    result.problems,
    { documents: result.documents, skippedTools: result.skippedTools, dryRun }
  ).split('\n')
  for (const line of summaryLines) {
    deps.print(line)
  }
  if (result.approval) deps.print(result.approval)
  for (const filePath of oversizedFiles) {
    if (filePath === 'manifest.json') continue
    deps.print(`Not sent: ${filePath}. Larger than 512 KB.`)
  }

  const conflicts = result.items.filter((i) => i.action === 'conflict').length
  for (const item of result.items.filter((item) => item.action === 'conflict')) {
    const diff = results.map((group) => group.sync?.[item.path]?.diff).find(Boolean)
    if (diff) deps.print(diff)
  }
  if (conflicts > 0 && results.some((group) => Object.values(group.sync ?? {}).some((entry) => entry.diff))) {
    deps.print('Resolve content conflicts with --prefer repo or --prefer 876.')
  }
  // With conflicts the previous import time stays: advancing it would make the 876-side
  // edits that caused them look older than the last import, and the next run would overwrite them.
  const importedAt =
    conflicts > 0 || importFailed ? lastImportedAt : Math.floor(Date.now() / 1000)
  if (!dryRun && (importedAt !== undefined || syncedBases.size > 0)) {
    const manifest = {
      schemaVersion: 1,
      importedAt,
      project,
      ...(exportedSource ? { projectId, sourceFolder: importFolder } : {}),
      planId: result.planId,
      runId: result.runId,
      issueId: result.issueId,
      ...(effectiveIssue ? { issue: effectiveIssue } : {}),
      ...(effectiveGoal ? { goal: effectiveGoal } : {}),
      ...(result.goalId ? { goalId: result.goalId } : {}),
      files: { ...manifestFiles },
    }
    for (const item of result.items) {
      manifest.files[item.path] = {
        ...manifest.files[item.path],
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
          ...manifest.files[document.path],
          kind: document.kind,
          id: document.id,
          action: 'unchanged',
        }
      }
    }
    for (const [filePath, base] of syncedBases) {
      const entry = manifest.files[filePath]
      if (entry && entry.action !== 'conflict') entry.base = base
    }
    for (const [filePath, content] of repoChanges) {
      const original = apiFiles.find((file) => file.path === filePath)!
      const destination = path.join(folderPath, filePath)
      if (fs.readFileSync(destination, 'utf8') !== original.content) {
        deps.print(`Changed during import: ${filePath}. Re-run to reconcile it.`)
        return 1
      }
      fs.writeFileSync(destination, content, 'utf8')
    }
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(manifest, null, 2) + '\n',
      'utf8'
    )
  }

  return importFailed ? 1 : conflicts > 0 ? 3 : 0
}

function safeFolderName(value: string): boolean {
  return value.length <= 180 && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value) &&
    !value.includes('..') && !value.endsWith('.')
}

async function listProjectPlanSummaries(api: DelegationApi, projectId: string) {
  const plans: PlanSummary[] = []
  let cursor: string | undefined
  for (;;) {
    const result = await api.projects.plans.list(api.organizationId, projectId, {
      limit: 100,
      ...(cursor ? { starting_after: cursor } : {}),
    })
    if (result.error) return { plans: null, error: result.error.message } as const
    plans.push(...result.data.data)
    if (!result.data.has_more) return { plans, error: null } as const
    const next = result.data.data.at(-1)?.id
    if (!next || next === cursor)
      return { plans: null, error: 'The server did not advance the Plan list cursor.' } as const
    cursor = next
  }
}

type PlanSummary = Pick<Plan, 'id' | 'slug' | 'sourceFolder' | 'title' | 'status'>

function folderNameOf(plan: Pick<Plan, 'id' | 'slug' | 'sourceFolder' | 'title'>) {
  return plan.sourceFolder ?? plan.slug ?? (toKebabTitle(plan.title) || plan.id)
}

function parsePlanCollectionFlags(command: 'list' | 'pull', args: string[]) {
  const projects: string[] = []
  let into = 'plans'
  let openOnly = command === 'pull'
  let force = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--force' && command === 'pull') {
      force = true
      continue
    }
    const value = args[++i]
    if (!value || value.startsWith('--')) return null
    if (arg === '--project') projects.push(value)
    else if (arg === '--into' && command === 'pull') into = value
    else if (arg === '--status' && (value === 'open' || value === 'all'))
      openOnly = value === 'open'
    else return null
  }
  return projects.length ? { projects, into, openOnly, force } : null
}

export async function plansCollectionCommand(
  command: 'list' | 'pull', args: string[], deps: PlansDeps
): Promise<number> {
  const opts = parsePlanCollectionFlags(command, args)
  if (!opts) {
    deps.print(`Usage: eight76 plans ${command} --project <id|key> [--project <id|key>] [--status open|all]${command === 'pull' ? ' [--into plans/] [--force]' : ''}`)
    return 1
  }
  const api = deps.api ?? (await resolveDelegationApi(deps.homeDir ?? process.env.HOME ?? ''))
  if (!api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }
  const entries: { projectId: string; plan: PlanSummary; folder: string }[] = []
  const seen = new Set<string>()
  let failed = 0
  for (const project of opts.projects) {
    const resolved = await resolveProjectIdHelper(api.projects.projects, api.organizationId, project)
    if (resolved.error) {
      deps.print(`Could not resolve project ${project}: ${resolved.error.message}`)
      failed++
      continue
    }
    const projectId = resolved.id
    if (seen.has(projectId)) continue
    seen.add(projectId)
    const listed = await listProjectPlanSummaries(api, projectId)
    if (listed.error !== null) {
      deps.print(`Could not list Plans for ${project}: ${listed.error}`)
      failed++
      continue
    }
    for (const plan of listed.plans) {
      if (opts.openOnly && plan.status !== 'draft' && plan.status !== 'active') continue
      entries.push({ projectId, plan, folder: folderNameOf(plan) })
    }
  }
  if (command === 'list') {
    for (const { plan, folder } of entries) deps.print(`${plan.id}	${folder}	${plan.title}	${plan.status}`)
    return failed ? 1 : 0
  }

  const counts = new Map<string, number>()
  for (const { folder } of entries) counts.set(folder.toLowerCase(), (counts.get(folder.toLowerCase()) ?? 0) + 1)
  const root = path.resolve(deps.cwd, opts.into)
  let written = 0, skipped = 0, conflicts = 0
  for (const { plan, projectId, folder } of entries) {
    if (!safeFolderName(folder) || counts.get(folder.toLowerCase()) !== 1) {
      deps.print(`Conflict: ${plan.id} has an unsafe or duplicate destination (${folder}).`)
      conflicts++
      continue
    }
    const destination = path.join(root, folder)
    let local: fs.Stats | undefined
    try { local = fs.lstatSync(destination, { throwIfNoEntry: false }) }
    catch (error) {
      deps.print(`Conflict: cannot inspect ${destination}: ${String(error)}`)
      conflicts++
      continue
    }
    if (local && !local.isDirectory()) {
      deps.print(`Conflict: ${destination} is not a directory.`)
      conflicts++
      continue
    }
    if (local && !opts.force) {
      deps.print(`Skipped: ${destination} already exists (use --force to overwrite).`)
      skipped++
      continue
    }
    try {
      const result = await plansExportCommand(
        [plan.id, destination, '--project', projectId, ...(opts.force ? ['--force'] : [])],
        { ...deps, api }
      )
      if (result === 0) {
        written++
        deps.print(`Written: ${destination}`)
      } else if (result === 3) conflicts++
      else failed++
    } catch (error) {
      deps.print(`Could not export ${plan.id}: ${String(error)}`)
      failed++
    }
  }
  deps.print(`Plans: ${written} written, ${skipped} skipped, ${conflicts} in conflict, ${failed} failed.`)
  return failed ? 1 : conflicts ? 3 : 0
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

  const planRef = nonFlagArgs[0]
  const folderArg = nonFlagArgs[1]

  if (!planRef || !folderArg || !project) {
    deps.print(
      'Usage: eight76 plans export <planId> <folder> --project <id|key> [--force]'
    )
    return 1
  }

  const folderPath = path.resolve(deps.cwd, folderArg)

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

  let planRes = await api.projects.plans.retrieve(api.organizationId, projectId, planRef)
  if (planRes.error?.code === 'projects/plan-not-found') {
    const listed = await listProjectPlanSummaries(api, projectId)
    if (listed.error !== null) {
      deps.print(`Could not resolve Plan slug ${planRef}: ${listed.error}`)
      return 1
    }
    const matches = listed.plans.filter((item) => item.slug === planRef || folderNameOf(item) === planRef)
    if (matches.length !== 1) {
      deps.print(matches.length ? `Ambiguous Plan slug ${planRef}; use the Plan ID.` : `Could not retrieve plan ${planRef}: ${planRes.error.message}`)
      return 1
    }
    planRes = await api.projects.plans.retrieve(api.organizationId, projectId, matches[0]!.id)
  }
  if (planRes.error) {
    deps.print(`Could not retrieve plan ${planRef}: ${planRes.error.message}`)
    return 1
  }
  const plan = planRes.data
  const planId = plan.id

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

  const runIdsToInspect: string[] = []
  const seenRunIds = new Set<string>()
  const addRunId = (id: string | null | undefined) => {
    if (!id || seenRunIds.has(id)) return
    seenRunIds.add(id)
    runIdsToInspect.push(id)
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
    for (const candidate of candidateRuns) addRunId(candidate.id)
  }

  if (plan.pinnedRuns && plan.pinnedRuns.length > 0) {
    if (!run) {
      run = { id: plan.pinnedRuns[plan.pinnedRuns.length - 1]!.id }
    }
    for (let i = plan.pinnedRuns.length - 1; i >= 0; i -= 1) {
      addRunId(plan.pinnedRuns[i]?.id)
    }
  }

  type ExportBrief = {
    id: string
    key: string
    title: string
    bodyMarkdown: string
    position?: number | null
    size?: string | null
    parentBriefId?: string | null
    parentSections?: string[] | null
    scopePaths?: string[] | null
    forbiddenPaths?: string[] | null
  }
  const briefsById = new Map<string, ExportBrief>()

  // Collect every phase's Briefs first so phase-only Briefs (`runId: null`)
  // and phase Briefs moved across Runs are never dropped (S1).
  const listPhasesFn = (
    api.projects.plans as {
      phases?: {
        list?: (
          org: string,
          project: string,
          plan: string
        ) => Promise<{
          data?: { data?: Array<{ id: string }> } | null
          error?: { message: string } | null
        }>
      }
    }
  ).phases?.list
  const listPhaseBriefsFn = (
    api.projects.delivery as {
      phases?: {
        briefs?: (
          org: string,
          phaseId: string
        ) => Promise<{
          data?: { data?: ExportBrief[] } | null
          error?: { message: string } | null
        }>
      }
    }
  ).phases?.briefs
  if (listPhasesFn && listPhaseBriefsFn) {
    const phasesRes = await listPhasesFn(api.organizationId, projectId, planId)
    if (phasesRes.error) {
      deps.print(
        `Could not list phases for plan ${planId}: ${phasesRes.error.message}`
      )
      return 1
    }
    for (const phase of phasesRes.data?.data ?? []) {
      const phaseBriefsRes = await listPhaseBriefsFn(
        api.organizationId,
        phase.id
      )
      if (phaseBriefsRes.error) {
        deps.print(
          `Could not list briefs for phase ${phase.id}: ${phaseBriefsRes.error.message}`
        )
        return 1
      }
      for (const brief of phaseBriefsRes.data?.data ?? []) {
        if (!briefsById.has(brief.id)) briefsById.set(brief.id, brief)
      }
    }
  }

  // Also collect Briefs from every Run pinned to this Plan (run-only Briefs
  // such as 00-shared-rules and any Briefs across multiple Runs).
  const depsByFromBriefId = new Map<string, Set<string>>()
  const listDepsFn = (
    api.projects.delivery as {
      dependencies?: {
        list?: (
          org: string,
          runId: string
        ) => Promise<{
          data?: {
            data?: Array<{
              fromType: string
              fromId: string
              toType: string
              toId: string
            }>
          } | null
          error?: { message: string } | null
        }>
      }
    }
  ).dependencies?.list
  for (const runIdToRead of runIdsToInspect) {
    const briefsRes = await api.projects.delivery.briefs.list(
      api.organizationId,
      runIdToRead
    )
    if (briefsRes.error) {
      deps.print(
        `Could not list briefs for run ${runIdToRead}: ${briefsRes.error.message}`
      )
      return 1
    }
    for (const brief of (briefsRes.data?.data ?? []) as ExportBrief[]) {
      if (!briefsById.has(brief.id)) briefsById.set(brief.id, brief)
    }
    if (listDepsFn) {
      const depsRes = await listDepsFn(api.organizationId, runIdToRead)
      if (!depsRes.error) {
        for (const dep of depsRes.data?.data ?? []) {
          if (dep.fromType === 'brief' && dep.toType === 'brief') {
            const set = depsByFromBriefId.get(dep.fromId) ?? new Set<string>()
            set.add(dep.toId)
            depsByFromBriefId.set(dep.fromId, set)
          }
        }
      }
    }
  }
  const briefs = [...briefsById.values()].sort(
    (a, b) => a.key.localeCompare(b.key) || a.id.localeCompare(b.id)
  )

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
    const dependsOnKeys = [...(depsByFromBriefId.get(b.id) ?? [])]
      .map((toId) => briefById.get(toId)?.key ?? null)
      .filter((key): key is string => Boolean(key))
      .sort()
    const content = formatBriefFile(b, parentKey, dependsOnKeys)
    filesToWrite.push({
      path: `briefs/${b.key}.md`,
      content,
      kind: 'brief',
      id: b.id,
    })
    const notesRes = await api.projects.delivery.briefs.notes.list(
      api.organizationId,
      b.id,
      { limit: 500 }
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

  const numberById = new Map(decisions.map((d) => [d.id, d.number]))
  for (const d of decisions) {
    if (!d.number) {
      deps.print(`skipped: decision ${d.id}: it has no number`)
      continue
    }
    const sourcePrefix = plan.sourceFolder ? `decision:${projectId}:${plan.sourceFolder}/D` : null
    const sourceNumber = sourcePrefix && d.sourceRef?.startsWith(sourcePrefix)
      ? d.sourceRef.slice(sourcePrefix.length) : ''
    const nn = /^\d{2,10}$/.test(sourceNumber) ? sourceNumber : String(d.number).padStart(2, '0')
    const kebab = toKebabTitle(d.title) || 'decision'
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

  // These are read-only delivery evidence, not source import files. Keeping the
  // snapshots under a hidden reports subfolder prevents re-import from recreating Executions.
  const reportClient = api.projects.delivery.reports
  if (reportClient) {
    const seenReports = new Set<string>()
    for (const runId of runIdsToInspect) {
      let cursor: string | undefined
      for (;;) {
        const page = await reportClient.listByRun(api.organizationId, runId, {
          limit: 100,
          ...(cursor ? { startingAfter: cursor } : {}),
        })
        if (page.error) {
          deps.print(`Could not list reports for Run ${runId}: ${page.error.message}`)
          return 1
        }
        for (const item of page.data.data) {
          if (seenReports.has(item.id)) continue
          seenReports.add(item.id)
          const report = await reportClient.retrieve(api.organizationId, item.id)
          if (report.error) {
            deps.print(`Could not read report ${item.id}: ${report.error.message}`)
            return 1
          }
          filesToWrite.push({
            path: `reports/.snapshots/${encodeURIComponent(item.id)}-report.md`,
            content: [
              `# ${report.data.title.replace(/[\r\n]+/g, ' ')}`,
              `Status: ${report.data.status}`,
              report.data.bodyMarkdown,
            ].join('\n\n') + '\n',
            kind: 'report-snapshot',
            id: item.id,
          })
        }
        if (!page.data.has_more) break
        const next = page.data.data.at(-1)?.id
        if (!next || next === cursor) {
          deps.print(`The server did not advance the Run ${runId} report cursor.`)
          return 1
        }
        cursor = next
      }
    }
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
    projectId,
    sourceFolder: plan.sourceFolder ?? null,
    planId: plan.id,
    runId: run?.id ?? null,
    issueId: run?.issueId ?? plan.page?.issueId ?? null,
    issue: issueRef ?? null,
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

  for (const file of filesToWrite) {
    let candidate = path.join(folderPath, file.path)
    for (;;) {
      try {
        const info = fs.lstatSync(candidate, { throwIfNoEntry: false })
        if (info?.isSymbolicLink()) {
          deps.print(`Conflict: refusing to write through a symbolic link: ${candidate}`)
          return 3
        }
      } catch (error) {
        deps.print(`Conflict: could not inspect ${candidate}: ${String(error)}`)
        return 3
      }
      const parent = path.dirname(candidate)
      if (candidate === folderPath || parent === candidate) break
      candidate = parent
    }
  }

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

const APPROVE_USAGE =
  'Usage: eight76 plans approve <plan> --said "<words>" [--except <number>…] [--project <id|key>]'

export type PlansApproveDeps = PlansDeps & {
  env?: Record<string, string | undefined>
  /** The session that records the approval; tests pin it. */
  sessionId?: string | null
  /** Builds the API client for a session; tests pin it. */
  apiFor?: (sessionId: string) => Promise<DelegationApi | null>
}

async function apiForSession(
  homeDir: string,
  sessionId: string
): Promise<DelegationApi | null> {
  const credentials = await resolveDaemonCredentials(homeDir)
  const api = credentials ? await resolveDelegationApi(homeDir) : null
  if (!credentials || !api) return null
  return {
    ...api,
    projects: createProjectsClient({
      baseUrl: credentials.baseUrl,
      credential: credentials.credential,
      client: cliClientIdentity(),
      agentSessionId: sessionId,
    }),
  }
}

/**
 * Records the words with which the person approved a Plan in their chat with
 * this session. The server decides whether this session may record it.
 */
export async function plansApproveCommand(
  args: string[],
  deps: PlansApproveDeps
): Promise<number> {
  let plan: string | undefined
  let said: string | undefined
  let project: string | undefined
  const except: Array<string | number> = []
  let collecting = false
  let invalid = false
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (arg === '--said' || arg === '--project') {
      const value = flagValue(args, arg)
      if (value === undefined) invalid = true
      else if (arg === '--said') said = value
      else project = value
      collecting = false
      i += 1
    } else if (arg === '--except') {
      collecting = true
      if (flagValue(args, '--except') === undefined) invalid = true
    } else if (arg.startsWith('--')) invalid = true
    else if (collecting)
      except.push(/^\d+$/.test(arg) ? Number(arg) : arg)
    else if (plan === undefined) plan = arg
    else invalid = true
  }
  if (invalid || !plan || !said?.trim()) {
    deps.print(APPROVE_USAGE)
    return 1
  }

  const env = deps.env ?? process.env
  const pageHint = `The person approves on the page of the Plan ${plan}.`
  // A worker's shell can name its parent session, so the shell is asked first.
  if (
    env.PROJECTS_DELEGATION_TOKEN?.trim() ||
    env.PROJECTS_BRIEF_ID?.trim() ||
    env.PROJECTS_PARENT_EXECUTION_ID?.trim()
  ) {
    deps.print(`A worker cannot record an approval. ${pageHint}`)
    return 1
  }

  const homeDir = deps.homeDir ?? env.HOME ?? ''
  const sessionId =
    deps.sessionId !== undefined
      ? deps.sessionId
      : await resolveCallingExecutionId(homeDir).catch(() => null)
  if (!sessionId) {
    deps.print(
      `No 876 session is known for this shell, so the approval has nobody to stand on. ${pageHint}`
    )
    return 1
  }
  const api = await (deps.apiFor?.(sessionId) ??
    apiForSession(homeDir, sessionId))
  if (!api) {
    deps.print('not logged in to 876 Projects')
    return 1
  }

  let planId = plan
  if (project) {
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
    const listed = await listProjectPlanSummaries(api, resolved.id)
    if (listed.error !== null) {
      deps.print(listed.error)
      return 1
    }
    const found = listed.plans.find(
      (row) => row.id === plan || row.slug === plan
    )
    if (!found) {
      deps.print(`Plan not found in ${project}: ${plan}`)
      return 1
    }
    planId = found.id
  }

  const result = await api.projects.delivery.approvals.record(
    api.organizationId,
    { planId },
    { statement: said.trim(), ...(except.length ? { except } : {}) }
  )
  if (result.error) {
    deps.print(result.error.message)
    return 1
  }
  const { approval, accepted, stayed, unchanged } = result.data
  deps.print(
    unchanged
      ? 'This approval was already recorded; nothing changed.'
      : `Approved in chat, recorded by ${approval.recordedByExecutionId}.`
  )
  deps.print(`Accepted Decisions: ${accepted.length}`)
  for (const decision of accepted)
    deps.print(`- ${decision.displayId ?? decision.id} ${decision.title}`)
  for (const decision of stayed)
    deps.print(
      `Stayed proposed (${decision.reason}): ${decision.displayId ?? decision.id} ${decision.title}`
    )
  deps.print(
    'Merges and deploy are not approved; they need the person in the web app.'
  )
  return 0
}

function isTransientImportError(code: string | undefined) {
  return (
    code === 'projects/internal-error' || code === 'projects/invalid-response'
  )
}
