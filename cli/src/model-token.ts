/**
 * Checks whether a model argument is a single non-empty argv value and not flag-like.
 */
export function isValidModelToken(model: string): boolean {
  const trimmed = model.trim()
  return (
    trimmed.length > 0 && !trimmed.startsWith('-') && !/[\s\0]/.test(trimmed)
  )
}
