import { createHash } from 'node:crypto'

export type ScopeBaselineRequirementSnapshot = {
  issueId: string
  title: string
  acceptance: string[]
}

export type ScopeBaselineDeliverableSnapshot = {
  id: string
  name: string
}

export type ScopeBaselineSnapshot = {
  requirements: ScopeBaselineRequirementSnapshot[]
  deliverables: ScopeBaselineDeliverableSnapshot[]
  exclusions: string[]
  assumptions: string[]
  priceReference: {
    quoteId: string | null
  }
}

export type ScopeBaselineSubjectInput = {
  engagementId: string
  sequence: number
  contentHash: string
}

export type ChangeOrderSubjectInput = {
  engagementId: string
  fromBaselineId: string
  title: string
  impact: unknown
  quoteId: string | null
  issueIds: string[]
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

function serializeCanonicalValue(value: unknown): string | undefined {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'bigint') return JSON.stringify(value.toString())
  if (
    value === undefined ||
    typeof value === 'function' ||
    typeof value === 'symbol'
  ) {
    return undefined
  }
  if (
    typeof value === 'object' &&
    'toJSON' in value &&
    typeof (value as { toJSON?: unknown }).toJSON === 'function'
  ) {
    return serializeCanonicalValue(
      (value as { toJSON: () => unknown }).toJSON()
    )
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => serializeCanonicalValue(item) ?? 'null')
    return `[${items.join(',')}]`
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort(compareCodeUnits)
  const entries: string[] = []
  for (const key of keys) {
    const serialized = serializeCanonicalValue(record[key])
    if (serialized !== undefined) {
      entries.push(`${JSON.stringify(key)}:${serialized}`)
    }
  }
  return `{${entries.join(',')}}`
}

/**
 * Deterministic canonical JSON serialization with sorted object keys,
 * `JSON.stringify` undefined-omission semantics, and `BigInt` serialized as a string.
 */
export function canonicalJson(value: unknown): string {
  return serializeCanonicalValue(value) ?? 'null'
}

/**
 * Lowercase hexadecimal SHA-256 digest of a UTF-8 string.
 */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex')
}

/**
 * Lowercase hexadecimal SHA-256 digest of raw binary bytes.
 */
export function sha256BytesHex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function normalizeHashTimestamp(
  value: bigint | number | string | null,
): string | null {
  if (value === null) {
    return null
  }
  return typeof value === 'bigint' ? value.toString() : String(value)
}

export type AgreementSubjectInput = {
  id: string
  number: number
  billingCustomerId: string
  engagementId: string | null
  parentAgreementId: string | null
  type: string
  title: string
  effectiveAt: bigint | number | string | null
  expiresAt: bigint | number | string | null
  draftDocId: string | null
  executedFileId: string | null
  executedHash: string | null
}

/**
 * Deterministic SHA-256 subject hash for an Agreement Approval record (D08).
 */
export function hashAgreementSubject(input: AgreementSubjectInput): string {
  return sha256Hex(
    canonicalJson({
      id: input.id,
      number: input.number,
      billingCustomerId: input.billingCustomerId,
      engagementId: input.engagementId,
      parentAgreementId: input.parentAgreementId,
      type: input.type,
      title: input.title,
      effectiveAt: normalizeHashTimestamp(input.effectiveAt),
      expiresAt: normalizeHashTimestamp(input.expiresAt),
      draftDocId: input.draftDocId,
      executedFileId: input.executedFileId,
      executedHash: input.executedHash,
    }),
  )
}

export type DeliverableSubjectInput = {
  id: string
  engagementId: string
  projectId: string
  goalId: string | null
  releaseId: string | null
  name: string
  description: string
  targetAt: bigint | number | string | null
  previewUrl: string | null
  releaseIssueIdentifiers?: readonly string[]
}

/**
 * Deterministic SHA-256 subject hash for a Deliverable Acceptance Approval record (D08, D14).
 */
export function hashDeliverableSubject(input: DeliverableSubjectInput): string {
  const releaseIssueIdentifiers = [
    ...new Set(input.releaseIssueIdentifiers ?? []),
  ].sort(compareCodeUnits)

  return sha256Hex(
    canonicalJson({
      id: input.id,
      engagementId: input.engagementId,
      projectId: input.projectId,
      goalId: input.goalId,
      releaseId: input.releaseId,
      name: input.name,
      description: input.description,
      targetAt: normalizeHashTimestamp(input.targetAt),
      previewUrl: input.previewUrl,
      releaseIssueIdentifiers,
    }),
  )
}

export function hashScopeBaselineSnapshot(
  snapshot: ScopeBaselineSnapshot
): string {
  return sha256Hex(
    canonicalJson({
      requirements: snapshot.requirements.map((req) => ({
        issueId: req.issueId,
        title: req.title,
        acceptance: [...req.acceptance],
      })),
      deliverables: snapshot.deliverables.map((del) => ({
        id: del.id,
        name: del.name,
      })),
      exclusions: [...snapshot.exclusions],
      assumptions: [...snapshot.assumptions],
      priceReference: {
        quoteId: snapshot.priceReference.quoteId,
      },
    })
  )
}

export function hashScopeBaselineSubject(
  input: ScopeBaselineSubjectInput
): string {
  return sha256Hex(
    canonicalJson({
      engagementId: input.engagementId,
      sequence: input.sequence,
      contentHash: input.contentHash,
    })
  )
}

export function hashChangeOrderSubject(input: ChangeOrderSubjectInput): string {
  return sha256Hex(
    canonicalJson({
      engagementId: input.engagementId,
      fromBaselineId: input.fromBaselineId,
      title: input.title,
      impact: input.impact,
      quoteId: input.quoteId,
      issueIds: [...input.issueIds].sort(compareCodeUnits),
    })
  )
}

export type HandoverChecklistItemSubjectInput = {
  id: string
  category: string
  title: string
  status: string
  required: boolean
  vaultPointer?: string | null
  documentationUrl?: string | null
  projectsDocId?: string | null
  storageFileId?: string | null
  notes?: string | null
  completedByUserId?: string | null
  completedAt?: bigint | number | string | null
}

export type HandoverSubjectInput = {
  engagementId: string
  items: readonly HandoverChecklistItemSubjectInput[]
}

/**
 * Deterministic SHA-256 subject hash for an Engagement Handover Approval record (D08).
 */
export function hashHandoverSubject(input: HandoverSubjectInput): string {
  const sortedItems = [...input.items]
    .sort(
      (a, b) =>
        compareCodeUnits(a.category, b.category) ||
        compareCodeUnits(a.id, b.id)
    )
    .map((item) => ({
      id: item.id,
      category: item.category,
      title: item.title,
      status: item.status,
      required: item.required,
      vaultPointer: item.vaultPointer ?? null,
      documentationUrl: item.documentationUrl ?? null,
      projectsDocId: item.projectsDocId ?? null,
      storageFileId: item.storageFileId ?? null,
      notes: item.notes ?? null,
      completedByUserId: item.completedByUserId ?? null,
      completedAt: normalizeHashTimestamp(item.completedAt ?? null),
    }))

  return sha256Hex(
    canonicalJson({
      engagementId: input.engagementId,
      items: sortedItems,
    })
  )
}
