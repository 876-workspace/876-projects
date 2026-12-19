import type { RexVersion } from './rex-client.js'

export function supportedRex(version: RexVersion): boolean {
  return /^1\.0\.\d+$/.test(version.rex_version) && version.api_revision === 31
}
