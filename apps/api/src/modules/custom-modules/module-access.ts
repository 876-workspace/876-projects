import type { Request, Response } from 'express'

/**
 * Interim authorization: the app passes the caller's effective app role keys
 * in the `x-app-role-keys` header (comma-separated). An empty
 * `restrictedToRoleKeys` list means the module is visible to every caller
 * that already holds `projects.view`/`projects.edit`; a non-empty list
 * requires at least one intersecting key and otherwise fails closed with
 * `projects/custom-module-forbidden`. A future change will resolve role keys
 * server-side from core app access grants instead of trusting the header.
 */
export function parseRoleKeysHeader(
  header: string | string[] | undefined
): string[] {
  const raw = Array.isArray(header) ? header.join(',') : (header ?? '')
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

/** Whether a caller with these app roles may open a module. */
export function hasModuleAccess(
  restrictedToRoleKeys: string[],
  callerRoleKeys: readonly string[]
): boolean {
  if (restrictedToRoleKeys.length === 0) return true
  const caller = new Set(callerRoleKeys)
  return restrictedToRoleKeys.some((key) => caller.has(key))
}

/**
 * The app roles of a person, as the app attests them. A person or a delegated
 * worker who calls on their own can't claim any.
 */
export function attestedRoleKeys(req: Request, res: Response): string[] {
  const { projectsAuth, projectsDelegation } = res.locals
  return projectsAuth?.role === 'service' && !projectsDelegation
    ? parseRoleKeysHeader(req.header('x-app-role-keys'))
    : []
}
