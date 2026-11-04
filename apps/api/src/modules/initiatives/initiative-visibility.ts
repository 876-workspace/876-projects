/**
 * Project read restriction applied before any Initiative rollup.
 *
 * Today no per-Project read restriction exists: Team access content
 * enforcement is still pending (`docs/architecture/projects-team-access.md`,
 * "The rest of the product is still on its legacy policy"), `project_teams`
 * carries Team associations but no read gate, and every caller that can read
 * Projects in a tenant reads all of them. So this returns every id unchanged.
 *
 * It is the single seam where a future restriction must narrow the set. Rollups
 * call it before reading progress, so a restricted Project's name, status and
 * metrics can never reach the counts. The test
 * `initiative-visibility.test.ts` records the current behavior.
 */
export async function visibleProjectIds(
  _tenantId: string,
  projectIds: readonly string[]
): Promise<string[]> {
  return [...projectIds]
}
