import type { GuidanceResolveResult } from '@876/projects/guidance'
import type { ProjectsError } from '../../http/errors.js'

/** Narrows a `resolve` result to the resolved guidance, failing on an error. */
export function resolvedGuidance(
  result: GuidanceResolveResult | ProjectsError
): GuidanceResolveResult {
  if (isProjectsError(result))
    throw new Error(`guidance resolve failed: ${result.code}`)
  return result
}

function isProjectsError(
  result: GuidanceResolveResult | ProjectsError
): result is ProjectsError {
  return (
    typeof result.code === 'string' &&
    typeof result.httpStatus === 'number' &&
    !('required' in result)
  )
}
