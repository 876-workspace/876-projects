/**
 * The rich-document schema version of stored content, read from the document
 * itself (`contentJson.version`); null for markdown content.
 */
export function richContentVersion(contentJson: unknown): number | null {
  if (typeof contentJson !== 'object' || contentJson === null) return null
  const version = (contentJson as { version?: unknown }).version
  return typeof version === 'number' ? version : null
}
