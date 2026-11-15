import { ZodError } from 'zod'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'

/** Keep validation failures attached to the source file and the failed write. */
export async function writePlanningFile<T>(
  file: string,
  operation: string,
  write: () => Promise<ServiceResult<T>>
): Promise<ServiceResult<T>> {
  try {
    const result = await write()
    if (result.error?.code !== 'projects/invalid-request') return result
    const details = {
      file,
      operation,
      code: result.error.code,
      ...(result.error.param ? { field: result.error.param } : {}),
      ...(result.error.description
        ? { description: result.error.description }
        : {}),
      ...(result.error.details ? { cause: result.error.details } : {}),
    }
    return {
      data: null,
      error: getError('projects/plan-import-invalid', {
        // TODO(guidance): File, write operation and field validation error text.
        params: { reason: JSON.stringify(details) },
        details,
      }),
    }
  } catch (error) {
    if (!(error instanceof ZodError)) throw error
    const details = {
      file,
      operation,
      issues: error.issues.map((issue) => ({
        field: issue.path.join('.'),
        code: issue.code,
        ...('maximum' in issue ? { maximum: issue.maximum } : {}),
        ...('minimum' in issue ? { minimum: issue.minimum } : {}),
      })),
    }
    return {
      data: null,
      error: getError('projects/plan-import-invalid', {
        // TODO(guidance): File, write operation and field validation error text.
        params: { reason: JSON.stringify(details) },
        details,
      }),
    }
  }
}
