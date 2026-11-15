import { z } from 'zod'

/** A bucket window is `available` or `exhausted`; `presumed-available` is derived once a reset time passes. */
export const LIMIT_STATES = ['available', 'exhausted'] as const
export const limitStateSchema = z.enum(LIMIT_STATES)
export type LimitState = z.infer<typeof limitStateSchema>

/** How a reading was learned: a reader, a probe, an error's own text, a deduction, or a person. */
export const LIMIT_PROVENANCES = [
  'reported',
  'probed',
  'error',
  'inferred',
  'manual',
] as const
export const limitProvenanceSchema = z.enum(LIMIT_PROVENANCES)
export type LimitProvenance = z.infer<typeof limitProvenanceSchema>
