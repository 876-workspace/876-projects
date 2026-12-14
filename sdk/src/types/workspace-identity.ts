import { z } from 'zod'

export const workspaceIconSchema = z.enum([
  'initials',
  'grid',
  'star',
  'sparkles',
])
export type WorkspaceIcon = z.infer<typeof workspaceIconSchema>
export const workspaceUrlKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .refine(
    (key) =>
      !['admin', 'api', 'login', 'onboarding', 'settings', 'support'].includes(
        key
      ),
    'Choose a URL key that is not reserved.'
  )
export const workspaceIdentitySchema = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((name) => !/[\p{Cc}\p{Cf}]/u.test(name)),
  icon: workspaceIconSchema,
  urlKey: workspaceUrlKeySchema,
})
export type WorkspaceIdentity = z.infer<typeof workspaceIdentitySchema>
export const workspaceIdentityResultSchema = z.strictObject({
  identity: workspaceIdentitySchema.nullable(),
})
export const workspaceLinkResultSchema = z.strictObject({
  canonicalKey: workspaceUrlKeySchema,
})
