/** The one access read a Projects web request makes after its session. */
import { z } from 'zod'
import type { Result } from '../types.js'
import { projectModuleStateSchema } from '../types/modules.js'
import { appAccessStartDataSchema } from './account.js'

export const accessStartParamsSchema = z.strictObject({
  appSlug: z.string().min(1),
  /** The organization the browser last chose; used only for an active member. */
  preferredOrganizationId: z.string().min(1).nullable(),
})

export const accessStartArgsSchema = z.tuple([accessStartParamsSchema])

export const accessStartDataSchema = appAccessStartDataSchema
  .omit({ organization_id: true, features_unavailable: true })
  .extend({
    organizationId: z.string().nullable(),
    featuresUnavailable: z.boolean().optional(),
    /** The organization's module rows; null when there are none to report. */
    modules: z.array(projectModuleStateSchema).nullable(),
    /** Why `modules` is null, such as `projects/tenant-not-found`. */
    modulesErrorCode: z.string().nullable(),
  })
export type AccessStart = z.output<typeof accessStartDataSchema>

export type AccessOperations = {
  start: (
    ...args: z.output<typeof accessStartArgsSchema>
  ) => Promise<Result<AccessStart>>
}
