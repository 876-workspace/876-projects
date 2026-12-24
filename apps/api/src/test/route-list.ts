import express from 'express'
import type { LazyRouter } from '../http/lazy-router.js'

type Layer = {
  name: string
  route?: {
    path: string | string[]
    stack: Array<{ method?: string; name: string }>
  }
  handle: { stack?: Layer[] } & Partial<LazyRouter>
}

export type LazyMount = {
  /** Where the router is mounted. */
  path: string
  claims: readonly string[] | null
  /**
   * The patterns it answers below the mount, with a last `*` for middleware
   * mounted on a path; null when it guards every path.
   */
  answers: string[] | null
}

type Patchable = { use: (...args: unknown[]) => unknown }

/**
 * Reads an Express application in the order a request meets it, loading lazy
 * routers on the way: every route and middleware, and every lazy mount with
 * what its router answers. Express keeps no mount path on a layer, so
 * `Router.use` is watched while the routers are built.
 */
export async function readRoutes(
  build: () => unknown | Promise<unknown>
): Promise<{ routes: string[]; lazyMounts: LazyMount[] }> {
  const proto = express.Router.prototype as unknown as Patchable
  const originalUse = proto.use
  const mounts = new WeakMap<object, string>()
  proto.use = function (this: { stack: object[] }, ...args: unknown[]) {
    const before = this.stack.length
    const result = originalUse.apply(this, args)
    const [path] = args
    if (typeof path === 'string')
      for (const layer of this.stack.slice(before)) mounts.set(layer, path)
    return result
  }

  const routes: string[] = []
  const lazyMounts: LazyMount[] = []

  /** Returns the paths the stack answers, or null when it guards every path. */
  const walk = async (
    stack: Layer[],
    prefix: string
  ): Promise<string[] | null> => {
    const answers: string[] = []
    let guardsAll = false
    for (const layer of stack) {
      if (layer.route) {
        for (const path of [layer.route.path].flat()) {
          answers.push(path)
          for (const handler of layer.route.stack)
            routes.push(
              `${handler.method?.toUpperCase() ?? 'ALL'} ${join(prefix, path)} ${handler.name}`
            )
        }
        continue
      }
      const mount = mounts.get(layer)
      const next = join(prefix, mount ?? '')
      const router = (
        layer.handle.load ? await layer.handle.load() : layer.handle
      ) as { stack?: Layer[] }
      if (!router.stack) {
        routes.push(`USE ${next} ${layer.name}`)
        if (mount === undefined) guardsAll = true
        else answers.push(join(mount, '*'))
        continue
      }
      const inner = await walk(router.stack, next)
      if (layer.handle.load)
        lazyMounts.push({
          path: next,
          claims: layer.handle.claims ?? null,
          answers: inner,
        })
      if (inner === null) {
        if (mount === undefined) guardsAll = true
        else answers.push(join(mount, '*'))
      } else answers.push(...inner.map((path) => join(mount ?? '', path)))
    }
    return guardsAll ? null : answers
  }

  try {
    const built = (await build()) as { router?: { stack: Layer[] } }
    await walk((built.router ?? (built as { stack: Layer[] })).stack, '')
  } finally {
    proto.use = originalUse
  }
  return { routes, lazyMounts }
}

function join(prefix: string, path: string): string {
  const joined = `${prefix.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
  return joined.replace(/(.)\/+$/, '$1')
}
