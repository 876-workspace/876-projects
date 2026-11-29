export const RUN_TEMP_KINDS = [
  'deploy',
  'prepare-at',
  'pack',
  'changesets',
] as const

export type RunTempKind = (typeof RUN_TEMP_KINDS)[number]

const SAFE_SCOPE_ID = /^[A-Za-z0-9_]{4,128}$/

/**
 * Returns the `mkdtempSync` prefix for a CLI temp directory. When running
 * inside an 876 Run (`PROJECTS_RUN_ID` or `PROJECTS_EXECUTION_ID` in env),
 * embeds that identifier as `eight76-<kind>-<id>-` so `eight76 run finalize`
 * matches and cleans up only temp paths created for that exact Run.
 */
export function runScopedTempPrefix(
  kind: RunTempKind,
  env: Record<string, string | undefined> = process.env
): string {
  const scopeId =
    env.PROJECTS_RUN_ID?.trim() || env.PROJECTS_EXECUTION_ID?.trim() || ''
  if (scopeId && SAFE_SCOPE_ID.test(scopeId)) {
    return `eight76-${kind}-${scopeId}-`
  }
  return `eight76-${kind}-`
}
