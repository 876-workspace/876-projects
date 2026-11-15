/**
 * Latest shared-rules (standards) check recorded for a unit's repository.
 *
 * TODO(guidance): Phase 15 adds the standards-check Verification kind and its
 * lookup. Until then no check exists, so this reports none and an organization
 * that turns `releases.requireStandardsCheck` on cannot publish.
 */
export async function latestStandardsCheck(
  _tenantId: string,
  _repositoryId: string | null
): Promise<{ clean: boolean } | null> {
  return null
}
