import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import express from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  guidanceArtifactSchema,
  guidanceRevisionSchema,
} from '@876/projects/guidance'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/projects/shared/core/service-auth/claims'
import { fakePrincipal } from '../../../test/fake-service-auth.js'
import type { DeliveryLibraryRouterHelpers } from '../delivery-library.routes.js'

const generatorMocks = vi.hoisted(() => ({
  listProjectPinnedResources: vi.fn(
    async (_clients: unknown, _orgId: string, projectId: string) => ({
      object: 'projects.delivery-library.project-pins',
      projectId,
      pinnedResources: [],
      pinIds: ['pin_1'],
    })
  ),
}))

vi.mock('../generator/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../generator/index.js')>()),
  listProjectPinnedResources: generatorMocks.listProjectPinnedResources,
}))

import { createDeliveryLibraryRouter } from '../delivery-library.routes.js'
import { createDeliveryLibraryGuidanceSource } from '../guidance-source.js'
import {
  type GuidanceAdminArtifactSummary,
  type GuidanceAdminClient,
  type GuidanceAdminRevisionSummary,
  indexDeliveryLibraryToProjects,
} from '../indexer.js'
import { loadDeliveryLibrary } from '../loader.js'
import { findForbiddenVersionKeys } from '../types.js'

const createdTempDirs: string[] = []

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  createdTempDirs.push(dir)
  return dir
}

function writeFileTree(root: string, files: Record<string, string>): void {
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(root, relPath)
    mkdirSync(join(fullPath, '..'), { recursive: true })
    writeFileSync(fullPath, content, 'utf8')
  }
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' }).trim()
}

function initGitRepo(
  dir: string,
  files: Record<string, string>
): { dir: string; sha: string } {
  writeFileTree(dir, files)
  runGit(dir, ['init', '-q'])
  runGit(dir, ['add', '-A'])
  runGit(dir, [
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@876.invalid',
    'commit',
    '-q',
    '-m',
    'init',
  ])
  return { dir, sha: runGit(dir, ['rev-parse', 'HEAD']) }
}

function createSampleLibraryFiles(
  overrides: Record<string, string> = {}
): Record<string, string> {
  return {
    'stacks/web-app.yaml': `
key: web-app
name: Web App Stack
summary: Strict TypeScript web app baseline.
runtime: Node.js 22 LTS
packageManager: pnpm
framework: Next.js
database: PostgreSQL
styling: Tailwind CSS
formsAndValidation: Zod + React Hook Form
emailTransport: Postmark
analyticsAndSeo: OpenGraph + Sitemap
hosting: Vercel
ciChecks:
  - pnpm typecheck
  - pnpm test
constraints:
  - Keep database writes behind API boundaries
exclusions:
  - No self-hosted microservices
`,
    'stacks/web-app.md': `# Web App Stack\n\nFollow server-first mutations and strict input validation.\n`,
    'starters/demo-starter/starter.yaml': `
key: demo-starter
name: Demo Starter
summary: Minimal MIT Next.js starter template.
stack: web-app
sourceUrl: https://example.com/demo-starter
sourceSubpath: null
license: MIT
upstreamCommitSha: 1234567890abcdef1234567890abcdef12345678
licenseNotice: MIT copyright notice included in LICENSE.md.
bootstrapPolicy: Copy template files cleanly without vendor lock-in.
clientRepoExpectations:
  - Separate client env secrets into deployment provider
includedAreas:
  - App router shell
customisationPoints:
  - Brand palette tokens
`,
    'starters/demo-starter/LICENSE.md': `MIT License\n\nPermission is hereby granted, free of charge.\n`,
    'skills/auth-skill/SKILL.md': `---
name: auth-skill
description: Configure session-based auth with server-side role checks.
---

# Auth Skill

## Architecture Rules
- Enforce permissions at API boundaries rather than UI visibility only.
- Store password hashes using a memory-hard KDF.

## Verification
- Run integration auth tests before launch.
`,
    'components/catalog.yaml': `
key: catalog
name: Product Catalog
summary: Read and manage structured items.
domain: commerce
dataContracts:
  entities:
    - CatalogItem
    - Category
uiStates:
  - empty
  - ready
integrations:
  - CMS
securityAndValidation:
  - Reject unvalidated slugs
acceptanceSignals:
  - Items render cleanly on mobile viewports
exclusions:
  - Multi-warehouse ERP sync
`,
    'quality/sec-baseline.md': `# Security Baseline

Verify essential controls before handoff.

## Checks
- [ ] Enforce organization isolation on every API query.
- [ ] Exclude secrets from client JavaScript bundles.
`,
    ...overrides,
  }
}

function sha256Of(text: string): string {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`
}

function createInMemoryGuidanceAdmin(): GuidanceAdminClient & {
  store: Map<
    string,
    {
      artifact: GuidanceAdminArtifactSummary & {
        kind: string
        sourcePath: string | null
        sourceRepositoryId: string | null
        sourceSyncedAt: number | null
      }
      revisions: Array<GuidanceAdminRevisionSummary & { bodyMarkdown: string }>
    }
  >
  calls: { create: number; draft: number; release: number }
} {
  const store = new Map<
    string,
    {
      artifact: GuidanceAdminArtifactSummary & {
        kind: string
        sourcePath: string | null
        sourceRepositoryId: string | null
        sourceSyncedAt: number | null
      }
      revisions: Array<GuidanceAdminRevisionSummary & { bodyMarkdown: string }>
    }
  >()
  const calls = { create: 0, draft: 0, release: 0 }
  let seq = 1

  return {
    store,
    calls,
    async retrieve(_org, slug) {
      const found = store.get(slug)
      if (!found) {
        return {
          data: null,
          error: {
            code: 'projects/guidance-not-found',
            message: `Guidance "${slug}" not found`,
            status: 404,
          },
        }
      }
      return {
        data: {
          artifact: { ...found.artifact },
          revisions: found.revisions.map((rev) => ({ ...rev })),
        },
        error: null,
      }
    },
    async create(_org, input) {
      calls.create += 1
      const artifact = {
        id: `art_${seq++}`,
        slug: input.slug,
        kind: input.kind,
        stableRevisionId: null,
        canaryRevisionId: null,
        sourceRevision: input.sourceRevision ?? null,
        sourceChecksum: input.sourceChecksum ?? null,
        sourcePath: input.sourcePath ?? null,
        sourceRepositoryId: input.sourceRepositoryId ?? null,
        sourceSyncedAt: input.sourceSyncedAt ?? null,
      }
      store.set(input.slug, { artifact, revisions: [] })
      return { data: { ...artifact }, error: null }
    },
    async draft(_org, slug, input) {
      calls.draft += 1
      const found = store.get(slug)
      if (!found) {
        return {
          data: null,
          error: { code: 'projects/guidance-not-found', status: 404 },
        }
      }
      const last = found.revisions[found.revisions.length - 1]
      if (last && last.bodyMarkdown === input.bodyMarkdown) {
        return { data: { drift: false, revision: null }, error: null }
      }
      const revision = {
        id: `rev_${seq++}`,
        revision: found.revisions.length + 1,
        bodyMarkdown: input.bodyMarkdown,
        checksum: sha256Of(input.bodyMarkdown),
      }
      found.revisions.push(revision)
      return {
        data: {
          drift: true,
          revision: { id: revision.id, revision: revision.revision },
        },
        error: null,
      }
    },
    async release(_org, slug, input) {
      calls.release += 1
      const found = store.get(slug)
      if (!found) {
        return {
          data: null,
          error: { code: 'projects/guidance-not-found', status: 404 },
        }
      }
      if (input.action === 'publish-canary') {
        if (found.artifact.canaryRevisionId !== input.expectedRevisionId) {
          return {
            data: null,
            error: {
              code: 'projects/conflict',
              message: 'Stale canary pointer',
            },
          }
        }
        found.artifact.canaryRevisionId = input.revisionId
      } else if (input.action === 'promote-stable') {
        if (found.artifact.canaryRevisionId !== input.revisionId) {
          return {
            data: null,
            error: {
              code: 'projects/canary-required',
              message: 'Must publish canary first',
            },
          }
        }
        if (found.artifact.stableRevisionId !== input.expectedRevisionId) {
          return {
            data: null,
            error: {
              code: 'projects/conflict',
              message: 'Stale stable pointer',
            },
          }
        }
        found.artifact.stableRevisionId = input.revisionId
      }
      return { data: { ...found.artifact }, error: null }
    },
  }
}

async function startTestApp(options: {
  moduleEnabled?: boolean
  scopeOk?: boolean
  scopeReason?: 'forbidden' | 'unauthenticated'
  workerAuth?: boolean
  authRole?: string
  authOrgId?: string
  sessionOrgId?: string
  deps?: Parameters<typeof createDeliveryLibraryRouter>[1]
}) {
  const app = express()
  if (
    options.workerAuth ||
    options.authRole ||
    options.authOrgId ||
    options.sessionOrgId
  ) {
    app.use((_req, res, next) => {
      if (options.workerAuth || options.authRole || options.authOrgId) {
        res.locals.projectsAuth = {
          role: options.workerAuth ? 'worker' : options.authRole,
          organizationId: options.authOrgId,
        }
      }
      if (options.sessionOrgId) {
        res.locals.session = { organizationId: options.sessionOrgId }
      }
      next()
    })
  }

  const helpers: DeliveryLibraryRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope: async () =>
      options.scopeOk === false
        ? { ok: false, reason: options.scopeReason ?? 'forbidden' }
        : { ok: true, principal: fakePrincipal() },
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules:
      (...modules) =>
      async (_req, res, next) => {
        if (options.moduleEnabled === false) {
          res.status(403).json({
            data: null,
            error: {
              code: 'projects/module-disabled',
              message: `Module(s) disabled: ${modules.join(', ')}`,
            },
          })
          return
        }
        next()
      },
  }

  const defaultLibraryRoot =
    options.deps?.libraryRoot ??
    initGitRepo(makeTempDir('dl-router-'), createSampleLibraryFiles()).dir
  app.use(
    '/v1/organizations/:organizationId/x/delivery-library',
    createDeliveryLibraryRouter(helpers, {
      ...options.deps,
      libraryRoot: defaultLibraryRoot,
    })
  )
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Unexpected address')
  }
  const baseUrl = `http://127.0.0.1:${address.port}`
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  }
}

describe('loadDeliveryLibrary & version ban', () => {
  it('loads a git-backed delivery-library directory and emits zero-version DTOs', async () => {
    const dir = makeTempDir('dl-sample-load-')
    initGitRepo(dir, createSampleLibraryFiles())
    const library = await loadDeliveryLibrary({ libraryRoot: dir })

    expect(Object.keys(library.stacks)).toEqual(['web-app'])
    expect(Object.keys(library.starters)).toEqual(['demo-starter'])
    expect(Object.keys(library.skills)).toEqual(['auth-skill'])
    expect(Object.keys(library.components)).toEqual(['catalog'])
    expect(Object.keys(library.quality)).toEqual(['sec-baseline'])
    expect(library.headCommitSha).toMatch(/^[a-f0-9]{40}$/)

    const starter = library.pinsByPath['starters/demo-starter/starter.yaml']
    expect(starter?.kind).toBe('starter')
    expect(Boolean(starter?.upstreamLicense)).toBe(true)
    for (const pin of Object.values(library.pinsByPath)) {
      expect(pin.checksum).toMatch(/^sha256:[a-f0-9]{64}$/)
      expect(pin.commitSha.length).toBeGreaterThan(0)
    }
    expect(
      Object.values(library.pinsByPath).some((pin) =>
        pin.path.startsWith('blueprints/')
      )
    ).toBe(false)
    expect(findForbiddenVersionKeys(library)).toEqual([])
  })

  it('rejects any version or schemaVersion field in YAML files or Zod parses', async () => {
    const dir = makeTempDir('dl-version-ban-')
    const files = createSampleLibraryFiles({
      'stacks/web-app.yaml': `${createSampleLibraryFiles()['stacks/web-app.yaml']}\nversion: 1\n`,
    })
    writeFileTree(dir, files)

    await expect(loadDeliveryLibrary({ libraryRoot: dir })).rejects.toThrow(
      /Forbidden version/
    )

    const nestedSchemaVersionDir = makeTempDir('dl-schema-version-ban-')
    writeFileTree(
      nestedSchemaVersionDir,
      createSampleLibraryFiles({
        'components/catalog.yaml': `${createSampleLibraryFiles()['components/catalog.yaml']}\nschemaVersion: 2\n`,
      })
    )
    await expect(
      loadDeliveryLibrary({ libraryRoot: nestedSchemaVersionDir })
    ).rejects.toThrow(/Forbidden version/)
  })

  it('rejects non-permissive starter licenses and missing cross-references', async () => {
    const gplDir = makeTempDir('dl-gpl-')
    writeFileTree(
      gplDir,
      createSampleLibraryFiles({
        'starters/demo-starter/starter.yaml': createSampleLibraryFiles()[
          'starters/demo-starter/starter.yaml'
        ].replace('license: MIT', 'license: GPL-3.0-only'),
      })
    )
    await expect(loadDeliveryLibrary({ libraryRoot: gplDir })).rejects.toThrow()

    const brokenRefDir = makeTempDir('dl-broken-ref-')
    writeFileTree(
      brokenRefDir,
      createSampleLibraryFiles({
        'starters/demo-starter/starter.yaml': createSampleLibraryFiles()[
          'starters/demo-starter/starter.yaml'
        ].replace('stack: web-app', 'stack: missing-stack'),
      })
    )
    await expect(
      loadDeliveryLibrary({ libraryRoot: brokenRefDir })
    ).rejects.toThrow(/missing stack/)
  })
})

describe('git commit SHA pinning & historical checkout', () => {
  it('resolves exact per-file git commit SHAs across two commits and checks out prior commitShaPin', async () => {
    const repoDir = makeTempDir('dl-git-repo-')
    const initialFiles = createSampleLibraryFiles()
    writeFileTree(repoDir, initialFiles)

    runGit(repoDir, ['init'])
    runGit(repoDir, ['config', 'user.name', 'Test Author'])
    runGit(repoDir, ['config', 'user.email', 'test@example.com'])
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'Initial delivery library baseline'])
    const sha1 = runGit(repoDir, ['rev-parse', 'HEAD'])
    expect(sha1).toMatch(/^[a-f0-9]{40}$/)

    const initialLoaded = await loadDeliveryLibrary({ libraryRoot: repoDir })
    expect(initialLoaded.headCommitSha).toBe(sha1)
    expect(initialLoaded.pinsByPath['components/catalog.yaml']?.commitSha).toBe(
      sha1
    )
    expect(initialLoaded.pinsByPath['stacks/web-app.yaml']?.commitSha).toBe(
      sha1
    )
    expect(initialLoaded.pinsByPath['components/catalog.yaml']?.checksum).toBe(
      sha256Of(readFileSync(join(repoDir, 'components/catalog.yaml'), 'utf8'))
    )

    // Modify only the component and auth skill in commit 2; stack remains at sha1
    writeFileSync(
      join(repoDir, 'components/catalog.yaml'),
      initialFiles['components/catalog.yaml'].replace(
        'Read and manage structured items.',
        'Updated read and manage structured items.'
      ),
      'utf8'
    )
    writeFileSync(
      join(repoDir, 'skills/auth-skill/SKILL.md'),
      `${initialFiles['skills/auth-skill/SKILL.md']}\n- Rotate signing secrets quarterly.\n`,
      'utf8'
    )
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'Update catalog component and auth skill'])
    const sha2 = runGit(repoDir, ['rev-parse', 'HEAD'])
    expect(sha2).not.toBe(sha1)

    const updatedLoaded = await loadDeliveryLibrary({ libraryRoot: repoDir })
    expect(updatedLoaded.headCommitSha).toBe(sha2)
    expect(updatedLoaded.pinsByPath['components/catalog.yaml']?.commitSha).toBe(
      sha2
    )
    expect(
      updatedLoaded.pinsByPath['skills/auth-skill/SKILL.md']?.commitSha
    ).toBe(sha2)
    expect(updatedLoaded.pinsByPath['stacks/web-app.yaml']?.commitSha).toBe(
      sha1
    )

    // Checkout old snapshot cleanly at commitShaPin = sha1 while working tree stays on sha2
    const checkedOutInitial = await loadDeliveryLibrary({
      libraryRoot: repoDir,
      commitShaPin: sha1,
    })
    expect(checkedOutInitial.headCommitSha).toBe(sha1)
    expect(checkedOutInitial.components.catalog?.summary).toBe(
      'Read and manage structured items.'
    )
    expect(
      checkedOutInitial.pinsByPath['components/catalog.yaml']?.commitSha
    ).toBe(sha1)

    // Uncommitted working tree changes downgrade both resource pin and headCommitSha honestly
    writeFileSync(
      join(repoDir, 'quality/sec-baseline.md'),
      `${initialFiles['quality/sec-baseline.md']}\n- [ ] Uncommitted dev edit.\n`,
      'utf8'
    )
    const dirtyLoaded = await loadDeliveryLibrary({ libraryRoot: repoDir })
    expect(
      dirtyLoaded.pinsByPath['quality/sec-baseline.md']?.commitSha
    ).toMatch(/^uncommitted-[a-f0-9]{16}$/)
    expect(dirtyLoaded.headCommitSha).toMatch(/^uncommitted-[a-f0-9]{16}$/)
    expect(dirtyLoaded.headCommitSha).not.toBe(sha2)
  })

  it('recomputes stack and starter checksums and commit SHAs when companion markdown or license files change', async () => {
    const repoDir = makeTempDir('dl-companion-repo-')
    const initialFiles = createSampleLibraryFiles()
    writeFileTree(repoDir, initialFiles)

    runGit(repoDir, ['init'])
    runGit(repoDir, ['config', 'user.name', 'Test Author'])
    runGit(repoDir, ['config', 'user.email', 'test@example.com'])
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'Initial delivery library'])
    const initialSha = runGit(repoDir, ['rev-parse', 'HEAD'])

    const initialLoaded = await loadDeliveryLibrary({ libraryRoot: repoDir })
    const initialStackPin = initialLoaded.pinsByPath['stacks/web-app.yaml']
    const initialStarterPin =
      initialLoaded.pinsByPath['starters/demo-starter/starter.yaml']

    writeFileSync(
      join(repoDir, 'stacks/web-app.md'),
      `${initialFiles['stacks/web-app.md']}\nKeep database transactions isolated per tenant.\n`,
      'utf8'
    )
    writeFileSync(
      join(repoDir, 'starters/demo-starter/LICENSE.md'),
      `${initialFiles['starters/demo-starter/LICENSE.md']}\nCopyright (c) Client Delivery.\n`,
      'utf8'
    )
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, [
      'commit',
      '-m',
      'Update stack companion markdown and starter license',
    ])
    const companionSha = runGit(repoDir, ['rev-parse', 'HEAD'])
    expect(companionSha).not.toBe(initialSha)

    const updatedLoaded = await loadDeliveryLibrary({ libraryRoot: repoDir })
    const updatedStackPin = updatedLoaded.pinsByPath['stacks/web-app.yaml']
    const updatedStarterPin =
      updatedLoaded.pinsByPath['starters/demo-starter/starter.yaml']

    expect(updatedStackPin?.commitSha).toBe(companionSha)
    expect(updatedStackPin?.checksum).not.toBe(initialStackPin?.checksum)
    expect(updatedStarterPin?.commitSha).toBe(companionSha)
    expect(updatedStarterPin?.checksum).not.toBe(initialStarterPin?.checksum)
    expect(updatedLoaded.pinsByPath['components/catalog.yaml']?.commitSha).toBe(
      initialSha
    )
  })
})

describe('createDeliveryLibraryGuidanceSource', () => {
  it('treats an absent optional checkout as no entries, but does not swallow a pinned checkout error', async () => {
    const absent = join(makeTempDir('dl-guidance-absent-'), 'delivery-library')
    const context = { organizationId: 'org_test', channel: 'stable' as const }
    await expect(
      createDeliveryLibraryGuidanceSource({ libraryRoot: absent }).entries(
        context
      )
    ).resolves.toEqual([])
    await expect(
      createDeliveryLibraryGuidanceSource({
        libraryRoot: absent,
        commitShaPin: 'a'.repeat(40),
      }).entries(context)
    ).rejects.toThrow()
  })

  it('keeps malformed contents visible when the optional checkout exists', async () => {
    const dir = makeTempDir('dl-guidance-malformed-')
    mkdirSync(join(dir, 'skills', 'missing-metadata'), { recursive: true })
    writeFileSync(
      join(dir, 'skills', 'missing-metadata', 'SKILL.md'),
      '# Not a valid skill'
    )
    const source = createDeliveryLibraryGuidanceSource({ libraryRoot: dir })
    await expect(
      source.entries({ organizationId: 'org_test', channel: 'stable' })
    ).rejects.toThrow(/frontmatter/)
  })

  it('emits valid GuidanceEntry records for skills, stacks, and quality with <= 120 card words', async () => {
    const { dir } = initGitRepo(
      makeTempDir('dl-guidance-src-'),
      createSampleLibraryFiles()
    )
    const source = createDeliveryLibraryGuidanceSource({ libraryRoot: dir })
    expect(source.id).toBe('delivery-library')

    const entries = await source.entries({
      organizationId: 'org_test',
      channel: 'stable',
    })
    const kinds = new Set(entries.map((e) => e.artifact.kind))
    expect(kinds).toEqual(new Set(['skill', 'guide', 'reference']))
    expect(entries.length).toBe(3)

    for (const entry of entries) {
      const parsed = {
        artifact: guidanceArtifactSchema.parse(entry.artifact),
        revision: guidanceRevisionSchema.parse(entry.revision),
      }
      expect(parsed.artifact.sourceMode).toBe('repository')
      expect(parsed.artifact.sourceRepositoryId).toBe('delivery-library')
      expect(parsed.artifact.status).toBe('published')
      expect(parsed.revision.enforcement).toBe('recommended')
      expect(parsed.revision.checksum).toMatch(/^sha256:[a-f0-9]{64}$/)
      expect(parsed.artifact.sourceChecksum).toBe(parsed.revision.checksum)
      expect(parsed.artifact.sourceSyncedAt).toBeTypeOf('number')
      expect(parsed.artifact.sourceSyncedAt!).toBeGreaterThan(1_700_000_000)
      expect(parsed.artifact.sourceSyncedAt!).toBeLessThan(10_000_000_000)

      const cardWords = [
        parsed.revision.card.summary,
        ...parsed.revision.card.rules,
      ]
        .join(' ')
        .trim()
        .split(/\s+/).length
      expect(cardWords).toBeLessThanOrEqual(120)
    }
  })
})

describe('indexDeliveryLibraryToProjects', () => {
  it('syncs guidance idempotently and updates revisions when git commits change', async () => {
    const repoDir = makeTempDir('dl-sync-repo-')
    const initialFiles = createSampleLibraryFiles()
    writeFileTree(repoDir, initialFiles)
    runGit(repoDir, ['init'])
    runGit(repoDir, ['config', 'user.name', 'Test Author'])
    runGit(repoDir, ['config', 'user.email', 'test@example.com'])
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'initial library snapshot'])
    const sha1 = runGit(repoDir, ['rev-parse', 'HEAD'])

    const guidanceAdmin = createInMemoryGuidanceAdmin()

    // Dry run plans without mutating
    const dryRunRes = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId: 'org_1', libraryRoot: repoDir, dryRun: true }
    )
    expect(dryRunRes.dryRun).toBe(true)
    expect(guidanceAdmin.calls.create).toBe(0)

    // Initial sync creates template + guidance artifacts
    const sync1 = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId: 'org_1', libraryRoot: repoDir }
    )
    expect(sync1.counts.guidanceCreated).toBe(3) // 1 skill + 1 stack + 1 quality
    expect('templates' in sync1).toBe(false)
    const authArtifact = guidanceAdmin.store.get(
      'delivery-library/skills/auth-skill'
    )?.artifact
    expect(authArtifact?.sourceRevision).toBe(sha1)
    expect(authArtifact?.sourceSyncedAt).toBeTypeOf('number')
    expect(authArtifact?.sourceSyncedAt ?? 0).toBeGreaterThan(1_700_000_000)
    expect(authArtifact?.sourceSyncedAt ?? 0).toBeLessThan(10_000_000_000)

    // Second sync at identical commit is strictly idempotent
    const prevDraft = guidanceAdmin.calls.draft
    const sync2 = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId: 'org_1', libraryRoot: repoDir }
    )
    expect(sync2.counts.guidanceUnchanged).toBe(3)
    expect(guidanceAdmin.calls.draft).toBe(prevDraft)

    // Commit 2 modifies skill only; updates skill guidance, leaves stack/quality unchanged
    writeFileSync(
      join(repoDir, 'skills/auth-skill/SKILL.md'),
      `${initialFiles['skills/auth-skill/SKILL.md']}\n- Audit session revocation daily.\n`,
      'utf8'
    )
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'update auth skill rules'])

    const sync3 = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId: 'org_1', libraryRoot: repoDir }
    )
    expect(sync3.counts.guidanceUpdated).toBe(1)
    expect(sync3.counts.guidanceUnchanged).toBe(2)
    const skillSync = sync3.guidance.find(
      (g) => g.slug === 'delivery-library/skills/auth-skill'
    )
    expect(skillSync?.action).toBe('updated')

    // Commit 3 modifies companion stack markdown; updates stack guidance, leaves skill/quality unchanged
    writeFileSync(
      join(repoDir, 'stacks/web-app.md'),
      `${initialFiles['stacks/web-app.md']}\nPrefer explicit idempotency keys on retries.\n`,
      'utf8'
    )
    runGit(repoDir, ['add', '.'])
    runGit(repoDir, ['commit', '-m', 'update stack companion guide'])

    const sync4 = await indexDeliveryLibraryToProjects(
      { guidanceAdmin },
      { organizationId: 'org_1', libraryRoot: repoDir }
    )
    expect(sync4.counts.guidanceUpdated).toBe(1)
    expect(sync4.counts.guidanceUnchanged).toBe(2)
    expect(
      sync4.guidance.find((g) => g.slug === 'delivery-library/stacks/web-app')
        ?.action
    ).toBe('updated')
  })
})

describe('createDeliveryLibraryRouter', () => {
  it('enforces module gate and permission scope for every role', async () => {
    const disabled = await startTestApp({ moduleEnabled: false })
    try {
      const res = await fetch(
        `${disabled.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(res.status).toBe(403)
      const body = (await res.json()) as { error: { code: string } }
      expect(body.error.code).toBe('projects/module-disabled')
    } finally {
      await disabled.close()
    }

    const forbidden = await startTestApp({
      moduleEnabled: true,
      scopeOk: false,
    })
    try {
      const res = await fetch(
        `${forbidden.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(res.status).toBe(403)
      const body = (await res.json()) as { error: { code: string } }
      expect(body.error.code).toBe('projects/forbidden')
    } finally {
      await forbidden.close()
    }

    const workerDenied = await startTestApp({
      moduleEnabled: true,
      scopeOk: false,
      workerAuth: true,
    })
    try {
      const res = await fetch(
        `${workerDenied.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(res.status).toBe(403)
    } finally {
      await workerDenied.close()
    }
  })

  it('does not let a worker write into another organization', async () => {
    const srv = await startTestApp({
      moduleEnabled: true,
      scopeOk: true,
      workerAuth: true,
      authOrgId: 'org_other',
    })
    try {
      const res = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ dryRun: true }),
        }
      )
      expect(res.status).toBe(403)
    } finally {
      await srv.close()
    }
  })

  it('exchanges the configured Projects credential and isolates it from caller headers', async () => {
    vi.stubEnv('LOCAL_SERVICE_KEY', 'configured-service-key-for-this-test')
    const fetchHost = vi.fn<typeof fetch>(async (url, init) => {
      const headers = new Headers(init?.headers)
      expect(init?.redirect).toBe('manual')
      expect(headers.get('authorization')).toBeNull()
      expect(headers.get('x-projects-actor-permissions')).toBeNull()
      expect(headers.get('x-actor-session-token')).toBeNull()
      if (new URL(String(url)).pathname === '/service-tokens') {
        expect(headers.get(API_KEY_HEADER)).toBe(
          'configured-service-key-for-this-test'
        )
        return Response.json({
          data: {
            object: 'service-token',
            accessToken: 'exchanged-token',
            tokenType: 'Bearer',
            expiresIn: 300,
            expiresAt: Math.floor(Date.now() / 1000) + 300,
            audience: 'projects',
            scopes: ['projects.platform.manage'],
            organizationId: null,
          },
          error: null,
        })
      }
      expect(headers.get(API_KEY_HEADER)).toBeNull()
      expect(headers.get(SERVICE_TOKEN_HEADER)).toBe('exchanged-token')
      expect(headers.get('x-request-id')).toBe('req_1')
      return Response.json({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: 0,
          url: new URL(String(url)).pathname,
        },
        error: null,
      })
    })
    const srv = await startTestApp({
      moduleEnabled: true,
      scopeOk: true,
      deps: {
        apiBaseUrl: 'http://projects.test',
        fetch: fetchHost,
      },
    })
    try {
      generatorMocks.listProjectPinnedResources.mockImplementationOnce(
        async (clients: unknown, orgId: string, projectId: string) => {
          const result = await (
            clients as {
              resourcePins: {
                list(o: string, p: string): Promise<{ error: unknown }>
              }
            }
          ).resourcePins.list(orgId, projectId)
          if (result.error) throw result.error
          return {
            object: 'projects.delivery-library.project-pins',
            projectId,
            pinnedResources: [],
            pinIds: [],
          }
        }
      )
      const response = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/projects/prj_1/pins`,
        {
          headers: {
            authorization: 'Bearer caller',
            [API_KEY_HEADER]: 'caller-key',
            [SERVICE_TOKEN_HEADER]: 'caller-token',
            'x-actor-session-token': 'unverified-session-token',
            'x-projects-actor-permissions': 'all',
            'x-request-id': 'req_1',
          },
        }
      )
      expect(response.status).toBe(200)
    } finally {
      await srv.close()
    }
    expect(fetchHost).toHaveBeenCalledTimes(2)
  })

  it('returns 401 projects/unauthorized when scope denial reports missing credentials', async () => {
    const unauthenticated = await startTestApp({
      moduleEnabled: true,
      scopeOk: false,
      scopeReason: 'unauthenticated',
    })
    try {
      const res = await fetch(
        `${unauthenticated.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(res.status).toBe(401)
      const body = (await res.json()) as { error: { code: string } }
      expect(body.error.code).toBe('projects/unauthorized')
    } finally {
      await unauthenticated.close()
    }
  })

  it('blocks operator-read writes with 403 while permitting read endpoints', async () => {
    const srv = await startTestApp({
      moduleEnabled: true,
      scopeOk: true,
      authRole: 'operator-read',
    })
    try {
      const getRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(getRes.status).toBe(200)

      const postRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ dryRun: true }),
        }
      )
      expect(postRes.status).toBe(403)
      const body = (await postRes.json()) as { error: { code: string } }
      expect(body.error.code).toBe('projects/forbidden')
    } finally {
      await srv.close()
    }
  })

  it('forbids requests whose active session or auth organizationId mismatches route organizationId', async () => {
    const mismatched = await startTestApp({
      moduleEnabled: true,
      scopeOk: true,
      sessionOrgId: 'org_other',
    })
    try {
      const res = await fetch(
        `${mismatched.baseUrl}/v1/organizations/org_1/x/delivery-library/resources`
      )
      expect(res.status).toBe(403)
      const body = (await res.json()) as { error: { code: string } }
      expect(body.error.code).toBe('projects/forbidden')
    } finally {
      await mismatched.close()
    }
  })

  it('fails closed with 503 when host client/URL is absent on mutating/pin endpoints while allowing dryRun & read routes', async () => {
    const prevEnv = process.env.PROJECTS_API_URL
    delete process.env.PROJECTS_API_URL

    const srv = await startTestApp({ moduleEnabled: true, scopeOk: true })
    try {
      const resList = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/resources?kind=skill`
      )
      expect(resList.status).toBe(200)

      const drySyncRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ dryRun: true }),
        }
      )
      expect(drySyncRes.status).toBe(200)

      const liveSyncRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ dryRun: false }),
        }
      )
      expect(liveSyncRes.status).toBe(503)
      expect(
        ((await liveSyncRes.json()) as { error: { code: string } }).error.code
      ).toBe('projects/delivery-library-host-unavailable')

      const pinsRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/projects/prj_1/pins`
      )
      expect(pinsRes.status).toBe(503)
      expect(
        ((await pinsRes.json()) as { error: { code: string } }).error.code
      ).toBe('projects/delivery-library-host-unavailable')
    } finally {
      if (prevEnv !== undefined) {
        process.env.PROJECTS_API_URL = prevEnv
      }
      await srv.close()
    }
  })

  it('routes /sync and /projects/:projectId/pins through projectsClient and rejects version keys in bodies', async () => {
    const guidanceAdmin = createInMemoryGuidanceAdmin()
    const srv = await startTestApp({
      deps: {
        projectsClient: {} as never,
        guidanceAdmin,
      },
    })
    try {
      const syncRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }
      )
      expect(syncRes.status).toBe(200)

      const badVersionRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/sync`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ version: 1 }),
        }
      )
      expect(badVersionRes.status).toBe(400)

      const pinsRes = await fetch(
        `${srv.baseUrl}/v1/organizations/org_1/x/delivery-library/projects/prj_generated_1/pins`
      )
      expect(pinsRes.status).toBe(200)
      expect(generatorMocks.listProjectPinnedResources).toHaveBeenCalledWith(
        expect.anything(),
        'org_1',
        'prj_generated_1'
      )
    } finally {
      await srv.close()
    }
  })
})
