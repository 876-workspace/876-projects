/**
 * Extension module keys name the mount of an extension-owned surface, such as
 * `/x/<module>` in the web app or `/v1/organizations/:organizationId/x/<module>`
 * in the API. A fixed shape keeps every mount reviewable and rules out path
 * tricks (dots, slashes, uppercase, percent-encoding).
 */
export const EXTENSION_MODULE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,39}$/

export function isExtensionModuleKey(value: unknown): value is string {
  return typeof value === 'string' && EXTENSION_MODULE_KEY_PATTERN.test(value)
}

export function assertExtensionModuleKey(value: unknown, slot: string): string {
  if (!isExtensionModuleKey(value))
    throw new Error(
      `Extension ${slot} module key "${String(value)}" must match ${EXTENSION_MODULE_KEY_PATTERN}.`
    )
  return value
}
