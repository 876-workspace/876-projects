import type { Request, RequestHandler, Response, NextFunction } from 'express'

export type LazyRouter = RequestHandler & {
  /** The paths that load the router; null loads it for every request. */
  claims: readonly string[] | null
  load: () => Promise<RequestHandler>
}

/**
 * Mounts a router whose module is imported when a request first reaches it.
 *
 * `claims` is for a mount that several routers share: the paths below the mount
 * that this router answers, where `:` is any one segment, a last `*` is
 * anything below and `/` is the mount itself. A request outside them passes on
 * without loading the router. Leave it out when the router guards every request
 * that reaches its mount.
 *
 * Only the built router is kept, never a pending load: on Workers a request
 * may not await a promise that another request created, so two first requests
 * each run `create` and the first router to finish serves both. A failed load
 * is not kept either, and the next request tries again.
 */
export function lazyRouter(
  create: () => Promise<RequestHandler>,
  claims?: readonly string[]
): LazyRouter {
  let router: RequestHandler | undefined
  const load = async () => {
    const built = await create()
    return (router ??= built)
  }
  const claimed = claims && claimMatcher(claims)

  const mount = (req: Request, res: Response, next: NextFunction) => {
    if (claimed && !claimed(req.path)) return next()
    if (router) return router(req, res, next)
    load().then((loaded) => loaded(req, res, next), next)
  }

  return Object.assign(mount, { claims: claims ?? null, load })
}

/** Whether a path below the mount is one the claims cover. */
export function claimMatcher(claims: readonly string[]) {
  const patterns = claims.map(segmentsOf)
  return (path: string): boolean => {
    const segments = segmentsOf(path)
    return patterns.some((pattern) => {
      const open = pattern.at(-1) === '*'
      const fixed = open ? pattern.slice(0, -1) : pattern
      if (
        open ? segments.length < fixed.length : segments.length !== fixed.length
      )
        return false
      return fixed.every(
        (part, index) => part === ':' || part === segments[index]
      )
    })
  }
}

/** Express matches literal segments without case, so claims do too. */
function segmentsOf(path: string): string[] {
  return path.toLowerCase().split('/').filter(Boolean)
}
