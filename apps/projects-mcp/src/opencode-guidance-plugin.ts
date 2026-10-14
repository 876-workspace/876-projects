import { z } from 'zod'
import { validateConfig } from './config'
import { createProjectsOperatorClient } from './server'
import { resolveDelegationPrincipal } from './principal'
import {
  invalidateRuntimeGuidance,
  readRuntimeGuidance,
  runtimeGuidanceText,
} from './runtime-guidance'
import { PR_METADATA_REMINDER, RUNTIME_INVARIANT } from './tracking-reminders'

const compactEvent = z.object({
  type: z.literal('session.compacted'),
  properties: z.object({ sessionID: z.string() }),
})

// Verified 2026-10-14: opencode.ai/docs/plugins/ and installed @opencode-ai/plugin 1.18.15.
// Uses public tool.execute.after output and session.compacted metadata, never reads args or messages.
export async function ProjectsRuntimeGuidance() {
  if (process.env.PROJECTS_RUNTIME_GUIDANCE_OPENCODE !== '1') return {}
  const executionId = process.env.PROJECTS_EXECUTION_ID
  const externalSessionId = process.env.PROJECTS_EXTERNAL_SESSION_ID
  if (!executionId || !externalSessionId) return {}
  const config = validateConfig(process.env)
  const client = createProjectsOperatorClient(config)
  let boundary: 'startup' | 'compact' | 'tool' = 'startup'
  return {
    event({ event }: { event: unknown }) {
      const compact = compactEvent.safeParse(event)
      if (
        compact.success &&
        compact.data.properties.sessionID === externalSessionId
      )
        boundary = 'compact'
    },
    async 'tool.execute.after'(
      input: { sessionID: string; tool: string },
      output: { output: string }
    ) {
      if (input.sessionID !== externalSessionId) return
      try {
        if (config.delegationToken)
          config.principal =
            (await resolveDelegationPrincipal(client, config)) ?? undefined
        if (/projects/.test(input.tool)) invalidateRuntimeGuidance(client)
        const result = await readRuntimeGuidance(
          client,
          config,
          executionId,
          boundary
        )
        if (result.error) throw new Error('runtime-guidance-unavailable')
        if (
          result.data.identity.externalSessionId !== externalSessionId ||
          result.data.identity.harness !== 'opencode'
        )
          throw new Error('runtime-guidance-lineage-mismatch')
        const git = /^bash$|github|pull.request/.test(input.tool)
          ? PR_METADATA_REMINDER
          : ''
        const text = [
          runtimeGuidanceText(
            result.data,
            boundary,
            git ? git.split(/\s+/).length : 0
          ),
          git,
        ]
          .filter(Boolean)
          .join('\n')
        boundary = 'tool'
        if (config.guidanceMode === 'shadow')
          process.stderr.write(
            '[876 Projects Runtime Guidance shadow] OpenCode snapshot computed.\n'
          )
        else output.output += `\n\n${text}`
      } catch {
        if (config.guidanceMode !== 'shadow')
          output.output += `\n\n${RUNTIME_INVARIANT}\nGUIDANCE_NOT_RESOLVED: Preserve the tool result and repair tracking.`
        process.stderr.write(
          '[876 Projects Runtime Guidance] OpenCode guidance unavailable; tool result preserved.\n'
        )
      }
    },
  }
}
