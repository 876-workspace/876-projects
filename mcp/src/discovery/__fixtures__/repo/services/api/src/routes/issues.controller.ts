import type { Request, Response } from 'express'
import { getError } from '../errors.js'
import * as service from './issues.service.js'

export function list(_req: Request, res: Response) {
  res.json([])
}
export function retrieve(req: Request, res: Response) {
  if (!req.params.issueId)
    return res.status(404).json(getError('acme/issue-not-found'))
  res.json({})
}
export function close(req: Request, res: Response) {
  const result = service.closeIssue(Boolean(req.query.closed), true)
  res.json(result)
}
