const MENTION_TOKEN_PATTERN = /@\[([^\][]+)\]\(user:[^)]+\)/g

/**
 * Display transform for `@[label](user:<userId>)` mention tokens (see
 * `MentionInput`). The token href is inert outside the composer, so render
 * the human part only and let the Markdown renderer handle the rest.
 */
export function stripMentionTokens(markdown: string): string {
  return markdown.replace(MENTION_TOKEN_PATTERN, '@$1')
}
