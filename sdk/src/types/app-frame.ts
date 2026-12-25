import { z } from 'zod'
import { customModuleSchema } from '../types.js'
import { resolvedPreferenceSchema } from './preferences.js'
import { workspaceIdentitySchema } from './workspace-identity.js'

/** A part of the frame that could not be read; its value is then empty. */
export const appFramePartSchema = z.enum([
  'customModules',
  'workspace',
  'unreadNotificationCount',
  'triageTeams',
  'preferences.interaction',
  'preferences.theme',
])
export type AppFramePart = z.infer<typeof appFramePartSchema>

export const appFrameTriageTeamSchema = z.object({
  id: z.string(),
  name: z.string(),
  key: z.string(),
  count: z.number().int().nonnegative(),
})
export type AppFrameTriageTeam = z.infer<typeof appFrameTriageTeamSchema>

/** The optional parts of the signed-in frame, read in one request. */
export const appFrameSchema = z.object({
  customModules: z.array(customModuleSchema),
  workspace: workspaceIdentitySchema.nullable(),
  unreadNotificationCount: z.number().int().nonnegative(),
  triageTeams: z.array(appFrameTriageTeamSchema),
  preferences: z.object({
    interaction: resolvedPreferenceSchema.nullable(),
    theme: resolvedPreferenceSchema.nullable(),
  }),
  unavailable: z.array(appFramePartSchema),
})
export type AppFrame = z.infer<typeof appFrameSchema>
