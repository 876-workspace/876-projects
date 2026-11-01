import {
  exportMarkdown,
  migrateRichDoc,
  RICHDOC_HTML_CONVERTER_VERSION,
  RICHDOC_MARKDOWN_CONVERTER_VERSION,
  RichDocError,
  type RichDoc,
  validateRichDoc,
} from '@876/projects/richdoc'
import { getError, type ProjectsError } from '../../http/errors.js'
import { normalizeExhibits, validateExhibits } from '@876/projects/exhibits'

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
}

export type ResolvedPlanContent =
  | { format: 'markdown'; body: string }
  | { format: 'richdoc'; body: string; doc: RichDoc }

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
