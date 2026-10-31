import { formatBranchName } from '@876/projects/branch-name'

/**
 * A branch suggestion from the shared formatter. Prefer the `branchName` the
 * Issue API returns, which honors the project's configured format; this
 * default-format fallback exists only for views without that field.
 */
export function issueBranchName(
  identifier: string,
  title: string,
  template?: string | null
): string {
  return formatBranchName({ identifier, title, template })
}
