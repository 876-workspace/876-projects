import { createHash } from 'node:crypto'
import type { GuidanceRevisionInput } from '../types/guidance.js'

export function guidanceBodyDigest(body: string): string {
  return `sha256:${createHash('sha256').update(body, 'utf8').digest('hex')}`
}

// The revision fingerprint includes targeting and card edits; the body digest stays transport-compatible.
export function guidanceRevisionFingerprint(
  input: GuidanceRevisionInput
): string {
  return guidanceBodyDigest(
    JSON.stringify([
      input.bodyMarkdown,
      input.card,
      input.applicability,
      input.enforcement,
    ])
  )
}
