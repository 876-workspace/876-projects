import { createHash } from 'node:crypto'

export function bindingIdentityKey(
  projectId: string,
  repositoryId: string | null,
  kind: string,
  locator: string,
  symbolName: string | null = null
): string {
  // Existing repository and non-file identities retain their wire-compatible
  // hashes. Local paths have no repository namespace, so Project supplies it.
  const scope =
    repositoryId ??
    (kind === 'path' || kind === 'symbol' ? ['project', projectId] : null)
  return createHash('sha256')
    .update(JSON.stringify([scope, kind, locator, symbolName]))
    .digest('hex')
}
