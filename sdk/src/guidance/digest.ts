import { createHash } from 'node:crypto'
import type { GuidanceRevisionInput } from '../types/guidance.js'

export function guidanceBodyDigest(body: string): string {
  return `sha256:${createHash('sha256').update(body, 'utf8').digest('hex')}`
}

// The revision fingerprint includes targeting and card edits; the body digest stays transport-compatible.
export function guidanceRevisionFingerprint(
  input: GuidanceRevisionInput
): string {
  // Empty tools/errorCodes are omitted so revisions that predate them keep their fingerprint.
  const { tools, errorCodes, ...applicability } = input.applicability
  return guidanceBodyDigest(
    JSON.stringify([
      input.bodyMarkdown,
      input.card,
      {
        ...applicability,
        ...(tools.length > 0 ? { tools } : {}),
        ...(errorCodes.length > 0 ? { errorCodes } : {}),
      },
      input.enforcement,
    ])
  )
}
