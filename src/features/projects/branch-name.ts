/** A stable branch suggestion that can be reused by other issue surfaces. */
export function issueBranchName(identifier: string, title: string): string {
  const prefix = identifier.trim().toLowerCase()
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return slug ? `${prefix}-${slug}` : prefix
}
