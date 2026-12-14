import { z } from 'zod'

export const workspaceExportPolicySchema = z.enum([
  'existing-access',
  'admins-only',
  'disabled',
])
export type WorkspaceExportPolicy = z.infer<typeof workspaceExportPolicySchema>
export const workspaceExportPolicyPayloadSchema = z.strictObject({
  policy: workspaceExportPolicySchema,
})
