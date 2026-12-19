import { Callout } from '@/design-system/data/callout'

import { publicationCards } from '../docs-publications.js'
import { loadDocsPublications } from '../docs-unit-data.js'
import { DocsPublicationList } from './docs-publication-list.js'

/** Loads the Project's publications and renders the Docs landing cards (D02). */
export async function DocsPublicationsData({
  orgId,
  projectId,
  base,
}: {
  orgId: string
  projectId: string
  base: string
}) {
  const result = await loadDocsPublications(orgId, projectId)
  if (result.error || !result.data)
    return (
      <Callout tone="negative" role="alert" label="Docs are unavailable">
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  return (
    <DocsPublicationList
      cards={publicationCards(base, result.data.data, result.data.missing)}
    />
  )
}
