import type {
  ExternalTrackingReference,
  GitHubPrReferenceInput,
} from './types/external-work-item.js'
export * from './types/external-work-item.js'

export function delimitUntrustedExternal(text: string): string {
  return `<<<untrusted-external>>>\n${text}\n<<<end-untrusted-external>>>`
}

export function formatExternalTracking(
  items: readonly ExternalTrackingReference[]
): string {
  if (!items.length) return ''
  return `## External tracking\n\n${items.map((item) => `- ${item.provider}: ${item.repository}#${item.number}${item.type ? ` — ${item.type}` : ''} — ${item.state}\n  ${item.url}`).join('\n')}\n\nUse Fixes only for a fully resolving PR targeting the default branch; partial PRs use Refs.`
}
export function formatGitHubPrReferences(
  items: readonly ExternalTrackingReference[],
  input: GitHubPrReferenceInput
): string {
  const verb =
    input.complete && input.baseBranch === input.defaultBranch
      ? 'Fixes'
      : 'Refs'
  return [
    ...new Set(
      items
        .filter(
          (item) =>
            item.provider === 'github' &&
            item.repository !== null &&
            item.number !== null
        )
        .map(
          (item) =>
            `${verb} ${item.repository === input.targetRepository ? '' : item.repository}#${item.number}`
        )
    ),
  ].join('\n')
}
