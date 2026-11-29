/**
 * Branch names for Issues. The server and the web app both import this module,
 * so a copied branch name and a created branch name can never diverge.
 */

export const DEFAULT_BRANCH_FORMAT = '{identifier}-{slug}'
export const MAX_BRANCH_FORMAT_LENGTH = 100
export const MAX_BRANCH_SLUG_LENGTH = 40
const MAX_BRANCH_LENGTH = 200

const TOKEN = /\{([a-z]+)\}/g
const LITERAL = /^[A-Za-z0-9/_.-]*$/

export type BranchFormatValidation =
  { valid: true } | { valid: false; reason: string }

/** A template needs `{identifier}` once, may use `{slug}` once, and only safe ref characters. */
export function validateBranchFormat(template: string): BranchFormatValidation {
  if (template.length === 0 || template.length > MAX_BRANCH_FORMAT_LENGTH)
    return { valid: false, reason: 'length' }
  const tokens = [...template.matchAll(TOKEN)].map((match) => match[1])
  if (tokens.some((token) => token !== 'identifier' && token !== 'slug'))
    return { valid: false, reason: 'unknown-token' }
  if (tokens.filter((token) => token === 'identifier').length !== 1)
    return { valid: false, reason: 'identifier-required' }
  if (tokens.filter((token) => token === 'slug').length > 1)
    return { valid: false, reason: 'duplicate-token' }
  const literal = template.replace(TOKEN, '')
  if (!LITERAL.test(literal)) return { valid: false, reason: 'characters' }
  if (
    /(^|\/)\.|\.\.|\/\/|\.lock(\/|$)|^\/|\/$|\.$/.test(
      template.replace(TOKEN, 'x')
    )
  )
    return { valid: false, reason: 'ref-format' }
  return { valid: true }
}

export function branchSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_BRANCH_SLUG_LENGTH)
    .replace(/-+$/g, '')
}

/** Invalid templates fall back to the default so a bad stored value never blocks branch names. */
export function formatBranchName(input: {
  identifier: string
  title: string
  template?: string | null
}): string {
  const template =
    input.template && validateBranchFormat(input.template).valid
      ? input.template
      : DEFAULT_BRANCH_FORMAT
  const identifier = input.identifier.trim().toLowerCase()
  const slug = branchSlug(input.title)
  const name = template
    .replace('{identifier}', identifier)
    .replace('{slug}', slug)
    // An empty slug leaves a dangling separator before or after it.
    .replace(/[-_./]{2,}/g, (run) => run[0] ?? '')
    .replace(/[-_.]+$/g, '')
  return name.slice(0, MAX_BRANCH_LENGTH)
}
