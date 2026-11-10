export const DEFAULT_MODEL_GUIDANCE_INLINE_CHARS = 6000

/**
 * Total inline character budget for mandatory model guidance bodies in Brief Context.
 * Defaults to 6000 characters, configurable via MODEL_GUIDANCE_INLINE_CHARS.
 */
export function modelGuidanceInlineBudget(
  env: NodeJS.ProcessEnv = process.env
): number {
  const value = env.MODEL_GUIDANCE_INLINE_CHARS?.trim()
  if (!value) return DEFAULT_MODEL_GUIDANCE_INLINE_CHARS
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    return DEFAULT_MODEL_GUIDANCE_INLINE_CHARS
  }
  return parsed
}
