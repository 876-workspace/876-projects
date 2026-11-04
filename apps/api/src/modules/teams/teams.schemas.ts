import { z } from 'zod'
import { teamRoleSchema } from '@876/projects/teams'
export {
  createTeamSchema,
  updateTeamSchema,
  teamMemberInputSchema,
} from '@876/projects/teams'
export const updateTeamMemberSchema = z.strictObject({ role: teamRoleSchema })
export const teamHierarchyPreviewSchema = z.strictObject({
  parentTeamId: z.string().trim().min(1).nullable(),
})
export const teamHierarchyChangeSchema = z.strictObject({
  parentTeamId: z.string().trim().min(1).nullable(),
  expectedUpdatedAt: z.number().int().positive(),
})
export const createTeamGroupBindingSchema = z.strictObject({
  groupId: z.string().trim().min(1),
  onUnbind: z.enum(['remove_group_sourced', 'convert_to_direct']),
})
export const unbindTeamGroupSchema = z.strictObject({
  choice: z.enum(['remove_group_sourced', 'convert_to_direct']),
})
export const listTeamsSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    starting_after: z.string().optional(),
    include_retired: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })
  .transform((query) => ({
    limit: query.limit,
    startingAfter: query.starting_after,
    includeRetired: query.include_retired,
  }))
