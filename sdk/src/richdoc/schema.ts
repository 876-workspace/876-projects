import { z } from 'zod'

import { richDocBlockIdSchema } from './ids.js'
import { richDocLinkUrlSchema, richDocMediaUrlSchema } from './urls.js'

/**
 * Portable rich-document contract (`876.richdoc`). Renderer-independent:
 * this module imports zod only, never React, editor packages or runtimes.
 *
 * Canonical entry points are `validateRichDoc`, `parseRichDoc` and
 * `migrateRichDoc` in validate.ts/migrate.ts. The raw schemas below enforce
 * structure plus block-local invariants; document-wide invariants (unique
 * IDs, nesting depth, document totals) run in `validateRichDoc`.
 */

export const RICHDOC_SCHEMA = '876.richdoc' as const
export const RICHDOC_VERSION = 1 as const
export const RICHDOC_SUPPORTED_VERSIONS = [1] as const

export const RICHDOC_MAX_BLOCKS = 1000
export const RICHDOC_MAX_LIST_DEPTH = 6
export const RICHDOC_MAX_LIST_ITEMS = 1000
export const RICHDOC_MAX_INLINE_NODES = 500
export const RICHDOC_MAX_TEXT_RUN = 20000
export const RICHDOC_MAX_DOCUMENT_CHARS = 200000
// 512 KiB: ASCII-heavy documents hit the char bound first, multibyte-heavy
// documents hit this one. Both bounds are independently reachable.
export const RICHDOC_MAX_DOCUMENT_BYTES = 524288
export const RICHDOC_MAX_TABLE_ROWS = 100
export const RICHDOC_MAX_TABLE_COLUMNS = 20
export const RICHDOC_MAX_CODE_CHARS = 50000
export const RICHDOC_MAX_MERMAID_CHARS = 20000
export const RICHDOC_COMMENT_MAX_BLOCKS = 50

// Inline model: 876-owned nodes and marks, never executable HTML.

export const richDocMarkSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('bold') }),
  z.strictObject({ type: z.literal('italic') }),
  z.strictObject({ type: z.literal('strike') }),
  z.strictObject({ type: z.literal('code') }),
  z.strictObject({ type: z.literal('link'), href: richDocLinkUrlSchema }),
])
export type RichDocMark = z.infer<typeof richDocMarkSchema>

export const richDocTextNodeSchema = z
  .strictObject({
    type: z.literal('text'),
    text: z.string().max(RICHDOC_MAX_TEXT_RUN),
    marks: z.array(richDocMarkSchema).max(8).optional(),
  })
  .superRefine((node, ctx) => {
    const seen = new Set<string>()
    for (const mark of node.marks ?? []) {
      if (seen.has(mark.type)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate "${mark.type}" mark.`,
          params: { code: 'richdoc/duplicate-mark' },
        })
      }
      seen.add(mark.type)
    }
  })
export type RichDocTextNode = z.infer<typeof richDocTextNodeSchema>

export const richDocMentionNodeSchema = z.strictObject({
  type: z.literal('mention'),
  userId: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(100),
})
export type RichDocMentionNode = z.infer<typeof richDocMentionNodeSchema>

export const richDocInlineNodeSchema = z.discriminatedUnion('type', [
  richDocTextNodeSchema,
  richDocMentionNodeSchema,
])
export type RichDocInlineNode = z.infer<typeof richDocInlineNodeSchema>

export const richDocRichTextSchema = z
  .array(richDocInlineNodeSchema)
  .max(RICHDOC_MAX_INLINE_NODES)
export type RichDocRichText = z.infer<typeof richDocRichTextSchema>

// Block envelope: stable unique ID, validated type payload, optional attrs.

export const richDocAlignmentSchema = z.enum(['left', 'center', 'right'])
export type RichDocAlignment = z.infer<typeof richDocAlignmentSchema>

export const richDocBlockAttrsSchema = z.strictObject({
  collapsed: z.boolean().optional(),
  alignment: richDocAlignmentSchema.optional(),
})
export type RichDocBlockAttrs = z.infer<typeof richDocBlockAttrsSchema>

function richDocBlock<TType extends string, TData extends z.ZodTypeAny>(
  type: TType,
  data: TData
) {
  return z.strictObject({
    id: richDocBlockIdSchema,
    type: z.literal(type),
    data,
    attrs: richDocBlockAttrsSchema.optional(),
  })
}

// Writing blocks.

export const richDocParagraphDataSchema = z.strictObject({
  content: richDocRichTextSchema,
})
export type RichDocParagraphData = z.infer<typeof richDocParagraphDataSchema>
export const richDocParagraphBlockSchema = richDocBlock(
  'paragraph',
  richDocParagraphDataSchema
)

export const richDocHeadingDataSchema = z.strictObject({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  content: richDocRichTextSchema,
})
export type RichDocHeadingData = z.infer<typeof richDocHeadingDataSchema>
export const richDocHeadingBlockSchema = richDocBlock(
  'heading',
  richDocHeadingDataSchema
)

export interface RichDocBulletItem {
  id: string
  content: RichDocRichText
  children: RichDocBulletItem[]
}

export const richDocBulletItemSchema: z.ZodType<RichDocBulletItem> =
  z.strictObject({
    id: richDocBlockIdSchema,
    content: richDocRichTextSchema,
    children: z
      .array(z.lazy(() => richDocBulletItemSchema))
      .max(RICHDOC_MAX_LIST_ITEMS),
  })

export interface RichDocChecklistItem {
  id: string
  content: RichDocRichText
  checked: boolean
  children: RichDocChecklistItem[]
}

export const richDocChecklistItemSchema: z.ZodType<RichDocChecklistItem> =
  z.strictObject({
    id: richDocBlockIdSchema,
    content: richDocRichTextSchema,
    checked: z.boolean(),
    children: z
      .array(z.lazy(() => richDocChecklistItemSchema))
      .max(RICHDOC_MAX_LIST_ITEMS),
  })

export const richDocBulletedListDataSchema = z.strictObject({
  items: z.array(richDocBulletItemSchema).min(1).max(RICHDOC_MAX_LIST_ITEMS),
})
export type RichDocBulletedListData = z.infer<
  typeof richDocBulletedListDataSchema
>
export const richDocBulletedListBlockSchema = richDocBlock(
  'bulleted-list',
  richDocBulletedListDataSchema
)

export const richDocNumberedListDataSchema = z.strictObject({
  items: z.array(richDocBulletItemSchema).min(1).max(RICHDOC_MAX_LIST_ITEMS),
  start: z.number().int().min(1).max(9999).optional(),
})
export type RichDocNumberedListData = z.infer<
  typeof richDocNumberedListDataSchema
>
export const richDocNumberedListBlockSchema = richDocBlock(
  'numbered-list',
  richDocNumberedListDataSchema
)

export const richDocChecklistDataSchema = z.strictObject({
  items: z.array(richDocChecklistItemSchema).min(1).max(RICHDOC_MAX_LIST_ITEMS),
})
export type RichDocChecklistData = z.infer<typeof richDocChecklistDataSchema>
export const richDocChecklistBlockSchema = richDocBlock(
  'checklist',
  richDocChecklistDataSchema
)

export const richDocQuoteDataSchema = z.strictObject({
  content: richDocRichTextSchema,
  attribution: z.string().trim().min(1).max(300).optional(),
})
export type RichDocQuoteData = z.infer<typeof richDocQuoteDataSchema>
export const richDocQuoteBlockSchema = richDocBlock(
  'quote',
  richDocQuoteDataSchema
)

export const richDocDividerDataSchema = z.strictObject({})
export type RichDocDividerData = z.infer<typeof richDocDividerDataSchema>
export const richDocDividerBlockSchema = richDocBlock(
  'divider',
  richDocDividerDataSchema
)

export const richDocCalloutDataSchema = z.strictObject({
  tone: z.enum(['info', 'success', 'warning', 'danger', 'neutral']),
  title: richDocRichTextSchema.optional(),
  content: richDocRichTextSchema,
})
export type RichDocCalloutData = z.infer<typeof richDocCalloutDataSchema>
export const richDocCalloutBlockSchema = richDocBlock(
  'callout',
  richDocCalloutDataSchema
)

const richDocCodeLanguageSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9+#_.-]+$/, {
    message: 'Language tags use letters, digits and + # _ . -.',
  })

export const richDocCodeDataSchema = z.strictObject({
  language: richDocCodeLanguageSchema.optional(),
  source: z.string().max(RICHDOC_MAX_CODE_CHARS),
  filename: z.string().trim().min(1).max(255).optional(),
})
export type RichDocCodeData = z.infer<typeof richDocCodeDataSchema>
export const richDocCodeBlockSchema = richDocBlock(
  'code',
  richDocCodeDataSchema
)

export const richDocTableDataSchema = z
  .strictObject({
    columns: z
      .array(
        z.strictObject({
          header: richDocRichTextSchema,
          align: richDocAlignmentSchema.optional(),
        })
      )
      .min(1)
      .max(RICHDOC_MAX_TABLE_COLUMNS),
    rows: z
      .array(
        z.strictObject({
          cells: z.array(richDocRichTextSchema).max(RICHDOC_MAX_TABLE_COLUMNS),
        })
      )
      .max(RICHDOC_MAX_TABLE_ROWS),
    caption: richDocRichTextSchema.optional(),
  })
  .superRefine((data, ctx) => {
    data.rows.forEach((row, index) => {
      if (row.cells.length !== data.columns.length) {
        ctx.addIssue({
          code: 'custom',
          message: `Row ${index} has ${row.cells.length} cells for ${data.columns.length} columns.`,
          path: ['rows', index, 'cells'],
          params: { code: 'richdoc/invalid' },
        })
      }
    })
  })
export type RichDocTableData = z.infer<typeof richDocTableDataSchema>
export const richDocTableBlockSchema = richDocBlock(
  'table',
  richDocTableDataSchema
)

export const richDocImageDataSchema = z.strictObject({
  url: richDocMediaUrlSchema,
  alt: z.string().max(500),
  width: z.number().int().min(1).max(10000).optional(),
  height: z.number().int().min(1).max(10000).optional(),
  caption: richDocRichTextSchema.optional(),
})
export type RichDocImageData = z.infer<typeof richDocImageDataSchema>
export const richDocImageBlockSchema = richDocBlock(
  'image',
  richDocImageDataSchema
)

export const richDocAttachmentDataSchema = z.strictObject({
  url: richDocMediaUrlSchema,
  filename: z.string().trim().min(1).max(255),
  byteSize: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  mimeType: z
    .string()
    .trim()
    .min(3)
    .max(127)
    .regex(/^[\w!#$&^_.+-]+\/[\w!#$&^_.+-]+$/, {
      message: 'MIME types use type/subtype.',
    })
    .optional(),
})
export type RichDocAttachmentData = z.infer<typeof richDocAttachmentDataSchema>
export const richDocAttachmentBlockSchema = richDocBlock(
  'attachment',
  richDocAttachmentDataSchema
)

export const richDocBookmarkDataSchema = z.strictObject({
  url: richDocLinkUrlSchema,
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  siteName: z.string().trim().min(1).max(200).optional(),
})
export type RichDocBookmarkData = z.infer<typeof richDocBookmarkDataSchema>
export const richDocBookmarkBlockSchema = richDocBlock(
  'bookmark',
  richDocBookmarkDataSchema
)

// Project blocks. References keep verified identity plus a stored readable
// fallback so missing or inaccessible targets render an unavailable state.

export const richDocReferenceTargetSchema = z.enum([
  'goal',
  'issue',
  'software-entity',
  'run',
])
export type RichDocReferenceTarget = z.infer<
  typeof richDocReferenceTargetSchema
>

const richDocReferenceTargetIdSchema = z.string().trim().min(1).max(200)

export const richDocReferenceDataSchema = z.strictObject({
  targetType: richDocReferenceTargetSchema,
  targetId: richDocReferenceTargetIdSchema,
  fallback: z.strictObject({
    title: z.string().trim().min(1).max(300),
    summary: z.string().trim().min(1).max(2000).optional(),
  }),
})
export type RichDocReferenceData = z.infer<typeof richDocReferenceDataSchema>
export const richDocReferenceBlockSchema = richDocBlock(
  'reference',
  richDocReferenceDataSchema
)

export const richDocDecisionDataSchema = z
  .strictObject({
    title: richDocRichTextSchema,
    status: z.enum(['proposed', 'accepted', 'rejected', 'superseded']),
    content: richDocRichTextSchema,
    decidedBy: z.string().trim().min(1).max(200).optional(),
    decidedAt: z.number().int().min(0).optional(),
    options: z
      .array(
        z.strictObject({
          id: z.string().trim().min(1).max(64),
          label: z.string().trim().min(1).max(200),
          description: z.string().max(2000).optional(),
        })
      )
      .max(6)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.options &&
      new Set(data.options.map((o) => o.id)).size !== data.options.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Option IDs must be unique.',
      })
  })
export type RichDocDecisionData = z.infer<typeof richDocDecisionDataSchema>
export const richDocDecisionBlockSchema = richDocBlock(
  'decision',
  richDocDecisionDataSchema
)

export const richDocRiskDataSchema = z.strictObject({
  title: richDocRichTextSchema,
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  content: richDocRichTextSchema,
  mitigation: richDocRichTextSchema.optional(),
})
export type RichDocRiskData = z.infer<typeof richDocRiskDataSchema>
export const richDocRiskBlockSchema = richDocBlock(
  'risk',
  richDocRiskDataSchema
)

export const richDocAssumptionDataSchema = z.strictObject({
  kind: z.enum(['assumption', 'unknown']),
  status: z.enum(['open', 'confirmed', 'invalidated']),
  content: richDocRichTextSchema,
})
export type RichDocAssumptionData = z.infer<typeof richDocAssumptionDataSchema>
export const richDocAssumptionBlockSchema = richDocBlock(
  'assumption',
  richDocAssumptionDataSchema
)

export const richDocAcceptanceCriteriaDataSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: richDocBlockIdSchema,
        content: richDocRichTextSchema,
        status: z.enum(['pending', 'passed', 'failed', 'waived']),
      })
    )
    .min(1)
    .max(200),
})
export type RichDocAcceptanceCriteriaData = z.infer<
  typeof richDocAcceptanceCriteriaDataSchema
>
export const richDocAcceptanceCriteriaBlockSchema = richDocBlock(
  'acceptance-criteria',
  richDocAcceptanceCriteriaDataSchema
)

export const richDocVerificationDataSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: richDocBlockIdSchema,
        content: richDocRichTextSchema,
        status: z.enum(['pending', 'passed', 'failed', 'skipped']),
      })
    )
    .min(1)
    .max(200),
})
export type RichDocVerificationData = z.infer<
  typeof richDocVerificationDataSchema
>
export const richDocVerificationBlockSchema = richDocBlock(
  'verification',
  richDocVerificationDataSchema
)

export const richDocDependencyDataSchema = z.strictObject({
  targetType: richDocReferenceTargetSchema,
  targetId: richDocReferenceTargetIdSchema,
  kind: z.enum(['blocks', 'blocked-by', 'relates-to']),
  fallbackTitle: z.string().trim().min(1).max(300),
  note: richDocRichTextSchema.optional(),
})
export type RichDocDependencyData = z.infer<typeof richDocDependencyDataSchema>
export const richDocDependencyBlockSchema = richDocBlock(
  'dependency',
  richDocDependencyDataSchema
)

const richDocSourceFallbackSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  snippet: z.string().max(5000).optional(),
})

export const richDocCodeReferenceDataSchema = z
  .strictObject({
    repository: z.string().trim().min(1).max(200).optional(),
    ref: z.string().trim().min(1).max(200).optional(),
    path: z.string().trim().min(1).max(500),
    startLine: z.number().int().min(1).optional(),
    endLine: z.number().int().min(1).optional(),
    symbol: z.string().trim().min(1).max(300).optional(),
    fallback: richDocSourceFallbackSchema,
  })
  .superRefine((data, ctx) => {
    if (
      data.startLine !== undefined &&
      data.endLine !== undefined &&
      data.endLine < data.startLine
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'endLine must not precede startLine.',
        path: ['endLine'],
        params: { code: 'richdoc/invalid' },
      })
    }
  })
export type RichDocCodeReferenceData = z.infer<
  typeof richDocCodeReferenceDataSchema
>
export const richDocCodeReferenceBlockSchema = richDocBlock(
  'code-reference',
  richDocCodeReferenceDataSchema
)

export const richDocFileReferenceDataSchema = z.strictObject({
  path: z.string().trim().min(1).max(500),
  symbol: z.string().trim().min(1).max(300).optional(),
  fallback: richDocSourceFallbackSchema,
})
export type RichDocFileReferenceData = z.infer<
  typeof richDocFileReferenceDataSchema
>
export const richDocFileReferenceBlockSchema = richDocBlock(
  'file-reference',
  richDocFileReferenceDataSchema
)

// Visual planning blocks: simple semantic forms and cards, safe diagrams.

export const richDocTimelineDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  entries: z
    .array(
      z.strictObject({
        label: richDocRichTextSchema,
        at: z.number().int().min(0).optional(),
        status: z.enum(['upcoming', 'active', 'done']).optional(),
      })
    )
    .min(1)
    .max(200),
})
export type RichDocTimelineData = z.infer<typeof richDocTimelineDataSchema>
export const richDocTimelineBlockSchema = richDocBlock(
  'timeline',
  richDocTimelineDataSchema
)

const richDocArchitectureKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, {
    message: 'Node keys use letters, digits, hyphen and underscore.',
  })

export const richDocArchitectureDataSchema = z
  .strictObject({
    title: richDocRichTextSchema.optional(),
    summary: richDocRichTextSchema.optional(),
    nodes: z
      .array(
        z.strictObject({
          key: richDocArchitectureKeySchema,
          label: z.string().trim().min(1).max(200),
          kind: z.enum(['service', 'store', 'actor', 'external']).optional(),
        })
      )
      .min(1)
      .max(50),
    flows: z
      .array(
        z.strictObject({
          from: richDocArchitectureKeySchema,
          to: richDocArchitectureKeySchema,
          label: z.string().trim().min(1).max(200).optional(),
        })
      )
      .max(100),
  })
  .superRefine((data, ctx) => {
    const keys = new Set(data.nodes.map((node) => node.key))
    if (keys.size !== data.nodes.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Architecture node keys must be unique.',
        path: ['nodes'],
        params: { code: 'richdoc/duplicate-id' },
      })
    }
    data.flows.forEach((flow, index) => {
      if (!keys.has(flow.from)) {
        ctx.addIssue({
          code: 'custom',
          message: `Flow ${index} references unknown node "${flow.from}".`,
          path: ['flows', index, 'from'],
          params: { code: 'richdoc/invalid' },
        })
      }
      if (!keys.has(flow.to)) {
        ctx.addIssue({
          code: 'custom',
          message: `Flow ${index} references unknown node "${flow.to}".`,
          path: ['flows', index, 'to'],
          params: { code: 'richdoc/invalid' },
        })
      }
    })
  })
export type RichDocArchitectureData = z.infer<
  typeof richDocArchitectureDataSchema
>
export const richDocArchitectureBlockSchema = richDocBlock(
  'architecture',
  richDocArchitectureDataSchema
)

export const richDocMermaidDataSchema = z.strictObject({
  source: z.string().trim().min(1).max(RICHDOC_MAX_MERMAID_CHARS),
  title: richDocRichTextSchema.optional(),
  description: richDocRichTextSchema.optional(),
})
export type RichDocMermaidData = z.infer<typeof richDocMermaidDataSchema>
export const richDocMermaidBlockSchema = richDocBlock(
  'mermaid',
  richDocMermaidDataSchema
)

export const richDocComparisonDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  columns: z
    .array(
      z.strictObject({
        heading: richDocRichTextSchema,
        items: z.array(richDocRichTextSchema).max(50),
      })
    )
    .min(2)
    .max(4),
})
export type RichDocComparisonData = z.infer<typeof richDocComparisonDataSchema>
export const richDocComparisonBlockSchema = richDocBlock(
  'comparison',
  richDocComparisonDataSchema
)

const richDocBeforeAfterPanelSchema = z.strictObject({
  label: z.string().trim().min(1).max(200).optional(),
  content: richDocRichTextSchema,
})

export const richDocBeforeAfterDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  before: richDocBeforeAfterPanelSchema,
  after: richDocBeforeAfterPanelSchema,
})
export type RichDocBeforeAfterData = z.infer<
  typeof richDocBeforeAfterDataSchema
>
export const richDocBeforeAfterBlockSchema = richDocBlock(
  'before-after',
  richDocBeforeAfterDataSchema
)

export const richDocImplementationSequenceDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  steps: z
    .array(
      z.strictObject({
        label: richDocRichTextSchema,
        detail: richDocRichTextSchema.optional(),
        status: z.enum(['pending', 'active', 'done']).optional(),
      })
    )
    .min(1)
    .max(100),
})
export type RichDocImplementationSequenceData = z.infer<
  typeof richDocImplementationSequenceDataSchema
>
export const richDocImplementationSequenceBlockSchema = richDocBlock(
  'implementation-sequence',
  richDocImplementationSequenceDataSchema
)

export const richDocApiSampleDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  method: z
    .enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
    .optional(),
  endpoint: z.string().trim().min(1).max(500).optional(),
  language: richDocCodeLanguageSchema.optional(),
  request: z.string().max(RICHDOC_MAX_CODE_CHARS).optional(),
  response: z.string().max(RICHDOC_MAX_CODE_CHARS).optional(),
})
export type RichDocApiSampleData = z.infer<typeof richDocApiSampleDataSchema>
export const richDocApiSampleBlockSchema = richDocBlock(
  'api-sample',
  richDocApiSampleDataSchema
)

export const richDocUiMockupDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  viewport: z.enum(['mobile', 'tablet', 'desktop']),
  description: richDocRichTextSchema.optional(),
  annotations: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(200),
        note: z.string().trim().min(1).max(1000).optional(),
      })
    )
    .max(50),
})
export type RichDocUiMockupData = z.infer<typeof richDocUiMockupDataSchema>
export const richDocUiMockupBlockSchema = richDocBlock(
  'ui-mockup',
  richDocUiMockupDataSchema
)

export const richDocChangeSummaryDataSchema = z.strictObject({
  title: richDocRichTextSchema.optional(),
  changes: z
    .array(
      z.strictObject({
        kind: z.enum(['added', 'changed', 'removed', 'fixed']),
        summary: richDocRichTextSchema,
      })
    )
    .min(1)
    .max(200),
})
export type RichDocChangeSummaryData = z.infer<
  typeof richDocChangeSummaryDataSchema
>
export const richDocChangeSummaryBlockSchema = richDocBlock(
  'change-summary',
  richDocChangeSummaryDataSchema
)

// Interactive HTML lives only as an artifact reference: ID, immutable
// version and readable fallback metadata. No executable source here.

export const richDocInteractiveHtmlDataSchema = z.strictObject({
  artifactId: z.string().trim().min(1).max(200),
  artifactVersion: z.number().int().min(1),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1).max(2000).optional(),
  previewUrl: richDocMediaUrlSchema.optional(),
})
export type RichDocInteractiveHtmlData = z.infer<
  typeof richDocInteractiveHtmlDataSchema
>
export const richDocInteractiveHtmlBlockSchema = richDocBlock(
  'interactive-html',
  richDocInteractiveHtmlDataSchema
)

// Document envelope.

export const richDocExhibitDataSchema = z.strictObject({
  exhibit: z.string().trim().min(1).max(200),
  version: z.number().int().positive(),
  data: z.json(),
  caption: z.string().max(2000).optional(),
  evidence: z
    .strictObject({
      kind: z.enum(['measured', 'estimated', 'illustrative']),
      source: z.string().max(2000).optional(),
      asOf: z.string().max(200).optional(),
    })
    .optional(),
  width: z.enum(['content', 'wide']).optional(),
  projection: z
    .strictObject({ title: z.string().max(2000), text: z.string().max(100000) })
    .optional(),
})
export const richDocExhibitBlockSchema = richDocBlock(
  'exhibit',
  richDocExhibitDataSchema
)
export type RichDocExhibitBlock = z.infer<typeof richDocExhibitBlockSchema>

export const richDocBlockSchema = z.discriminatedUnion('type', [
  richDocParagraphBlockSchema,
  richDocHeadingBlockSchema,
  richDocBulletedListBlockSchema,
  richDocNumberedListBlockSchema,
  richDocChecklistBlockSchema,
  richDocQuoteBlockSchema,
  richDocDividerBlockSchema,
  richDocCalloutBlockSchema,
  richDocCodeBlockSchema,
  richDocTableBlockSchema,
  richDocImageBlockSchema,
  richDocAttachmentBlockSchema,
  richDocBookmarkBlockSchema,
  richDocReferenceBlockSchema,
  richDocDecisionBlockSchema,
  richDocRiskBlockSchema,
  richDocAssumptionBlockSchema,
  richDocAcceptanceCriteriaBlockSchema,
  richDocVerificationBlockSchema,
  richDocDependencyBlockSchema,
  richDocCodeReferenceBlockSchema,
  richDocFileReferenceBlockSchema,
  richDocTimelineBlockSchema,
  richDocArchitectureBlockSchema,
  richDocMermaidBlockSchema,
  richDocComparisonBlockSchema,
  richDocBeforeAfterBlockSchema,
  richDocImplementationSequenceBlockSchema,
  richDocApiSampleBlockSchema,
  richDocUiMockupBlockSchema,
  richDocChangeSummaryBlockSchema,
  richDocInteractiveHtmlBlockSchema,
  richDocExhibitBlockSchema,
])
export type RichDocBlock = z.infer<typeof richDocBlockSchema>

export const RICHDOC_BLOCK_TYPES = [
  'paragraph',
  'heading',
  'bulleted-list',
  'numbered-list',
  'checklist',
  'quote',
  'divider',
  'callout',
  'code',
  'table',
  'image',
  'attachment',
  'bookmark',
  'reference',
  'decision',
  'risk',
  'assumption',
  'acceptance-criteria',
  'verification',
  'dependency',
  'code-reference',
  'file-reference',
  'timeline',
  'architecture',
  'mermaid',
  'comparison',
  'before-after',
  'implementation-sequence',
  'api-sample',
  'ui-mockup',
  'change-summary',
  'interactive-html',
  'exhibit',
] as const
export type RichDocBlockType = (typeof RICHDOC_BLOCK_TYPES)[number]

const RICHDOC_BLOCK_TYPE_SET: ReadonlySet<string> = new Set(RICHDOC_BLOCK_TYPES)

export function isRichDocBlockType(value: unknown): value is RichDocBlockType {
  return typeof value === 'string' && RICHDOC_BLOCK_TYPE_SET.has(value)
}

export const richDocSchema = z.strictObject({
  schema: z.literal(RICHDOC_SCHEMA),
  version: z.literal(RICHDOC_VERSION),
  blocks: z.array(richDocBlockSchema).max(RICHDOC_MAX_BLOCKS),
})
export type RichDoc = z.infer<typeof richDocSchema>
