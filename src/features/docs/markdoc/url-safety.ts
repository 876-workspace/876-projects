// URL scheme allowlist (matching sdk/src/docs-markdoc/validate.ts).
// Kept dependency-free so client components (such as MarkdocLink / MarkdocImage)
// do not pull the Markdoc parser, validator, or tag registry into browser bundles.

const ALLOWED_LINK_SCHEMES = new Set(['https', 'http', 'mailto'])
const ALLOWED_IMAGE_SCHEMES = new Set(['https', 'http'])

function normalizeUrlForSchemeCheck(raw: string): string {
  return raw
    .replace(/%(?:0[0-9a-f]|1[0-9a-f]|7f)/gi, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
}

function isAllowedUrl(
  url: unknown,
  allowedSchemes: ReadonlySet<string>
): url is string {
  if (typeof url !== 'string') return false
  const normalized = normalizeUrlForSchemeCheck(url)
  if (normalized === '') return false
  // Disallow protocol-relative URLs (//host/...) and backslash variants.
  if (normalized.startsWith('//') || normalized.startsWith('\\\\')) return false

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(normalized)
  if (schemeMatch) {
    return allowedSchemes.has(schemeMatch[1]!.toLowerCase())
  }
  // Relative URL: must not contain a colon before the first '/', '?', or '#'.
  const firstDelimiter = normalized.search(/[/?#]/)
  const firstSegment =
    firstDelimiter === -1 ? normalized : normalized.slice(0, firstDelimiter)
  return !firstSegment.includes(':')
}

/**
 * Allows `https:`, `http:`, `mailto:`, and relative URLs; rejects
 * `javascript:`, `data:`, `vbscript:`, `file:`, etc.
 */
export function isAllowedMarkdocHref(url: unknown): url is string {
  return isAllowedUrl(url, ALLOWED_LINK_SCHEMES)
}

/**
 * Allows `https:`, `http:`, and relative URLs for images; rejects `data:`,
 * `javascript:`, `vbscript:`, `mailto:`, etc.
 */
export function isAllowedMarkdocImageSrc(url: unknown): url is string {
  return isAllowedUrl(url, ALLOWED_IMAGE_SCHEMES)
}
