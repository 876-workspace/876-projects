import { z } from 'zod'

export const addProjectDependencySchema = z.strictObject({
  blockedByProjectId: z.string().trim().min(1, 'blockedByProjectId is required'),
})

export type AddProjectDependencyInput = z.infer<typeof addProjectDependencySchema>
