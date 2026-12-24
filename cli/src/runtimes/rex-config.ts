import type { RexVersion } from './rex-client.js'

/**
 * The one Rex API revision this CLI speaks (D11). Rex 1.0.x reports
 * revision 31. The terminal output stream uses Rex's control and data
 * WebSocket protocol, because neither the Rex CLI nor `rex events` carries
 * terminal bytes; that protocol is pinned here with the rest of the client.
 */
export const REX_API_REVISION = 31

export function supportedRex(version: RexVersion): boolean {
  return (
    /^1\.0\.\d+$/.test(version.rex_version) &&
    version.api_revision === REX_API_REVISION
  )
}

export function unsupportedRexMessage(version: RexVersion): string {
  return `Rex ${version.rex_version} (API revision ${version.api_revision}) is not supported; this CLI supports Rex 1.0.x with API revision ${REX_API_REVISION}.`
}
