import 'server-only'

import { z } from 'zod'

/**
 * Shared BFF shape for comment/post bodies: a Markdown body or rich content,
 * never both. The owning service revalidates the profile and projection;
 * this only rejects malformed payloads at the boundary.
 */
export function commentContentShape(maxBodyChars: number) {
  return {
    body: z.string().trim().min(1).max(maxBodyChars).optional(),
    contentFormat: z.enum(['markdown', 'richdoc']).optional(),
    content: z.unknown().optional(),
  }
}

export type CommentContentShape = {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
}

export function isCommentContent(value: CommentContentShape): boolean {
  if (value.content !== undefined)
    return value.contentFormat === 'richdoc' && value.body === undefined
  if (value.contentFormat === 'richdoc') return false
  return value.body !== undefined
}
