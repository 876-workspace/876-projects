import { checkRecordWriting } from '@876/projects/work-lints'
import { getError, type ProjectsError } from '../http/errors.js'

export function validateRecordWriting(
  ...args: Parameters<typeof checkRecordWriting>
):
  | { error: ProjectsError; fields?: never }
  | {
      error: null
      fields: { writingWarnings?: string[] }
    } {
  const findings = checkRecordWriting(...args)
  const firstError = findings.find((finding) => finding.severity === 'error')
  if (firstError) {
    return {
      error: getError('projects/invalid-request', {
        message: firstError.message,
        param: firstError.field,
      }),
    }
  }
  const writingWarnings = findings.map((finding) => finding.message)
  return {
    error: null,
    fields: writingWarnings.length ? { writingWarnings } : {},
  }
}
