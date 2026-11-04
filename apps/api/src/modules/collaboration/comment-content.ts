import {
  exportMarkdown,
  migrateRichDoc,
  RichDocError,
  richDocMentionedUserIds,
  validateRichDoc,
  validateRichDocComment,
  type RichDoc,
} from '@876/projects/richdoc'
import { getError, type ProjectsError } from '../../http/errors.js'
import { parseMentionedUserIds } from './mentions.js'

export type CommentContentInput = {
  body?: string
  content?: unknown
  contentFormat?: string
  /** Maximum stored body length; rich projections must fit the Markdown bound. */
  maxBodyChars?: number
}

export type ResolvedCommentContent =
  | { format: 'markdown'; body: string }
  | { format: 'richdoc'; body: string; doc: RichDoc }

/**
 * Resolve caller-supplied comment content into a storable body. Markdown
 * stays Markdown; RichDoc JSON is validated against the constrained comment
 * profile, deterministically migrated, and projected to a service-generated
 * Markdown body. A caller-supplied body is never trusted alongside rich JSON.
 */
export function resolveCommentContent(
  input: CommentContentInput
):
  | { data: ResolvedCommentContent; error: null }
  | { data: null; error: ProjectsError } {
  const format = input.contentFormat ?? 'markdown'
  if (format !== 'markdown' && format !== 'richdoc') {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'contentFormat',
        description: 'Content format must be "markdown" or "richdoc".',
      }),
    }
  }
  if (format === 'markdown') {
    if (input.content !== undefined) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'content',
          description: 'Rich content requires contentFormat "richdoc".',
        }),
      }
    }
    return { data: { format, body: input.body ?? '' }, error: null }
  }
  if (input.content === undefined) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: 'contentFormat "richdoc" requires rich content.',
      }),
    }
  }
  if (input.body !== undefined) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description:
          'Provide rich content or a Markdown body, not both. The Markdown body is generated from the rich document.',
      }),
    }
  }
  const validated = validateRichDocComment(input.content)
  if (!validated.success) {
    const envelope = validateRichDoc(input.content)
    if (
      envelope.success &&
      envelope.doc.blocks.some((block) => block.type === 'exhibit')
    ) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'content',
          description: 'Exhibits are only allowed in plans.',
        }),
      }
    }
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: `Invalid rich comment: ${validated.issues[0]?.message ?? validated.issues[0]?.code ?? 'unknown'}.`,
      }),
    }
  }
  let migrated: RichDoc
  try {
    migrated = migrateRichDoc(validated.doc)
  } catch (error) {
    if (!(error instanceof RichDocError)) throw error
    const issue = error.issues[0]
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: `Unsupported rich comment: ${issue?.message ?? issue?.code ?? 'unknown'}.`,
      }),
    }
  }
  const exported = exportMarkdown(migrated)
  if (
    input.maxBodyChars !== undefined &&
    exported.markdown.length > input.maxBodyChars
  ) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: `Rich comments project to at most ${input.maxBodyChars} characters of Markdown.`,
      }),
    }
  }
  return {
    data: { format, body: exported.markdown, doc: migrated },
    error: null,
  }
}

/**
 * Derive mentioned user ids from resolved content: validated inline nodes
 * for rich comments, portable `@[label](user:id)` tokens for Markdown.
 * Caller identity is always excluded; results are deduplicated.
 */
export function commentMentionedUserIds(
  resolved: ResolvedCommentContent,
  authorUserId?: string | null
): string[] {
  if (resolved.format === 'richdoc')
    return richDocMentionedUserIds(resolved.doc, authorUserId ?? null)
  return parseMentionedUserIds(resolved.body, {
    selfUserId: authorUserId ?? null,
  })
}

export type StoredCommentContent = {
  contentFormat: string | null
  body: string
  contentJson: unknown
}

/**
 * Derive mentions from a stored row for edit reconciliation. A stored rich
 * payload that no longer validates falls back to its projected body so a
 * corrupt snapshot can never hide or duplicate notifications.
 */
export function storedCommentMentionedUserIds(
  row: StoredCommentContent,
  authorUserId?: string | null
): string[] {
  if (row.contentFormat === 'richdoc' && row.contentJson != null) {
    const validated = validateRichDoc(row.contentJson)
    if (validated.success)
      return richDocMentionedUserIds(validated.doc, authorUserId ?? null)
  }
  return parseMentionedUserIds(row.body, { selfUserId: authorUserId ?? null })
}
