import { PLAN_DOCUMENT_MAX_COUNT } from '@876/projects'
import type { PlanImportResult } from '@876/projects'
import {
  mergeAcceptedDecisionProblems,
  parsePlanningFolder,
  type ParsedFolder,
} from '@876/projects/planning-folder'

type FolderFile = { path: string; content: string }

/**
 * One import request has to finish inside the API's function time and body
 * limits, so a folder is sent in groups. The import is idempotent per file
 * (every record carries a source reference), so each group can be sent on its
 * own and the results merged.
 */
export const BATCH_MAX_FILES = 4
export const BATCH_MAX_BYTES = 200 * 1024
/** A folder at or below this size goes in a single request. */
const SINGLE_REQUEST_MAX_FILES = 20
const SINGLE_REQUEST_MAX_BYTES = 400 * 1024

const bytes = (file: FolderFile) => Buffer.byteLength(file.content, 'utf8')

export type PlanImportBatches = {
  batches: FolderFile[][]
  /** Documents past the per-plan cap; they are not sent. */
  notUploaded: Array<{ path: string; reason: string }>
}

function pack(
  files: FolderFile[],
  withPlan: FolderFile | undefined,
  groupOf?: (file: FolderFile) => string
): FolderFile[][] {
  const groups: FolderFile[][] = []
  if (groupOf) {
    const byGroup = new Map<string, FolderFile[]>()
    for (const file of files) {
      const key = groupOf(file)
      byGroup.set(key, [...(byGroup.get(key) ?? []), file])
    }
    groups.push(...byGroup.values())
  } else {
    groups.push(...files.map((file) => [file]))
  }
  const batches: FolderFile[][] = []
  let current: FolderFile[] = []
  let size = 0
  for (const group of groups) {
    const groupSize = group.reduce((sum, file) => sum + bytes(file), 0)
    if (
      current.length > 0 &&
      (current.length + group.length > BATCH_MAX_FILES ||
        size + groupSize > BATCH_MAX_BYTES)
    ) {
      batches.push(current)
      current = []
      size = 0
    }
    current.push(...group)
    size += groupSize
  }
  if (current.length > 0) batches.push(current)
  return batches.map((batch) => (withPlan ? [withPlan, ...batch] : batch))
}

/**
 * Split a planning folder into import requests: briefs (a phase and its
 * children together), decisions, reports and documents. Every request carries
 * plan.md so the server finds the plan and its Run.
 */
export function planImportBatches(
  files: FolderFile[],
  parsed?: ParsedFolder
): PlanImportBatches {
  const total = files.reduce((sum, file) => sum + bytes(file), 0)
  if (
    files.length <= SINGLE_REQUEST_MAX_FILES &&
    total <= SINGLE_REQUEST_MAX_BYTES
  )
    return { batches: [files], notUploaded: [] }

  parsed ??= parsePlanningFolder(files)
  const briefPaths = new Set([
    ...parsed.briefs.map((brief) => brief.path),
    ...parsed.notes.map((note) => note.path),
  ])
  // A file with a taken number travels with the first one, or the server would
  // see it alone and import it.
  const firstPaths = new Map(
    parsed.duplicateDecisions.map((d) => [d.path, d.firstPath])
  )
  const decisionPaths = new Set([
    ...parsed.decisions.map((d) => d.path),
    ...firstPaths.keys(),
  ])
  const reportPaths = new Set(parsed.reports.map((r) => r.path))
  const documentPaths = parsed.documents.map((d) => d.path)
  const documentSet = new Set(documentPaths.slice(0, PLAN_DOCUMENT_MAX_COUNT))
  const notUploaded = documentPaths
    .slice(PLAN_DOCUMENT_MAX_COUNT)
    .map((path) => ({ path, reason: 'More than 200 documents.' }))

  const plan = files.find((file) => file.path === 'plan.md')
  const pick = (paths: Set<string>) =>
    files.filter((file) => paths.has(file.path))
  const briefNumber = (file: FolderFile) =>
    String(
      Number.parseInt(file.path.split('/').pop()!.match(/^\d+/)?.[0] ?? '', 10)
    ).replace('NaN', file.path)

  const batches = [
    ...pack(pick(briefPaths), plan, briefNumber),
    ...pack(
      pick(decisionPaths),
      plan,
      (file) => firstPaths.get(file.path) ?? file.path
    ),
    ...pack(pick(reportPaths), plan),
    ...pack(pick(documentSet), plan),
  ]
  // Files that belong to no group (a problem file) still reach the server once.
  const sent = new Set(batches.flat().map((file) => file.path))
  const rest = files.filter(
    (file) =>
      !sent.has(file.path) &&
      !notUploaded.some((skipped) => skipped.path === file.path)
  )
  if (rest.length > 0) batches.push(plan ? [plan, ...rest] : rest)
  return { batches, notUploaded }
}

/** Fold the results of the grouped requests into the one the summary prints. */
export function mergePlanImportResults(
  results: PlanImportResult[],
  notUploaded: Array<{ path: string; reason: string }> = []
): PlanImportResult {
  const items = new Map<string, PlanImportResult['items'][number]>()
  // Added up before duplicates go, or two equal counts would become one.
  const problems = new Map(
    mergeAcceptedDecisionProblems(
      results.flatMap((result) => result.problems)
    ).map((problem) => [`${problem.path}:${problem.message}`, problem])
  )
  const documents = { created: 0, updated: 0, unchanged: 0 }
  const skipped = new Map(notUploaded.map((file) => [file.path, file]))
  const missing: NonNullable<PlanImportResult['missingSections']> = []
  const seenMissing = new Set<string>()
  for (const result of results) {
    let noteIndex = 0
    for (const item of result.items) {
      const key =
        item.kind === 'note'
          ? `${item.kind}:${item.path}:${item.id ?? `n${noteIndex++}`}`
          : `${item.kind}:${item.path}`
      const previous = items.get(key)
      // The plan.md of every group reports `unchanged`; keep the first real action.
      if (!previous || (previous.action === 'unchanged' && item.id)) {
        items.set(key, item)
      }
    }
    documents.created += result.documents.created
    documents.updated += result.documents.updated
    documents.unchanged += result.documents.unchanged
    for (const file of result.documents.notUploaded)
      skipped.set(file.path, file)
    for (const entry of result.missingSections ?? []) {
      const key = JSON.stringify(entry)
      if (seenMissing.has(key)) continue
      seenMissing.add(key)
      missing.push(entry)
    }
  }
  const last = results[results.length - 1]
  const approval = [...results].reverse().find((r) => r.approval)?.approval
  return {
    planId: results.find((r) => r.planId)?.planId ?? last?.planId ?? null,
    runId: results.find((r) => r.runId)?.runId ?? last?.runId ?? null,
    issueId: results.find((r) => r.issueId)?.issueId ?? last?.issueId ?? null,
    ...(results.some((r) => r.goalId !== undefined)
      ? {
          goalId:
            results.find((r) => r.goalId)?.goalId ?? last?.goalId ?? null,
        }
      : {}),
    items: [...items.values()],
    problems: [...problems.values()],
    documents: { ...documents, notUploaded: [...skipped.values()] },
    skippedTools: Math.max(0, ...results.map((r) => r.skippedTools)),
    ...(missing.length > 0 ? { missingSections: missing } : {}),
    ...(approval ? { approval } : {}),
  }
}
