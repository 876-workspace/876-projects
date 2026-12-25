import { z } from 'zod'

/**
 * supported: implemented and verified against vendor docs or the installed CLI.
 * partial: the harness documents the signal but this repo does not enroll it
 *   (or only covers part of it).
 * none: the harness has no such signal, or the adapter does not read it.
 * unverified: not checked; the UI must fall back to the generic stage and task.
 */
export const liveCapabilityLevelSchema = z.enum([
  'supported',
  'partial',
  'none',
  'unverified',
])
export type LiveCapabilityLevel = z.infer<typeof liveCapabilityLevelSchema>

export const liveCapabilitiesSchema = z.strictObject({
  /** A sanitized "doing now" line (tool category plus file basename). */
  activity: liveCapabilityLevelSchema,
  /** A present-tense title that changes with the work (e.g. activeForm). */
  dynamicTitle: liveCapabilityLevelSchema,
  todos: liveCapabilityLevelSchema,
  subAgents: liveCapabilityLevelSchema,
})
export type LiveCapabilities = z.infer<typeof liveCapabilitiesSchema>

export const harnessTapModeSchema = z.enum(['stream', 'hooks', 'process'])
export type HarnessTapMode = z.infer<typeof harnessTapModeSchema>

export const harnessTapSchema = z.strictObject({
  mode: harnessTapModeSchema,
  flags: z.array(z.string()),
  sessionIdFlag: z.string().min(1).optional(),
})
export type HarnessTap = z.infer<typeof harnessTapSchema>

export const harnessModelProbeParserSchema = z.enum([
  'lines',
  'json',
  'bullets',
])
export type HarnessModelProbeParser = z.infer<
  typeof harnessModelProbeParserSchema
>

export const harnessModelProbeSchema = z.strictObject({
  args: z.array(z.string().min(1)).min(1),
  parser: harnessModelProbeParserSchema,
})
export type HarnessModelProbe = z.infer<typeof harnessModelProbeSchema>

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
  effortInModelId: z.boolean().optional(),
  valueFlags: z.array(z.string()),
  configEffortFlags: z.array(z.string()),
  fullAccessFlags: z.array(z.string()),
  /** Flags that start the tool unable to change files, for types that do not edit; empty when it has none. */
  readOnlyFlags: z.array(z.string()),
  mcp: z
    .strictObject({
      paths: z.array(z.string()).min(1),
      format: z.enum(['json', 'jsonc', 'toml', 'yaml']),
      key: z.string().min(1),
      /** Nested location of the servers map when it is not the top-level `key` (opencode v2: `mcp.servers`). */
      keyPath: z.array(z.string().min(1)).min(2).optional(),
      entry: z.enum(['stdio', 'opencode']),
      rootDefaults: z.record(z.string(), z.unknown()).optional(),
      forbiddenKeys: z.array(z.string()).optional(),
      /** Server name when the harness rejects the default `876-projects` (Grok rejects names that start with a digit). */
      serverName: z
        .string()
        .regex(/^[A-Za-z][A-Za-z0-9_-]*$/)
        .optional(),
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
    models: harnessModelProbeSchema.nullable().optional(),
  }),
  tap: harnessTapSchema,
  liveCapabilities: liveCapabilitiesSchema,
  verification: z.enum(['verified', 'unverified']),
  verifiedAt: z.string().nullable(),
  source: z.string().min(1),
  notes: z.string(),
})

export type HarnessLaunchProfile = z.infer<typeof harnessLaunchProfileSchema>
