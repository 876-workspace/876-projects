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
  const errors = findings.filter((finding) => finding.severity === 'error')
  // Every problem in one answer, so a caller fixes them in one try.
  if (errors.length) {
    return {
      error: getError('projects/invalid-request', {
        message: errors.map((finding) => finding.message).join('; '),
        param: errors[0]!.field,
      }),
    }
  }
  const writingWarnings = findings.map((finding) => finding.message)
  return {
    error: null,
    fields: writingWarnings.length ? { writingWarnings } : {},
  }
}
