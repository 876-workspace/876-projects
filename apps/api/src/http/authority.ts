import type { Request, Response } from 'express'

/** Reads only server-authenticated context; caller headers cannot select this tier. */
export function isOperatorRead(req: Request, res: Response): boolean {
  return (
    req.method === 'GET' && res.locals.projectsAuth?.role === 'operator-read'
  )
}
