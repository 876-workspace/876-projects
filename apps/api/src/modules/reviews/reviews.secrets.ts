import { hasSecretShape } from '@876/projects/secret-shapes'
import { getError } from '../../http/errors.js'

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
  return hasOpaqueToken(text) || hasSecretShape(text)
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
