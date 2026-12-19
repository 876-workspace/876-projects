import type { NextFunction, Request, Response } from 'express'

export function requireAuth(_req: Request, _res: Response, next: NextFunction) {
  next()
}

export function requirePermission(permission: string) {
  return (_req: Request, _res: Response, next: NextFunction) => {
    void permission
    next()
  }
}

export function validateBody(schema: unknown) {
  return (_req: Request, _res: Response, next: NextFunction) => {
    void schema
    next()
  }
}
