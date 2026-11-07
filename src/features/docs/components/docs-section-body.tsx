import { exhibitCatalog } from '@876/projects/exhibits'

import { Markdown } from '@/components/ui/components/markdown'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'

import { splitExhibitFences } from '../docs-units.js'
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

/** Section markdown with ```exhibit <type> fences rendered as exhibits. */
export function DocsSectionBody({ markdown }: { markdown: string }) {
  const content = normalizeDocumentNewlines(markdown)
  return (
    <>
      {splitExhibitFences(content).map((segment, index) => {
        if (segment.type === 'markdown')
          return segment.text.trim() ? (
            <Markdown key={index} content={segment.text} />
          ) : null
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
