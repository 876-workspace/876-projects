import type { Request, Response } from 'express'

/** Reads only server-authenticated context; caller headers cannot select this tier. */
export function isOperatorRead(req: Request, res: Response): boolean {
  return (
    req.method === 'GET' && res.locals.projectsAuth?.role === 'operator-read'
  )
}

/**
 * True when server-authenticated credentials carry no person identity:
 * a delegated worker (`pjdt_`) or a service credential without `x-actor-membership-id`.
 * Those callers are authorized by their key or delegation grant elsewhere.
 */
export function hasNoPersonTeamIdentity(req: Request, res: Response): boolean {
  const role = res.locals.projectsAuth?.role
  if (role === 'worker') return true
  if (role === 'service') return !req.header('x-actor-membership-id')?.trim()
  return false
}
