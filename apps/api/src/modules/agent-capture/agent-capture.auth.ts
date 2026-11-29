import type { NextFunction, Request, Response } from 'express'

import { attestVerifiedPerson } from '../../http/person-attestation.js'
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
    res.locals.projectsAuth ??= { userId: null, role: 'service' }
    if (!(await attestVerifiedPerson(req, res))) return
    next()
  } catch (error) {
    next(error)
  }
}
