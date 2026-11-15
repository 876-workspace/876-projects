import {
  findAdoptionUpgradeNotes as findNotes,
  type AdoptionUpgradeNoteItem,
} from './release-intelligence.repository.js'

export type { AdoptionUpgradeNoteItem }

/** Upgrade notes an Issue's adoption work must read before it starts. */
export function findAdoptionUpgradeNotes(
  tenantId: string,
  issueId: string,
  issueReleaseId: string | null
): Promise<AdoptionUpgradeNoteItem[]> {
  return findNotes(tenantId, issueId, issueReleaseId)
}
