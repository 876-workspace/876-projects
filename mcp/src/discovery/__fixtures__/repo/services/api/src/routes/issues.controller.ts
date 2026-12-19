import type { Request, Response } from 'express'

export function list(_req: Request, res: Response) {
  res.json([])
}
export function retrieve(_req: Request, res: Response) {
  res.json({})
}
export function close(_req: Request, res: Response) {
  res.json({})
}
