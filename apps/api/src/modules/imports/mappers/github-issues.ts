import type {
  ImportRowError,
  ImportRowInput,
  ImportWorkItem,
  MapperResult,
} from '../import.types.js'
import { normalizePriority } from './normalize.js'

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null
    ? (value as JsonRecord)
    : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export type GitHubImportMapperOptions = {
  repositoryId?: string | null
  userMapping?: Record<string, string> // githubUserId -> projectsUserId
  workflowStateMapping?: Record<string, string> // 'open' | 'closed' -> workflowStateId/status
}

const KNOWN_PATHS = new Set([
  'id',
  'number',
  'node_id',
  'title',
  'body',
  'state',
  'state_reason',
  'html_url',
  'url',
  'labels',
  'assignee',
  'assignees',
  'milestone',
  'comments',
  'comments_data',
  'created_at',
  'updated_at',
  'closed_at',
  'pull_request',
  'repositoryId',
  'issues',
  'parent',
  'sub_issues',
  'sub_issues_summary',
])

export function mapGitHubIssues(
  text: string,
  options?: GitHubImportMapperOptions
): MapperResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {
      bundle: { rows: [] },
      rowErrors: [{ rowIndex: 0, message: 'Payload is not valid JSON.' }],
      unmappedFields: [],
      notes: [],
    }
  }

  let rawIssues: unknown[] = []
  let repositoryId = options?.repositoryId ?? null

  if (Array.isArray(parsed)) {
    rawIssues = parsed
  } else {
    const record = asRecord(parsed)
    if (!record) {
      return {
        bundle: { rows: [] },
        rowErrors: [
          {
            rowIndex: 0,
            message:
              'Expected a JSON array of GitHub issues or an object with an issues array.',
          },
        ],
        unmappedFields: [],
        notes: [],
      }
    }
    if (record.repositoryId && typeof record.repositoryId === 'string') {
      repositoryId = record.repositoryId
    }
    if (Array.isArray(record.issues)) {
      rawIssues = record.issues
    } else {
      return {
        bundle: { rows: [] },
        rowErrors: [
          {
            rowIndex: 0,
            message: 'Expected an issues array in the JSON object.',
          },
        ],
        unmappedFields: [],
        notes: [],
      }
    }
  }

  const rows: ImportRowInput[] = []
  const rowErrors: ImportRowError[] = []
  const unmapped = new Set<string>()
  const unmappedAssigneesSet = new Set<string>()
  const milestonesFound = new Set<string>()
  let prsSkipped = 0

  for (let index = 0; index < rawIssues.length; index++) {
    const raw = asRecord(rawIssues[index])
    if (!raw) {
      rowErrors.push({
        rowIndex: index,
        message: 'Issue row must be an object.',
      })
      continue
    }

    // Skip pull requests
    if (raw.pull_request !== undefined && raw.pull_request !== null) {
      prsSkipped++
      continue
    }

    const title = asString(raw.title).trim()
    if (!title) {
      rowErrors.push({
        rowIndex: index,
        message: 'GitHub issue title is required.',
      })
      continue
    }

    const rawId =
      raw.id !== undefined && raw.id !== null ? String(raw.id) : null
    const number =
      typeof raw.number === 'number' && Number.isInteger(raw.number)
        ? raw.number
        : null
    const htmlUrl = asString(raw.html_url) || asString(raw.url)

    // Check unknown fields
    for (const key of Object.keys(raw)) {
      if (!KNOWN_PATHS.has(key)) unmapped.add(key)
    }

    // Body / Description
    const body = asString(raw.body)

    // State mapping
    const rawState = asString(raw.state).toLowerCase()
    // Closing on GitHub never completes an Issue unless a state mapping is
    // configured; otherwise the default state is kept and the row is flagged.
    let status = 'todo'
    const stateWarnings: string[] = []
    if (options?.workflowStateMapping?.[rawState]) {
      status = options.workflowStateMapping[rawState]
    } else if (rawState === 'closed') {
      stateWarnings.push(
        'Closed on GitHub; no status mapping is configured, so it was imported in the default state.'
      )
    }

    // Labels & Priority extraction
    const labels: string[] = []
    let priority: ImportWorkItem['priority'] = null

    if (Array.isArray(raw.labels)) {
      for (const labelEntry of raw.labels) {
        let labelName = ''
        if (typeof labelEntry === 'string') {
          labelName = labelEntry.trim()
        } else {
          const labelObj = asRecord(labelEntry)
          if (labelObj?.name) labelName = asString(labelObj.name).trim()
        }
        if (!labelName) continue

        // Check for Linear/GitHub style priority labels
        const lowerLabel = labelName.toLowerCase()
        if (lowerLabel.startsWith('priority:')) {
          const p = lowerLabel.slice('priority:'.length).trim()
          priority = normalizePriority(p)
        } else if (['urgent', 'high', 'medium', 'low'].includes(lowerLabel)) {
          priority = normalizePriority(lowerLabel)
        }
        labels.push(labelName)
      }
    }

    // Milestone -> Goal mapping
    let milestoneTitle: string | null = null
    const milestoneObj = asRecord(raw.milestone)
    if (milestoneObj && milestoneObj.title) {
      milestoneTitle = asString(milestoneObj.title).trim()
      if (milestoneTitle) milestonesFound.add(milestoneTitle)
    }

    // Assignees mapping through resolveUserByGitHubId or userMapping
    let assigneeUserId: string | null = null
    const unmappedThisRow: NonNullable<ImportWorkItem['unmappedAssignees']> = []

    const processAssignee = (a: unknown) => {
      const rec = asRecord(a)
      if (!rec) return
      const githubId =
        rec.id !== undefined && rec.id !== null ? String(rec.id) : null
      const login = asString(rec.login)
      if (githubId && options?.userMapping?.[githubId]) {
        if (!assigneeUserId) assigneeUserId = options.userMapping[githubId]
      } else {
        const identifier = login || githubId || 'unknown'
        unmappedThisRow.push({ githubUserId: githubId, login: login || null })
        unmappedAssigneesSet.add(identifier)
      }
    }

    if (raw.assignee) {
      processAssignee(raw.assignee)
    }
    if (Array.isArray(raw.assignees)) {
      for (const a of raw.assignees) processAssignee(a)
    }

    // Comments mapping
    const comments: ImportWorkItem['comments'] = []
    const rawComments = Array.isArray(raw.comments_data)
      ? raw.comments_data
      : Array.isArray(raw.comments)
        ? raw.comments
        : null

    if (rawComments) {
      for (const c of rawComments) {
        const rec = asRecord(c)
        if (!rec) continue
        const cId =
          rec.id !== undefined && rec.id !== null ? String(rec.id) : null
        const cBody = asString(rec.body)
        if (!cId || !cBody) continue
        const uRec = asRecord(rec.user)
        const authorGithubUserId =
          uRec && uRec.id !== undefined && uRec.id !== null
            ? String(uRec.id)
            : null
        const createdAt = rec.created_at
          ? Math.floor(Date.parse(asString(rec.created_at)) / 1000)
          : null
        comments.push({
          githubCommentId: cId,
          body: cBody,
          authorGithubUserId,
          createdAt,
        })
      }
    }

    const workItem: ImportWorkItem = {
      title,
      description: body || null,
      status,
      priority,
      labels: labels.length ? labels : null,
      assigneeUserId,
      externalRef: rawId ? `github:${rawId}` : null,
      githubIssueId: rawId,
      githubIssueNumber: number,
      githubIssueUrl: htmlUrl || null,
      repositoryId,
      milestoneTitle,
      comments: comments.length ? comments : null,
      unmappedAssignees: unmappedThisRow.length ? unmappedThisRow : null,
      warnings: stateWarnings.length ? stateWarnings : null,
    }

    rows.push({
      kind: 'work-item',
      workItem,
    })
  }

  const notes: string[] = []
  if (prsSkipped > 0) {
    notes.push(`Skipped ${prsSkipped} pull request(s).`)
  }
  if (unmappedAssigneesSet.size > 0) {
    notes.push(
      `Unmapped GitHub assignees: ${Array.from(unmappedAssigneesSet).join(', ')}.`
    )
  }
  if (milestonesFound.size > 0) {
    notes.push(
      `Milestones mapped to Goals: ${Array.from(milestonesFound).join(', ')}.`
    )
  }

  return {
    bundle: { rows },
    rowErrors,
    unmappedFields: Array.from(unmapped),
    notes,
  }
}
