/**
 * Checks whether a model argument is a single non-empty argv value and not flag-like.
 */
export function isValidModelToken(model: string): boolean {
  const trimmed = model.trim()
  return (
    trimmed.length > 0 && !trimmed.startsWith('-') && !/[\s\0]/.test(trimmed)
  )
}

/**
 * The model a launch may check, and the model it may record.
 * A named tool with no model (`omitModelFlag`) is not checked. A blank token
 * is never recorded: callers send `null` instead of `""`.
 */
export function launchModel(route: {
  model?: string | null
  omitModelFlag?: boolean
}): { check: string | null; record: string | null } {
  const trimmed = route.model?.trim() ?? ''
  const token = isValidModelToken(trimmed) ? trimmed : null
  if (route.omitModelFlag) return { check: null, record: token }
  return { check: route.model ?? '', record: token }
}
