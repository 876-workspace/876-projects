/** Compact labels outside the body-first Posts feed. Never persist as a title. */
export function getPostDisplayTitle(input: {
  title?: string | null
  titleGenerated?: boolean
  body: string
}): string {
  if (input.title?.trim() && !input.titleGenerated) return input.title.trim()
  const readable = input.body
    .replace(/@?\[([^\]]+)\]\((?:user:)?[^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return readable.length > 80
    ? readable.slice(0, 79).trimEnd() + '…'
    : readable || 'Post'
}
