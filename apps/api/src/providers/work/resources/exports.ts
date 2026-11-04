import { workRequest } from '../request.js'
import type { WorkRuntime } from '../runtime.js'
import {
  workCalendarExportSchema,
  type CreateWorkCalendarExportInput,
} from '@876/projects/shared/work/types'

export function createExportsResource(runtime: WorkRuntime) {
  return {
    create(organizationId: string, input: CreateWorkCalendarExportInput) {
      return workRequest(
        runtime,
        {
          method: 'POST',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/exports`,
          body: input,
        },
        workCalendarExportSchema
      )
    },
  }
}
