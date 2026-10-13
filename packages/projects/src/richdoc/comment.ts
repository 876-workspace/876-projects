import { RICHDOC_COMMENT_MAX_BLOCKS, type RichDoc } from './schema'
import {
  validateRichDoc,
  type RichDocIssue,
  type RichDocValidation,
} from './validate'

/**
 * Comment profile: the compact block subset allowed in rich comments.
 * Paragraphs, lists, quotes, code, small callouts, images/files, and
 * Issue/Milestone/Software Entity links stay in; headings, tables, visual
 * planning cards, project records, and executable artifacts stay out.
 */
export const RICHDOC_COMMENT_BLOCK_TYPES = [
  'paragraph',
  'bulleted-list',
  'numbered-list',
  'checklist',
  'quote',
  'code',
  'reference',
  'image',
  'attachment',
  'callout',
] as const
export type RichDocCommentBlockType =
  (typeof RICHDOC_COMMENT_BLOCK_TYPES)[number]

const RICHDOC_COMMENT_BLOCK_TYPE_SET: ReadonlySet<string> = new Set(
  RICHDOC_COMMENT_BLOCK_TYPES
)

export function isCommentRichDocBlockType(
  value: unknown
): value is RichDocCommentBlockType {
  return typeof value === 'string' && RICHDOC_COMMENT_BLOCK_TYPE_SET.has(value)
}

const COMMENT_REFERENCE_TARGETS: ReadonlySet<string> = new Set([
  'issue',
  'milestone',
  'software-entity',
])

/** Full document validation plus the comment-profile restriction. */
export function validateRichDocComment(input: unknown): RichDocValidation {
  const result = validateRichDoc(input)
  if (!result.success) return result
  const doc: RichDoc = result.doc
  const issues: RichDocIssue[] = []
  if (doc.blocks.length > RICHDOC_COMMENT_MAX_BLOCKS) {
    issues.push({
      code: 'richdoc/limit-exceeded',
      message: `Comments allow at most ${RICHDOC_COMMENT_MAX_BLOCKS} blocks.`,
      path: ['blocks'],
    })
  }
  doc.blocks.forEach((block, index) => {
    if (!isCommentRichDocBlockType(block.type)) {
      issues.push({
        code: 'richdoc/comment-block-not-allowed',
        message: `"${block.type}" blocks are not allowed in comments.`,
        path: ['blocks', index, 'type'],
        blockId: block.id,
      })
      return
    }
    if (
      block.type === 'reference' &&
      !COMMENT_REFERENCE_TARGETS.has(block.data.targetType)
    ) {
      issues.push({
        code: 'richdoc/comment-reference-not-allowed',
        message: `"${block.data.targetType}" links are not allowed in comments.`,
        path: ['blocks', index, 'data', 'targetType'],
        blockId: block.id,
      })
    }
  })
  return issues.length > 0 ? { success: false, issues } : result
}
