import type { ArtifactSource } from '@/features/artifact/artifact-dialog'

import { planArtifactsClient } from '@/lib/client/plan-artifacts'

/**
 * Host artifact source for the shared insert dialog: typed BFF calls for
 * list/resolve plus create + signed-upload + publish for new uploads.
 * Transport failures reject so the dialog can tell errors apart from empty
 * state; lifecycle logic stays in the typed client, not the dialog.
 */
export function createArtifactSource(projectId: string): ArtifactSource {
  return {
    listArtifacts: async () => {
      const result = await planArtifactsClient.list(projectId, { limit: 100 })
      if (result.error || !result.data)
        throw new Error(
          result.error?.message ?? 'Artifacts could not be loaded.'
        )
      return result.data.data
    },
    resolveArtifact: async (artifactId: string, version: number) => {
      const result = await planArtifactsClient.resolve(
        projectId,
        artifactId,
        version
      )
      if (result.error || !result.data)
        throw new Error(
          result.error?.message ?? 'That version could not be verified.'
        )
      return { available: result.data.available }
    },
    uploadArtifact: async (input) => {
      const created = await planArtifactsClient.create(projectId, {
        title: input.title,
        description: input.description,
      })
      if (created.error || !created.data)
        throw new Error(
          created.error?.message ?? 'The artifact could not be created.'
        )
      const published = await planArtifactsClient.publishFile({
        projectId,
        artifactRef: created.data.id,
        file: input.file,
        fallbackText: input.fallbackText,
        searchableSummary: input.searchableSummary,
      })
      if (published.error || !published.data)
        throw new Error(
          published.error?.message ??
            'The artifact file could not be published.'
        )
      return { artifactId: created.data.id, version: published.data.version }
    },
  }
}
