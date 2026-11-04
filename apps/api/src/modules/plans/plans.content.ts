import {
  exportMarkdown,
  compilePlanSource,
  createRichDocBlockId,
  migrateRichDoc,
  RICHDOC_HTML_CONVERTER_VERSION,
  RICHDOC_MARKDOWN_CONVERTER_VERSION,
  RichDocError,
  type RichDoc,
  validateRichDoc,
} from '@876/projects/richdoc'
import { getError, type ProjectsError } from '../../http/errors.js'
import { normalizeExhibits, validateExhibits } from '@876/projects/exhibits'
import type { UpdatePlanInput } from '@876/projects/contracts'

export function applyContentPatch(
  content: unknown,
  patch: NonNullable<UpdatePlanInput['contentPatch']>
) {
  const validated = validateRichDoc(content)
  if (!validated.success)
    return resolveRevisionContent({ contentFormat: 'richdoc', content })
  const blocks: unknown[] = [...validated.doc.blocks]
  const issues: {
    code: string
    message: string
    path: (string | number)[]
    blockId: string
  }[] = []
  for (const [index, op] of patch.entries()) {
    const target = op.op === 'insert' ? op.after : op.blockId
    const position =
      target === undefined
        ? -1
        : blocks.findIndex(
            (block) =>
              block !== null &&
              typeof block === 'object' &&
              'id' in block &&
              block.id === target
          )
    if (target !== undefined && position < 0) {
      issues.push({
        code: 'richdoc/unknown-block',
        message: `Unknown block ${target}.`,
        path: ['contentPatch', index],
        blockId: target,
      })
      continue
    }
    if (op.op === 'remove') blocks.splice(position, 1)
    else {
      const raw = op.block
      const block =
        raw && typeof raw === 'object' && !Array.isArray(raw) && !('id' in raw)
          ? { ...raw, id: createRichDocBlockId() }
          : raw
      if (op.op === 'insert') blocks.splice(position + 1, 0, block)
      else blocks.splice(position, 1, block)
    }
  }
  if (issues.length)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'contentPatch',
        description: issues[0].message,
        details: { issues },
      }),
    }
  return resolveRevisionContent({
    contentFormat: 'richdoc',
    content: { ...validated.doc, blocks },
  })
}

/**
 * Converter versions reported by plan exports. Markdown bodies are stored
 * verbatim (`markdown/1` names that passthrough contract); RichDoc bodies
 * are projected by `exportMarkdown` and carry its converter version.
 */
export const PLAN_EXPORT_CONVERTER_VERSIONS = {
  markdown: 'markdown/1',
  richdoc: `richdoc-markdown/${RICHDOC_MARKDOWN_CONVERTER_VERSION}`,
} as const

/**
 * HTML export converter versions. Markdown sources pass through the
 * Markdown importer before the HTML renderer, so both versions are named
 * and any import losses are disclosed on the export.
 */
export const PLAN_EXPORT_HTML_CONVERTER_VERSIONS = {
  markdown: `markdown-html/import+${RICHDOC_HTML_CONVERTER_VERSION}`,
  richdoc: RICHDOC_HTML_CONVERTER_VERSION,
} as const

export type PlanContentInput = {
  body?: string
  content?: unknown
  contentFormat?: string
  source?: string
}

export function resolvePlanWriteContent(
  input: PlanContentInput & {
    contentPatch?: UpdatePlanInput['contentPatch']
    expectedRevisionId?: string
  },
  previous?: { contentFormat?: string; content: unknown } | null
) {
  if (!input.contentPatch) return resolveRevisionContent(input)
  if (
    input.body !== undefined ||
    input.content !== undefined ||
    input.source !== undefined ||
    input.contentFormat !== undefined
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'contentPatch',
        description: 'Content patch is exclusive with other content inputs.',
      }),
    } as const
  if (!input.expectedRevisionId || previous?.contentFormat !== 'richdoc')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'contentPatch',
        description:
          'Content patch requires an expected revision and a richdoc revision.',
      }),
    } as const
  return applyContentPatch(previous.content, input.contentPatch)
}

export type ResolvedPlanContent =
  | { format: 'markdown'; body: string }
  | { format: 'richdoc'; body: string; doc: RichDoc }

export function dryRunResult(
  result:
    | { data: ResolvedPlanContent; error: null }
    | { data: null; error: ProjectsError }
) {
  if (result.error) {
    const details = result.error.details as { issues?: unknown[] } | undefined
    return {
      valid: false,
      issues: details?.issues ?? [
        {
          code: result.error.code,
          message: result.error.description ?? result.error.message,
          path: [result.error.param ?? 'content'],
        },
      ],
    }
  }
  return {
    valid: true,
    issues: [],
    content:
      result.data.format === 'richdoc' ? result.data.doc : result.data.body,
  }
}

/**
 * Resolve caller-supplied content into a storable revision body. Markdown
 * stays Markdown; RichDoc JSON is validated, deterministically migrated and
 * projected to a service-generated Markdown body. A caller-supplied body is
 * never trusted alongside rich JSON.
 */
export function resolveRevisionContent(
  input: PlanContentInput
):
  | { data: ResolvedPlanContent; error: null }
  | { data: null; error: ProjectsError } {
  if (input.source !== undefined) {
    if (
      input.body !== undefined ||
      input.content !== undefined ||
      (input.contentFormat !== undefined && input.contentFormat !== 'richdoc')
    )
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'source',
          description:
            'Source is exclusive with body and content and requires richdoc format.',
        }),
      }
    const compiled = compilePlanSource(input.source)
    if (compiled.issues.length)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'source',
          description: compiled.issues[0].message,
          details: { issues: compiled.issues },
        }),
      }
    return resolveRevisionContent({
      contentFormat: 'richdoc',
      content: compiled.doc,
    })
  }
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
  const validated = validateRichDoc(input.content)
  if (!validated.success) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: `Invalid rich document: ${validated.issues[0]?.message ?? validated.issues[0]?.code ?? 'unknown'}.`,
        details: { issues: validated.issues },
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
        description: `Unsupported rich document: ${issue?.message ?? issue?.code ?? 'unknown'}.`,
        details: { issues: error.issues },
      }),
    }
  }
  const issues = validateExhibits(migrated)
  if (issues.length) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'content',
        description: `Invalid rich document: ${issues[0].message}.`,
        details: { issues },
      }),
    }
  }
  migrated = normalizeExhibits(migrated)
  const exported = exportMarkdown(migrated)
  return {
    data: { format, body: exported.markdown, doc: migrated },
    error: null,
  }
}

/** Build the conflict error with caller-safe revision metadata (IDs only). */
export function revisionConflictError(
  expectedRevisionId: string | null | undefined,
  currentRevisionId: string | null
): ProjectsError {
  return getError('projects/plan-revision-conflict', {
    param: 'expectedRevisionId',
    description:
      expectedRevisionId === undefined || expectedRevisionId === null
        ? `Send expectedRevisionId with the current revision${currentRevisionId ? ` "${currentRevisionId}"` : ''}.`
        : `Expected revision "${expectedRevisionId}" but the current revision is${currentRevisionId ? ` "${currentRevisionId}"` : ' unknown'}.`,
    details: {
      expectedRevisionId: expectedRevisionId ?? null,
      currentRevisionId,
    },
  })
}
