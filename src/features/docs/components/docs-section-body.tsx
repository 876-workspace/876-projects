import { exhibitCatalog } from '@876/projects/exhibits'

import { Markdown } from '@/components/ui/components/markdown'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'

import type { DocsLayerKey } from '../docs-layers.js'
import { splitExhibitFences, type DocsKeyReferences } from '../docs-units.js'
import { containsMarkdocTags, MarkdocContent } from '../markdoc/index.js'
import { DiagramNotice, DocsExhibit } from './docs-exhibit.js'

type Resolved = { carrier: 'exhibit' | 'block'; data: unknown } | null

function resolveFence(id: string, body: string): Resolved {
  try {
    const definition = Object.hasOwn(exhibitCatalog, id)
      ? exhibitCatalog[id]
      : undefined
    if (!definition) return null
    const value: unknown = JSON.parse(body)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const { $caption, $evidence, $width, ...rest } = value as Record<
      string,
      unknown
    >
    const parsed = definition.schema.safeParse(rest)
    if (!parsed.success) return null
    if (definition.carrier !== 'exhibit')
      return { carrier: 'block', data: rest }
    return {
      carrier: 'exhibit',
      data: {
        exhibit: id,
        version: definition.version,
        data: parsed.data,
        ...($caption !== undefined ? { caption: $caption } : {}),
        ...($evidence !== undefined ? { evidence: $evidence } : {}),
        ...($width !== undefined ? { width: $width } : {}),
      },
    }
  } catch {
    return null
  }
}

/**
 * Section markdown with Markdoc tags rendered via the allowlisted SDK schema
 * (spec §4.2) and legacy plain Markdown + ```exhibit fences preserved.
 */
export function DocsSectionBody({
  markdown,
  docsBase,
  projectId,
  canMaintain = false,
  references,
  hasAsidePanel = false,
  pageLayer,
}: {
  markdown: string
  docsBase?: string
  projectId?: string
  canMaintain?: boolean
  references?: DocsKeyReferences
  hasAsidePanel?: boolean
  pageLayer?: DocsLayerKey
}) {
  const content = normalizeDocumentNewlines(markdown)
  const serializedReferences = references
    ? Object.fromEntries(references)
    : undefined
  return (
    <>
      {splitExhibitFences(content).map((segment, index) => {
        if (segment.type === 'markdown') {
          if (!segment.text.trim()) return null
          if (containsMarkdocTags(segment.text)) {
            return (
              <MarkdocContent
                key={index}
                markdown={segment.text}
                docsBase={docsBase}
                projectId={projectId}
                canMaintain={canMaintain}
                references={serializedReferences}
                hasAsidePanel={hasAsidePanel}
                pageLayer={pageLayer}
              />
            )
          }
          return <Markdown key={index} content={segment.text} />
        }
        const resolved = resolveFence(segment.id, segment.body)
        return resolved ? (
          <DocsExhibit
            key={index}
            carrier={resolved.carrier}
            id={segment.id}
            data={resolved.data}
          />
        ) : (
          <DiagramNotice key={index} />
        )
      })}
    </>
  )
}
