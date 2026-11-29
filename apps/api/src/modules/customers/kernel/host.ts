import type { Request, RequestHandler, Router } from 'express'

export type CustomersRouterHelpers = {
  requireInternalKey: RequestHandler
  authorizeProjectsScope(
    req: Request,
    scope: string
  ): Promise<{ ok: true } | { ok: false; reason: string }>
  createRouter(): Router
  requireModules(...modules: string[]): RequestHandler
}

export type CustomersRouterMount = {
  module: string
  create(helpers: CustomersRouterHelpers): Router
}
