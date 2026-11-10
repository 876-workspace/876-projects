import { createHash } from 'node:crypto'
import { matchesGuidancePath } from '@876/projects/guidance'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  readMachineScanFacts,
  resolveEnabledTenant,
  type ServiceResult,
} from '../delivery/index.js'
import type { FindingEvidence } from '@876/projects/reviews'
import * as repository from './reviews.repository.js'

export type MachineScanResult = {
  created: number
  skipped: number
  reviewId: string | null
}

type MachineFinding = {
  key: string
  title: string
  description: string
  category: string
  severity: string
  evidence: FindingEvidence[]
}

const KEY_PREFIX = 'machine-key:'
const MAX_PATHS = 20
const MACHINE_SUMMARY =
  'Machine scan of recorded facts. Findings are possible defects until a reviewer confirms or dismisses them.'

function verificationFinding(v: {
  id: string
  name: string
  kind: string
  summary: string
}): MachineFinding {
  const lint = v.kind === 'lint'
  return {
    key: `verification:${v.id}`,
    title: `${v.name} failed`,
    description: v.summary,
    category: lint ? 'maintainability' : 'incorrect-implementation',
    severity: lint ? 'minor' : 'major',
    evidence: [{ kind: 'verification', id: v.id }],
  }
}

function scopeFinding(paths: string[]): MachineFinding {
  const sorted = [...paths].sort()
  const hash = createHash('sha256').update(sorted.join('\n')).digest('hex')
  const evidence: FindingEvidence[] = sorted
    .slice(0, MAX_PATHS)
    .map((path) => ({ kind: 'file', path }))
  if (sorted.length > MAX_PATHS) {
    evidence.push({
      kind: 'note',
      text: `and ${sorted.length - MAX_PATHS} more`,
    })
  }
  return {
    key: `scope:${hash}`,
    title: "Changed outside the Brief's scope",
    description: '',
    category: 'scope-violation',
    severity: 'major',
    evidence,
  }
}

/**
 * Deterministic scan of recorded facts. Calls no model and delegates nothing;
 * findings are possible defects until a reviewer decides.
 */
export async function runMachineScan(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<MachineScanResult>> {
  const facts = await readMachineScanFacts(organizationId, executionId)
  if (facts.error !== null) return facts
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const candidates: MachineFinding[] = facts.data.verifications
    .filter((v) => v.status === 'failed')
    .map(verificationFinding)

  const { scopePaths, forbiddenPaths, changedPaths } = facts.data
  const outside = [...new Set(changedPaths)].filter(
    (path) =>
      (scopePaths.length > 0 && !matchesGuidancePath(scopePaths, [path])) ||
      (forbiddenPaths.length > 0 && matchesGuidancePath(forbiddenPaths, [path]))
  )
  if (outside.length > 0) candidates.push(scopeFinding(outside))

  const existing = new Set<string>()
  for (const review of await repository.listReviewsForExecution(
    tenantId,
    executionId
  )) {
    if (review.provenance !== 'machine') continue
    const stored = await repository.retrieveReviewBySourceRef(
      tenantId,
      review.sourceRef ?? ''
    )
    for (const finding of stored?.findings ?? []) {
      for (const item of (finding.evidence as FindingEvidence[]) ?? []) {
        if (item.kind === 'note' && item.text.startsWith(KEY_PREFIX)) {
          existing.add(item.text.slice(KEY_PREFIX.length))
        }
      }
    }
  }

  const fresh = candidates.filter((c) => !existing.has(c.key))
  const skipped = candidates.length - fresh.length
  if (fresh.length === 0) {
    return { data: { created: 0, skipped, reviewId: null }, error: null }
  }

  const nowSec = nowUnixSeconds()
  const reviewId = generateId('executionReview')
  const created = await repository.createReviewWithFindings(
    {
      id: reviewId,
      tenantId,
      executionId,
      sourceReportId: null,
      reviewerUserId: null,
      reviewerExecutionId: null,
      verdict: 'inconclusive',
      summaryMarkdown: MACHINE_SUMMARY,
      reviewedRevision: null,
      reviewedCriteria: [],
      verificationIds: [],
      briefContentHash: null,
      provenance: 'machine',
      sourceRef: `machine:${executionId}:${fresh[0].key}`,
      createdAt: nowSec,
    },
    fresh.map((f, position) => ({
      id: generateId('reviewFinding'),
      tenantId,
      reviewId,
      executionId,
      briefId: facts.data.briefId,
      position,
      title: f.title,
      descriptionMarkdown: f.description,
      category: f.category,
      severity: f.severity,
      status: 'open',
      cause: 'unknown',
      attribution: 'unknown',
      evidence: [
        ...f.evidence,
        { kind: 'note', text: `${KEY_PREFIX}${f.key}` },
      ],
      criterionId: null,
      provenance: 'machine',
      escaped: false,
      linkedIssueId: null,
      dismissReason: null,
      createdAt: nowSec,
      updatedAt: nowSec,
    }))
  )
  return {
    data: { created: created.findings.length, skipped, reviewId },
    error: null,
  }
}
