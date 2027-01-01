import { deployFreezeSchema } from '@876/projects/preferences'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveForProject } from '../preferences/index.js'
import type { ServiceResult } from '../../http/result.js'

export const DEPLOY_FREEZE_KEY = 'releases.deployFreeze'

export type ActiveFreeze = {
  mode: 'warn' | 'block'
  until?: number
  reason?: string
  /** Where the freeze was set; used in the error text. */
  scope: 'organization' | 'project'
}

/** A freeze is active while its mode is not `off` and `until` (unix seconds) has not passed. */
export function freezeFromValue(
  value: unknown,
  source: string,
  now: number = nowUnixSeconds()
): ActiveFreeze | null {
  const parsed = deployFreezeSchema.safeParse(value)
  if (!parsed.success || parsed.data.mode === 'off') return null
  if (parsed.data.until !== undefined && parsed.data.until <= now) return null
  return {
    mode: parsed.data.mode,
    ...(parsed.data.until !== undefined ? { until: parsed.data.until } : {}),
    ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
    scope: source === 'project' ? 'project' : 'organization',
  }
}

export async function activeFreeze(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<ActiveFreeze | null>> {
  const settings = await resolveForProject(organizationId, projectId, [
    DEPLOY_FREEZE_KEY,
  ])
  if (settings.error !== null) return settings
  const [resolved] = settings.data
  return {
    data: resolved ? freezeFromValue(resolved.value, resolved.source) : null,
    error: null,
  }
}

function untilText(freeze: ActiveFreeze): string {
  return freeze.until !== undefined
    ? new Date(freeze.until * 1000).toISOString()
    : 'further notice'
}

/** Parameters for `projects/deploy-freeze`. */
export function freezeErrorParams(freeze: ActiveFreeze, projectName: string) {
  return {
    scope: freeze.scope === 'project' ? projectName : 'this organization',
    until: untilText(freeze),
    // TODO(guidance): wording when a freeze has no reason
    reason: freeze.reason ?? 'no reason recorded',
  }
}

/** The warning on a `warn` freeze, from guidance/cli-text.md. */
export function freezeWarning(
  freeze: ActiveFreeze,
  projectName: string
): string {
  const params = freezeErrorParams(freeze, projectName)
  return `Deploy freeze for ${params.scope} until ${params.until}: ${params.reason}.`
}
