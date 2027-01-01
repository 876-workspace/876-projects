import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import {
  findPreferenceDefinition,
  PREFERENCE_CATALOG,
  resolvedPreferenceSchema,
  type ResolvedPreference,
} from '@876/projects/preferences'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { resolveProjectId } from './handlers.js'

/** guidance/runtime-text.md §1. Empty string when nothing is agent-visible. */
export function settingsLine(
  preferences: readonly ResolvedPreference[],
  features: AgentFeatures
): string {
  const items: string[] = []
  for (const preference of preferences) {
    const definition = findPreferenceDefinition(
      preference.key,
      PREFERENCE_CATALOG
    )
    if (
      !definition?.agentVisible ||
      !definition.agentLabel ||
      !definition.display
    )
      continue
    if (definition.requiresFeature && !features[definition.requiresFeature])
      continue
    items.push(
      `${definition.agentLabel}: ${definition.display(preference.value)}`
    )
  }
  return items.length ? `Project settings: ${items.join(' · ')}` : ''
}

export const preferencesResolveInputSchema = z.strictObject({
  project: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Project id or key whose settings to resolve; omit for organization settings.'
    ),
  teamIds: z
    .array(z.string().trim().min(1))
    .max(20)
    .optional()
    .describe(
      "Teams whose settings apply in addition to the project's lead team."
    ),
  keys: z
    .array(z.string().trim().min(1))
    .max(100)
    .optional()
    .describe('Only these setting keys, for example planning.repoStorage.'),
})

export const preferencesResolveOutputSchema = z.object({
  preferences: z.array(resolvedPreferenceSchema),
  unknownKeys: z
    .array(z.string())
    .describe('Requested keys that are not settings.'),
})

export function registerPreferenceTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'preference.get',
    {
      description:
        'Show the effective organization, team, project and personal settings for a project, with where each value comes from and whether it is locked. Settings fill gaps in your own instructions; enforced settings (allowed models, disabled features, budgets) apply regardless. projects_context already returns the settings agents need; use this tool to inspect them.',
      inputSchema: preferencesResolveInputSchema,
      outputSchema: preferencesResolveOutputSchema,
      annotations: { readOnlyHint: true },
    },
    withToolErrorBoundary(async (input) => {
      let projectId: string | undefined
      if (input.project) {
        const resolved = await resolveProjectId(
          client,
          config.organizationId,
          input.project
        )
        if (resolved.error !== null) return toolError(resolved.error)
        projectId = resolved.id
      }

      const response = await client.preferences.list(config.organizationId, {
        projectId,
        teamIds: input.teamIds,
        keys: input.keys,
      })
      if (response.error) return toolError(response.error)

      const { preferences, unknownKeys } = response.data
      const text = [
        ...preferences.map(
          (p) =>
            `${p.key} = ${JSON.stringify(p.value)} (${p.source}${p.lockedBy ? `, locked by ${p.lockedBy}` : ''})`
        ),
        ...(unknownKeys.length
          ? [`Not a setting: ${unknownKeys.join(', ')}`]
          : []),
      ].join('\n')

      return toolSuccess(text, { preferences, unknownKeys })
    })
  )
}
