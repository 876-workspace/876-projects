import { z } from 'zod'

export const harnessLaunchProfileSchema = z.strictObject({
  id: z.string().min(1),
  binaries: z.array(z.string().min(1)).min(1),
  command: z.array(z.string()),
  prompt: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('positional'),
      inlineFlags: z.array(z.string()).optional(),
    }),
    z.strictObject({
      kind: z.literal('flag'),
      flags: z.array(z.string()).min(1),
    }),
  ]),
  modelFlags: z.array(z.string()),
  effortFlags: z.array(z.string()),
  valueFlags: z.array(z.string()),
  configEffortFlags: z.array(z.string()),
  mcp: z
    .strictObject({
      paths: z.array(z.string()).min(1),
      format: z.enum(['json', 'jsonc', 'toml']),
      key: z.string().min(1),
      entry: z.enum(['stdio', 'opencode']),
      rootDefaults: z.record(z.string(), z.unknown()).optional(),
      forbiddenKeys: z.array(z.string()).optional(),
    })
    .nullable(),
  hooks: z
    .strictObject({
      adapter: z.enum(['claude-code', 'codex', 'opencode', 'cursor', 'agy']),
      path: z.string().min(1),
      format: z.enum(['nested', 'flat', 'plugin']),
      events: z.array(z.string()).min(1),
    })
    .nullable(),
  probes: z.strictObject({
    help: z.array(z.string()).min(1),
    version: z.array(z.string()).min(1),
    readOnly: z.array(z.array(z.string()).min(1)),
  }),
  verification: z.enum(['verified', 'unverified']),
  verifiedAt: z.string().nullable(),
  source: z.string().min(1),
  notes: z.string(),
})

export type HarnessLaunchProfile = z.infer<typeof harnessLaunchProfileSchema>
