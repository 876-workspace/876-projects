import { getError } from '../../http/errors.js'

const SECRET_PATTERNS: RegExp[] = [
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@[^\s]*/gi,
  /\bhttps?:\/\/[^\s]*[?&](?:token|key|secret|sig|signature|password|auth|access_token)=[^\s]*/gi,
  /\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b[\w.-]*(?:secret|token|password|passwd|api[_-]?key|credential|authorization)[\w.-]*\s*[:=]\s*\S+/gi,
]

// Long opaque tokens are secrets, but commit SHAs, content hashes and file
// paths are routine in reviews and must not be refused.
const OPAQUE_TOKEN = /[A-Za-z0-9+_-]{40,}={0,2}/g
const HEX_DIGEST = /^[0-9a-f]{40,128}$/i

function hasOpaqueToken(text: string): boolean {
  for (const match of text.matchAll(OPAQUE_TOKEN)) {
    const token = match[0]
    if (HEX_DIGEST.test(token)) continue
    // Identifiers such as long_snake_case_names have no digits.
    if (!/\d/.test(token) || !/[A-Za-z]/.test(token)) continue
    return true
  }
  return false
}

export function hasSecret(text: string | null | undefined): boolean {
  if (!text) return false
  if (hasOpaqueToken(text)) return true
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0
    if (pattern.test(text)) {
      return true
    }
  }
  return false
}

/** The invalid-request error for a field that holds sensitive data. */
export function secretFieldError(field: string) {
  const reason = `${field} contains sensitive data`
  return getError('projects/invalid-request', {
    message: `The request could not be processed: ${reason}`,
    reason,
    description: reason,
  })
}
