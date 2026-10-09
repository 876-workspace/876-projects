import type { NextFunction, Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'

export async function requireCaptureWrite(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const decision = await authorizeProjectsScope(req, 'projects.capture.write')
    if (!decision.ok)
      return sendProjectsError(
        res,
        decision.reason === 'forbidden'
          ? 'projects/forbidden'
          : 'projects/unauthorized'
      )
    next()
  } catch (error) {
    next(error)
  }
}
