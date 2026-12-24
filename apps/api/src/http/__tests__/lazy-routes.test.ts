import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import express from 'express'
import request from 'supertest'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../../application.js'
import { readRoutes, type LazyMount } from '../../test/route-list.js'
import { errorHandler } from '../error-handler.js'
import { claimMatcher, lazyRouter } from '../lazy-router.js'

// Building the app with every router loaded takes a while on a cold cache.
const SLOW = 120_000

beforeEach(() => {
  vi.stubEnv('PROJECTS_PORTAL_AUTHOR_USER_ID', '')
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('lazy route mounting', () => {
  // The snapshot was taken from the routes before they were mounted lazily.
  // Add a route to it with `vitest run src/http/__tests__/lazy-routes -u`.
  it(
    'keeps every route, guard and their order',
    async () => {
      const { routes } = await readRoutes(() => createApp())
      await expect(onePerRoute(routes)).toMatchFileSnapshot(
        './route-list.snapshot.txt'
      )
    },
    SLOW
  )

  it(
    'claims every path that a router on a shared mount answers',
    async () => {
      vi.stubEnv('PROJECTS_PORTAL_AUTHOR_USER_ID', 'usr_portal_author')
      const { lazyMounts } = await readRoutes(() => createApp())
      const unclaimed = lazyMounts.flatMap(({ path, claims, answers }) => {
        if (!claims) return []
        // A router that guards every path under the mount may not claim some.
        if (!answers) return [`${path}: guards every path`]
        const matches = claimMatcher(claims)
        return answers
          .filter((answer) => !samples(answer).every(matches))
          .map((answer) => `${path}: ${answer}`)
      })
      expect(unclaimed).toEqual([])
    },
    SLOW
  )

  it(
    'answers from each router on demand as it does with all of them loaded',
    async () => {
      // Built inside `readRoutes`, which has to see the mount paths.
      let loaded!: express.Express
      const { lazyMounts, routes } = await readRoutes(
        () => (loaded = createApp())
      )
      const onDemand = createApp()
      expect(lazyMounts.length).toBeGreaterThan(100)
      const unanswered: string[] = []
      for (const mount of lazyMounts) {
        const [method, path] = requestInto(mount, routes)
        const [first, expected] = [
          await request(onDemand)[method](path),
          await request(loaded)[method](path),
        ]
        expect([path, first.status, first.body]).toEqual([
          path,
          expected.status,
          expected.body,
        ])
        if (first.body?.error?.code === 'projects/not-found')
          unanswered.push(path)
      }
      // Nothing fell past its router to the application's not-found answer.
      expect(unanswered).toEqual([])
    },
    SLOW
  )

  it(
    'answers two first requests at once',
    async () => {
      const app = createApp()
      const issues = '/v1/organizations/org_1/issues'
      const answers = await Promise.all([
        request(app).get(issues),
        request(app).get(issues),
      ])
      expect(answers.map(({ status }) => status)).toEqual([401, 401])
    },
    SLOW
  )
})

describe('lazyRouter', () => {
  const answering = (name: string) => {
    const router = express.Router()
    router.get('/thing', (_req, res) => res.json({ name }))
    return router
  }
  const appWith = (mount: express.RequestHandler) => {
    const app = express()
    app.use(mount)
    app.use(errorHandler)
    return app
  }

  it('shares no pending load between two first requests', async () => {
    const releases: Array<() => void> = []
    const create = vi.fn(async () => {
      const name = `router ${releases.length + 1}`
      await new Promise<void>((release) => releases.push(release))
      return answering(name)
    })
    const app = appWith(lazyRouter(create))

    const both = Promise.all([
      request(app).get('/thing'),
      request(app).get('/thing'),
    ])
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    releases.forEach((release) => release())

    const [first, second] = await both
    expect(create).toHaveBeenCalledTimes(2)
    expect([first.status, second.status]).toEqual([200, 200])
    expect(first.body).toEqual(second.body)
    await request(app).get('/thing').expect(200)
    expect(create).toHaveBeenCalledTimes(2)
  })

  it('answers the usual server error when a load fails, then loads again', async () => {
    const create = vi
      .fn(async () => answering('second try'))
      .mockRejectedValueOnce(new Error('module did not load'))
    const app = appWith(lazyRouter(create))

    const failed = await request(app).get('/thing')
    expect(failed.status).toBe(500)
    expect(failed.body.error.code).toBe('projects/internal-error')

    const next = await request(app).get('/thing')
    expect(next.body).toEqual({ name: 'second try' })
  })

  it('leaves a router unloaded for a path it does not claim', async () => {
    const create = vi.fn(async () => answering('claimed'))
    const app = appWith(lazyRouter(create, ['thing']))

    await request(app).get('/other').expect(404)
    await request(app).get('/thing/below').expect(404)
    expect(create).not.toHaveBeenCalled()

    // Express ignores case and a trailing slash, and so does a claim.
    await request(app).get('/THING/').expect(200)
  })

  it('matches exact, parameter, open and root claims', () => {
    const matches = claimMatcher(['/', ':/traces', 'runtime/runs/*'])
    expect(['/', '/iss_1/traces', '/runtime/runs/a/b'].map(matches)).toEqual([
      true,
      true,
      true,
    ])
    expect(['/iss_1', '/iss_1/traces/x', '/runtime'].map(matches)).toEqual([
      false,
      false,
      false,
    ])
  })
})

describe('start-up imports', () => {
  const src = resolve(import.meta.dirname, '../..')
  // The modules the Worker's scheduled handler imports.
  const crons = [
    'modules/ai-catalog/ai-catalog.sync-job',
    'modules/work-handoffs/work-handoffs.expiry',
    'modules/agent-sessions/agent-session.service',
  ]

  it('names every module the crons import', () => {
    const worker = readFileSync(resolve(src, 'worker.ts'), 'utf8')
    const imported = [
      ...worker.matchAll(/import\('\.\/(modules\/[^']+)\.js'\)/g),
    ]
    expect(imported.map((match) => match[1]).sort()).toEqual([...crons].sort())
  })

  it.each(['application', ...crons])(
    '%s imports no route module before a request needs one',
    (entry) => {
      const routes = [...staticImports(resolve(src, `${entry}.ts`))]
        .map((file) => relative(src, file))
        .filter((file) => /^modules\/.*routes\.ts$/.test(file))
      expect(routes).toEqual([])
    }
  )
})

/** `METHOD path  handler,handler` per route, and one line per middleware. */
function onePerRoute(lines: string[]): string {
  const out: string[] = []
  for (const line of lines) {
    const [method, path, ...handler] = line.split(' ')
    const route = `${method} ${path}  `
    if (method !== 'USE' && out.at(-1)?.startsWith(route))
      out[out.length - 1] += `,${handler.join(' ')}`
    else out.push(method === 'USE' ? line : `${route}${handler.join(' ')}`)
  }
  return `${out.join('\n')}\n`
}

/** Request paths that a route or mount pattern answers. */
function samples(pattern: string): string[] {
  const parts = pattern.split('/').filter(Boolean)
  const open = parts.findIndex((part) => /[*{]/.test(part))
  const fixed = (open < 0 ? parts : parts.slice(0, open)).map((part) =>
    part.includes(':') ? 'x_1' : part
  )
  const exact = `/${fixed.join('/')}`
  return open < 0 ? [exact] : [exact, `${exact}/x_1/x_2`]
}

/** A request for a route that the router of a lazy mount serves. */
function requestInto({ path, answers }: LazyMount, routes: string[]) {
  const patterns = answers?.map((answer) =>
    `${path}/${answer}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1')
  )
  const [verb = 'GET', pattern = path] =
    routes
      .map((line) => line.split(' '))
      .find(([verb, at = '']) => {
        if (verb === 'USE') return false
        if (patterns) return patterns.includes(at)
        return at === path || at.startsWith(`${path}/`)
      }) ?? []
  // The Runs mounts put `/delivery` back in front of the path they receive.
  const requested = pattern.replace('/runs/delivery/', '/runs/')
  const [sample = '/'] = samples(requested)
  const method = verb.toLowerCase() as
    'get' | 'post' | 'put' | 'patch' | 'delete'
  return [method, sample] as const
}

/** The source files a file loads with it: no type or dynamic imports. */
function staticImports(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen
  seen.add(entry)
  const source = ts.createSourceFile(
    entry,
    readFileSync(entry, 'utf8'),
    ts.ScriptTarget.Latest
  )
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) &&
      !ts.isExportDeclaration(statement)
    )
      continue
    if (isTypeOnly(statement)) continue
    const specifier = statement.moduleSpecifier
    if (!specifier || !ts.isStringLiteral(specifier)) continue
    if (!specifier.text.startsWith('.')) continue
    const file = resolve(dirname(entry), specifier.text.replace(/\.js$/, '.ts'))
    if (existsSync(file)) staticImports(file, seen)
  }
  return seen
}

function isTypeOnly(statement: ts.ImportDeclaration | ts.ExportDeclaration) {
  if (ts.isExportDeclaration(statement)) return statement.isTypeOnly
  const clause = statement.importClause
  if (!clause) return false
  if (clause.isTypeOnly) return true
  const named = clause.namedBindings
  return (
    !clause.name &&
    !!named &&
    ts.isNamedImports(named) &&
    named.elements.length > 0 &&
    named.elements.every((element) => element.isTypeOnly)
  )
}
