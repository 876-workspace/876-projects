import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'

/**
 * The Documentation requirement's message from the Run's tracking health, on
 * its own line, ready to append to a text result. Empty when the Run is
 * unknown, the Documentation module is off, or the API returned no message.
 */
export async function docsRequirementLine(
  client: ProjectsOperatorClient,
  config: Config,
  runId: string | undefined
): Promise<string> {
  if (!runId) return ''
  const context = await client.delivery.runs.context(
    config.organizationId,
    runId
  )
  if (context.error !== null) return ''
  const reason = context.data.trackingHealth.requirements.find(
    (requirement) => requirement.kind === 'documentation'
  )?.reason
  return reason ? `\n${reason}` : ''
}
