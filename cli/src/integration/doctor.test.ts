import fs from 'node:fs'
import { createServer } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createFrameReader,
  encodeFrame,
  type DaemonRequest,
} from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../env.js'
import { runIntegrationCommand, type IntegrationIo } from './commands.js'
import { writeConnectCredentials, writeCredentials } from './credentials.js'
import { renderCheck, runDoctor } from './doctor.js'
import type { HookSessionApi } from './hook-client.js'
import { runHook } from './hook-run.js'
import * as fleetReader from '../daemon/fleet-read.js'

const tempDirs: string[] = []

function makeTempDir(prefix = 'eight76-doctor-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

const envFor = (homeDir: string): HostEnvironment => ({
  homeDir,
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
})

const CANONICAL_CHARTER = [
  '<!-- BEGIN:876-ecosystem (synced from 876-projects; edit there, then run eight76 guidance sync) -->',
  '',
  '## 876 ecosystem rules',
  '',
  'Presence first.',
  '',
  '<!-- END:876-ecosystem -->',
].join('\n')

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

it('warns when Codex auth.json is linked to a shared file', async () => {
  const homeDir = makeTempDir()
  const codexHome = path.join(homeDir, '.codex')
  fs.mkdirSync(codexHome)
  const shared = path.join(homeDir, 'shared-auth.json')
  fs.writeFileSync(shared, 'synthetic')
  fs.symlinkSync(shared, path.join(codexHome, 'auth.json'))
  const checks = await runDoctor(envFor(homeDir), undefined, undefined, null, {
    env: {},
  })
  expect(checks.find((check) => check.name === 'codex device sign-in')).toEqual(
    {
      name: 'codex device sign-in',
      ok: false,
      warning: true,
      detail:
        'Possible shared or copied auth.json. Sign in separately with codex login --device-auth.',
    }
  )
})

it('does not call auth.json shared because the home folder is a link', async () => {
  const realHome = makeTempDir()
  const homeDir = path.join(makeTempDir(), 'home')
  fs.symlinkSync(realHome, homeDir)
  fs.mkdirSync(path.join(homeDir, '.codex'))
  fs.writeFileSync(path.join(homeDir, '.codex', 'auth.json'), 'synthetic')
  const checks = await runDoctor(envFor(homeDir), undefined, undefined, null, {
    env: {},
  })
  expect(
    checks.find((check) => check.name === 'codex device sign-in')
  ).toMatchObject({ ok: true })
})

it('warns when the whole Codex folder is a link', async () => {
  const homeDir = makeTempDir()
  const shared = makeTempDir()
  fs.writeFileSync(path.join(shared, 'auth.json'), 'synthetic')
  fs.symlinkSync(shared, path.join(homeDir, '.codex'))
  const checks = await runDoctor(envFor(homeDir), undefined, undefined, null, {
    env: {},
  })
  expect(
    checks.find((check) => check.name === 'codex device sign-in')
  ).toMatchObject({ ok: false })
})

it('gives per-machine sign-in guidance when configuring Codex', async () => {
  const homeDir = makeTempDir()
  const lines: string[] = []
  const io: IntegrationIo = {
    log: (msg) => void lines.push(msg),
    ask: async () => '',
    readStdin: async () => '',
    stdinIsTTY: false,
    env: {},
    cwd: homeDir,
  }
  expect(
    await runIntegrationCommand(
      'setup',
      ['--harness', 'codex'],
      envFor(homeDir),
      io
    )
  ).toBe(0)
  expect(lines.join('\n')).toContain(
    'sign in separately on this machine with codex login --device-auth. Never copy or sync auth.json between machines.'
  )
})

it('reports when the fleet cannot verify a regular Codex auth file', async () => {
  const homeDir = makeTempDir()
  const codexHome = path.join(homeDir, '.codex')
  fs.mkdirSync(codexHome)
  fs.writeFileSync(path.join(codexHome, 'auth.json'), 'synthetic')
  const checks = await runDoctor(envFor(homeDir), undefined, undefined, null, {
    env: {},
  })
  expect(
    checks.find((check) => check.name === 'codex device sign-in')
  ).toMatchObject({
    warning: true,
    detail: expect.stringContaining('Fleet comparison unavailable.'),
  })
})

it('warns about matching Codex auth file metadata on another machine', async () => {
  const homeDir = makeTempDir()
  const codexHome = path.join(homeDir, '.codex')
  fs.mkdirSync(codexHome)
  const auth = path.join(codexHome, 'auth.json')
  fs.writeFileSync(auth, 'synthetic')
  await writeCredentials(homeDir, {
    apiUrl: 'https://projects.test',
    projectsApiUrl: 'https://projects.test',
    apiKey: '876_sk_saved',
    organizationId: 'org_1',
    userId: 'user_1',
  })
  fs.mkdirSync(path.join(homeDir, '.876'), { recursive: true })
  fs.writeFileSync(
    path.join(homeDir, '.876', 'machine-id'),
    '550e8400-e29b-41d4-a716-446655440000'
  )
  vi.spyOn(fleetReader, 'readFleetStatus').mockResolvedValue({
    ok: true,
    fleet: {
      object: 'fleet',
      accounts: [],
      suspendedRoutes: [],
      protectedRules: [],
      machines: [
        {
          object: 'machine',
          id: 'other',
          label: 'other-machine',
          role: 'agents',
          online: true,
          draining: false,
          sampledAt: null,
          lastHeartbeatAt: null,
          snapshot: null,
          learnedLimits: [],
          agents: [],
          stopCandidates: [],
          cleanup: null,
          inventories: {
            refreshedAt: 1,
            tools: [],
            checkouts: [],
            credentials: [
              {
                path: '/home/other/.codex/auth.json',
                exists: true,
                mtime: Math.floor(fs.statSync(auth).mtimeMs / 1000),
              },
            ],
          },
        },
      ],
    },
  })
  const checks = await runDoctor(
    envFor(homeDir),
    async () => Response.json({}),
    undefined,
    null,
    { env: {} }
  )
  expect(
    checks.find((check) => check.name === 'codex device sign-in')
  ).toMatchObject({
    ok: false,
    warning: true,
    detail: expect.stringContaining(
      'Possible shared or copied auth.json on other-machine'
    ),
  })
})

function makeProjectResponse(
  projects: Array<{ id: string; key: string; name: string }>
) {
  return new Response(
    JSON.stringify({
      data: {
        object: 'list',
        data: projects.map((p) => ({
          id: p.id,
          object: 'projects.project',
          tenantId: 'ten_1',
          key: p.key,
          slug: p.key.toLowerCase(),
          name: p.name,
          status: 'active',
          health: 'no-signal',
          priority: 'none',
          leadUserId: null,
          leadMembershipId: null,
          startDate: null,
          targetDate: null,
          startDatePrecision: 'day',
          targetDatePrecision: 'day',
          description: null,
          revision: 1,
          nextIssueNumber: 1,
          customerId: null,
          defaultWorkItemTypeId: null,
          position: 0,
          memberCount: 1,
          customFields: [],
          archivedAt: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
        })),
        has_more: false,
        total_count: projects.length,
        url: '/v1/organizations/org_1/projects',
      },
      error: null,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  )
}

async function seedConnectHome(homeDir: string, nowSeconds: number) {
  await writeConnectCredentials(homeDir, {
    origin: 'https://projects.test',
    clientId: 'projects-cli',
    organizationId: 'org_1',
    projectsApiUrl: 'https://projects.test',
    tokenEndpoint: 'https://projects.test/token',
    issuedAt: nowSeconds - 5,
    tokens: {
      accessToken: 'at_live',
      refreshToken: 'rt_live',
      tokenType: 'Bearer',
      expiresAt: nowSeconds + 900,
    },
  })
}

describe('doctor checks repo-local MCP configuration', () => {
  it.each([true, false])(
    'only warns for mismatches (stale = %s)',
    async (stale) => {
      const homeDir = makeTempDir()
      const repo = makeTempDir()
      const mcpDir = path.join(repo, 'mcp')
      fs.mkdirSync(mcpDir)
      fs.writeFileSync(path.join(mcpDir, 'package.json'), '{}')
      const stored = {
        apiUrl: 'https://projects.test',
        projectsApiUrl: 'https://projects.test',
        apiKey: '876_sk_saved',
        organizationId: 'org_1',
        userId: '',
      }
      await writeCredentials(homeDir, stored)
      const dotenvPath = path.join(mcpDir, '.env')
      fs.writeFileSync(
        dotenvPath,
        [
          `export API_URL="${stale ? 'https://old-api.test' : stored.apiUrl}/"`,
          `PROJECTS_API_URL='${stale ? 'https://old-projects.test' : stored.projectsApiUrl}'`,
          `API_876_SECRET_KEY=${stale ? '876_sk_old' : stored.apiKey} # local key`,
        ].join('\n')
      )
      const checks = await runDoctor(
        envFor(homeDir),
        async () => Response.json({}),
        undefined,
        null,
        { cwd: mcpDir, env: {} }
      )
      const check = checks.find((item) => item.name === 'mcp .env')
      if (!stale) {
        expect(check).toBeUndefined()
        return
      }
      expect(check).toMatchObject({ ok: true, warning: true })
      const rendered = renderCheck(check!)
      expect(rendered).toContain('WARN mcp .env')
      expect(rendered).toContain(dotenvPath)
      expect(rendered).toContain(
        'API_URL, PROJECTS_API_URL, API_876_SECRET_KEY'
      )
      expect(rendered).not.toContain('876_sk_')
    }
  )
})

describe('doctor checks the active MCP organization', () => {
  it('fails for a stale inherited organization but allows an explicit launcher', async () => {
    const homeDir = makeTempDir()
    await writeCredentials(homeDir, {
      apiUrl: 'https://projects.test',
      projectsApiUrl: 'https://projects.test',
      apiKey: '876_sk_saved',
      organizationId: 'org_current',
      userId: '',
    })
    const check = async (env: Record<string, string>) =>
      (await runDoctor(envFor(homeDir), async () => Response.json({}), undefined, null, { env }))
        .find(({ name }) => name === 'mcp organization')
    const stale = await check({ PROJECTS_ORGANIZATION_ID: 'org_stale' })
    expect(stale).toMatchObject({ ok: false })
    expect(renderCheck(stale!)).toContain('PROJECTS_ORGANIZATION_ID differs')
    expect(await check({ PROJECTS_ORGANIZATION_ID: ' org_current ' })).toBeUndefined()
    expect(await check({
      PROJECTS_ORGANIZATION_ID: 'org_stale', PROJECTS_DELEGATION_TOKEN: 'pjdt_explicit',
    })).toBeUndefined()
  })
})

describe('doctor checks inherited MCP keys', () => {
  it.each([
    ['876_sk_old_internal', '876_sk_saved', ['PROJECTS_INTERNAL_KEY']],
    ['876_sk_saved', '876_sk_old_launcher', ['API_876_SECRET_KEY']],
    [
      '876_sk_old_internal',
      '876_sk_old_launcher',
      ['PROJECTS_INTERNAL_KEY', 'API_876_SECRET_KEY'],
    ],
    [' 876_sk_saved ', '   ', []],
  ])(
    'warns only for mismatched environment keys (%#)',
    async (internal, launcher, names) => {
      const homeDir = makeTempDir()
      await writeCredentials(homeDir, {
        apiUrl: 'https://projects.test',
        projectsApiUrl: 'https://projects.test',
        apiKey: '876_sk_saved',
        organizationId: 'org_1',
        userId: '',
      })
      const checks = await runDoctor(
        envFor(homeDir),
        async () => Response.json({}),
        undefined,
        null,
        { env: { PROJECTS_INTERNAL_KEY: internal, API_876_SECRET_KEY: launcher } }
      )
      const check = checks.find(({ name }) => name === 'mcp environment')
      if (names.length === 0) {
        expect(check).toBeUndefined()
        return
      }
      expect(check).toMatchObject({ ok: true, warning: true })
      expect(renderCheck(check!)).toBe(
        `WARN mcp environment: Saved key in credentials.json differs from the environment for ${names.join(', ')}.`
      )
    }
  )
})

describe('doctor project manifest and charter block checks', () => {
  it.each([302, 402, 503])(
    'reports HTTP %i as a failed Projects API check',
    async (status) => {
      const homeDir = makeTempDir()
      await writeCredentials(homeDir, {
        apiKey: '876_sk_test',
        apiUrl: 'https://projects.test',
        projectsApiUrl: 'https://projects.test',
        organizationId: 'org_1',
        userId: '',
      })
      const fetchMock: typeof fetch = async () =>
        new Response('hosting response', { status })
      const checks = await runDoctor(
        envFor(homeDir),
        fetchMock,
        undefined,
        null,
        { cwd: homeDir }
      )
      const check = checks.find(({ name }) => name === 'projects api')
    expect(check).toMatchObject({ ok: false, detail: expect.stringContaining('https://projects.test') })
    expect(check?.detail).toContain(String(status))
    if (status >= 400) expect(check?.detail).toContain('eight76 login --url <url>')
      expect(renderCheck(check!)).toMatch(/^FAIL/)
      const io: IntegrationIo = {
        log: () => {},
        ask: async () => '',
        readStdin: async () => '',
        stdinIsTTY: false,
        fetch: fetchMock,
        env: {},
        cwd: homeDir,
      }
      expect(
        await runIntegrationCommand('doctor', [], envFor(homeDir), io)
      ).toBe(1)
    }
  )
  it('passes both checks when manifest is valid, project exists, and charter block matches canonical', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    const nestedDir = path.join(repoDir, 'packages', 'sub')
    const canonicalDir = makeTempDir('canonical-')
    const canonicalPath = path.join(canonicalDir, 'charter-block.md')
    fs.mkdirSync(path.join(repoDir, '.876'), { recursive: true })
    fs.mkdirSync(nestedDir, { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_1',
        project: 'PROJ',
        profile: 'standard-development',
      }),
      'utf8'
    )
    fs.writeFileSync(
      path.join(repoDir, 'AGENTS.md'),
      `# Test Repo\n\n${CANONICAL_CHARTER}\n`,
      'utf8'
    )
    fs.writeFileSync(canonicalPath, CANONICAL_CHARTER + '\n', 'utf8')

    const now = 1700000000
    await seedConnectHome(homeDir, now)

    const fetchMock = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/v1/organizations/org_1/projects')) {
        return makeProjectResponse([
          { id: 'prj_proj', key: 'PROJ', name: '876 Projects' },
        ])
      }
      return new Response(JSON.stringify({ commit: 'abc1234' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch

    const checks = await runDoctor(envFor(homeDir), fetchMock, () => now, null, {
      cwd: nestedDir,
      canonicalCharterPath: canonicalPath,
    })

    const manifestCheck = checks.find((c) => c.name === 'project manifest')
    const charterCheck = checks.find((c) => c.name === 'charter block')
    expect(manifestCheck).toEqual({
      name: 'project manifest',
      ok: true,
      detail: 'PROJ (876 Projects) in org_1 (profile standard-development)',
    })
    expect(charterCheck).toEqual({
      name: 'charter block',
      ok: true,
      detail: `present and matches canonical (${canonicalPath})`,
    })
  })

  it.each(['connect', 'login'] as const)(
    'reports a manifest organization mismatch for active %s credentials',
    async (mode) => {
      const homeDir = makeTempDir('home-')
      const repoDir = makeTempDir('repo-')
      const manifestPath = path.join(repoDir, '.876', 'project.json')
      fs.mkdirSync(path.dirname(manifestPath))
      fs.writeFileSync(
        manifestPath,
        JSON.stringify({
          organization: 'org_other',
          project: 'PROJ',
          profile: 'standard-development',
        })
      )
      const now = 1700000000
      if (mode === 'connect') {
        await seedConnectHome(homeDir, now)
      } else {
        await writeCredentials(homeDir, {
          apiKey: '876_sk_test',
          apiUrl: 'https://projects.test',
          projectsApiUrl: 'https://projects.test',
          organizationId: 'org_1',
          userId: 'usr_1',
        })
      }
      const projectLookups: string[] = []
      const fetchMock: typeof fetch = async (input) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes('/v1/organizations/')) projectLookups.push(url)
        return Response.json({ commit: 'abc1234' })
      }

      const checks = await runDoctor(
        envFor(homeDir),
        fetchMock,
        () => now,
        null,
        { cwd: repoDir, env: {} }
      )

      const check = checks.find(({ name }) => name === 'project manifest')
      expect(check?.ok).toBe(false)
      expect(check?.detail).toContain(
        `organization mismatch in ${manifestPath}`
      )
      expect(check?.detail).toContain('the manifest uses org_other')
      expect(check?.detail).toContain('the active credential uses org_1')
      expect(check?.detail).toContain(
        `Set the manifest's "organization" to org_1`
      )
      expect(projectLookups).toEqual([])
    }
  )

  it('fails project manifest when missing, invalid, or referencing a non-existent project', async () => {
    const homeDir = makeTempDir('home-')
    const now = 1700000000
    await seedConnectHome(homeDir, now)

    const fetchMock = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('/v1/organizations/org_1/projects')) {
        return makeProjectResponse([
          { id: 'prj_proj', key: 'PROJ', name: '876 Projects' },
        ])
      }
      return new Response('', { status: 200 })
    }) as typeof fetch

    // Missing manifest
    const emptyRepo = makeTempDir('empty-')
    fs.mkdirSync(path.join(emptyRepo, '.git'), { recursive: true })
    const missingChecks = await runDoctor(
      envFor(homeDir),
      fetchMock,
      () => now,
      null,
      { cwd: emptyRepo, canonicalCharterPath: null }
    )
    expect(
      missingChecks.find((c) => c.name === 'project manifest')
    ).toMatchObject({
      ok: false,
      detail: expect.stringContaining('missing (.876/project.json not found)'),
    })

    // Invalid manifest
    fs.mkdirSync(path.join(emptyRepo, '.876'), { recursive: true })
    fs.writeFileSync(
      path.join(emptyRepo, '.876', 'project.json'),
      JSON.stringify({ organization: 'org_1', project: '' }),
      'utf8'
    )
    const invalidChecks = await runDoctor(
      envFor(homeDir),
      fetchMock,
      () => now,
      null,
      { cwd: emptyRepo, canonicalCharterPath: null }
    )
    expect(
      invalidChecks.find((c) => c.name === 'project manifest')
    ).toMatchObject({
      ok: false,
      detail: expect.stringContaining('invalid'),
    })

    // Unknown project in API
    fs.writeFileSync(
      path.join(emptyRepo, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_1',
        project: 'NOPE',
        profile: 'standard-development',
      }),
      'utf8'
    )
    const unknownProjectChecks = await runDoctor(
      envFor(homeDir),
      fetchMock,
      () => now,
      null,
      { cwd: emptyRepo, canonicalCharterPath: null }
    )
    expect(
      unknownProjectChecks.find((c) => c.name === 'project manifest')
    ).toMatchObject({
      ok: false,
      detail: expect.stringContaining('project "NOPE" not found in organization org_1'),
    })
  })

  it('fails charter block when missing or differing from canonical, and passes when canonical is unreachable', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    const canonicalDir = makeTempDir('canonical-')
    const canonicalPath = path.join(canonicalDir, 'charter-block.md')
    fs.writeFileSync(canonicalPath, CANONICAL_CHARTER + '\n', 'utf8')

    const fetchMock = (async () => new Response('', { status: 200 })) as typeof fetch

    // Missing AGENTS.md
    const missingFile = await runDoctor(envFor(homeDir), fetchMock, undefined, null, {
      cwd: repoDir,
      canonicalCharterPath: canonicalPath,
    })
    expect(missingFile.find((c) => c.name === 'charter block')).toMatchObject({
      ok: false,
      detail: expect.stringContaining('AGENTS.md not found'),
    })

    // AGENTS.md without charter block
    fs.writeFileSync(path.join(repoDir, 'AGENTS.md'), '# Only local text\n', 'utf8')
    const missingBlock = await runDoctor(envFor(homeDir), fetchMock, undefined, null, {
      cwd: repoDir,
      canonicalCharterPath: canonicalPath,
    })
    expect(missingBlock.find((c) => c.name === 'charter block')).toMatchObject({
      ok: false,
      detail: expect.stringContaining('missing 876-ecosystem charter block'),
    })

    // Drifted charter block
    fs.writeFileSync(
      path.join(repoDir, 'AGENTS.md'),
      `# Repo\n\n${CANONICAL_CHARTER.replace('Presence first.', 'Presence maybe.')}\n`,
      'utf8'
    )
    const drifted = await runDoctor(envFor(homeDir), fetchMock, undefined, null, {
      cwd: repoDir,
      canonicalCharterPath: canonicalPath,
    })
    expect(drifted.find((c) => c.name === 'charter block')).toMatchObject({
      ok: false,
      detail: `AGENTS.md charter block differs from canonical (${canonicalPath}); copy the block from the canonical file`,
    })

    // Canonical unreachable, charter block present -> ok: true
    const unreachable = await runDoctor(envFor(homeDir), fetchMock, undefined, null, {
      cwd: repoDir,
      canonicalCharterPath: null,
    })
    expect(unreachable.find((c) => c.name === 'charter block')).toMatchObject({
      ok: true,
      detail: expect.stringContaining('canonical charter file not reachable'),
    })
  })

  it('wires eight76 doctor through runIntegrationCommand with io.cwd', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true })
    const lines: string[] = []
    const io: IntegrationIo = {
      log: (msg) => void lines.push(msg),
      ask: async () => '',
      readStdin: async () => '',
      stdinIsTTY: false,
      env: {},
      cwd: repoDir,
      fetch: (async () => new Response('', { status: 200 })) as typeof fetch,
    }
    const code = await runIntegrationCommand('doctor', [], envFor(homeDir), io)
    expect(code).toBe(1)
    const output = lines.join('\n')
    expect(output).toContain('FAIL project manifest:')
    expect(output).toContain('FAIL charter block:')
    // The top-level doctor (not only `mcp doctor`) reports worker headroom.
    expect(output).toContain('Worker headroom:')
  })

  it('passes io.env to headroom lookup instead of reading ambient process.env', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    const customDaemonDir = makeTempDir('daemon-')
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true })
    const socketPath = path.join(customDaemonDir, 'daemon.sock')
    let statusCalls = 0
    const server = createServer((socket) => {
      const reader = createFrameReader((line) => {
        const req = JSON.parse(line) as DaemonRequest
        if (req.method === 'status') {
          statusCalls += 1
          socket.write(
            encodeFrame({
              id: req.id,
              result: {
                headroom: {
                  workers: 1,
                  maxWorkers: 3,
                  availableMb: 3072,
                },
              },
            })
          )
        }
      })
      socket.on('data', reader)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, resolve)
    })
    try {
      const lines: string[] = []
      const io: IntegrationIo = {
        log: (msg) => void lines.push(msg),
        ask: async () => '',
        readStdin: async () => '',
        stdinIsTTY: false,
        env: { PROJECTS_DAEMON_DIR: customDaemonDir },
        cwd: repoDir,
        fetch: (async () => new Response('', { status: 200 })) as typeof fetch,
      }
      await runIntegrationCommand('doctor', [], envFor(homeDir), io)
      expect(statusCalls).toBe(1)
      expect(lines.join('\n')).toContain(
        'Worker headroom: workers 1 of 3, 3072 MB available (local daemon sample, time unknown)'
      )
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})

describe('CLI hook session start resolves project from .876/project.json', () => {
  it('uses .876/project.json project when no env project is set', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    const nestedDir = path.join(repoDir, 'src')
    fs.mkdirSync(path.join(repoDir, '.876'), { recursive: true })
    fs.mkdirSync(nestedDir, { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_1',
        project: 'INV',
        profile: 'standard-development',
      }),
      'utf8'
    )

    const started: unknown[] = []
    const api: HookSessionApi = {
      async start(input) {
        started.push(input)
        return { id: 'ses_manifest_1' }
      },
      async update() {},
      async listWorkers() {
        return []
      },
      async isOpen() {
        return true
      },
      async unseenNotices() {
        return []
      },
      async markNoticesSeen() {
        return []
      },
      async end() {},
      async connected() {},
      async recover() {},
    }

    await runHook(
      'codex',
      'PostToolUse',
      JSON.stringify({
        session_id: 'manifest-session',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'Implement', status: 'in_progress' }] },
      }),
      { homeDir, env: {}, cwd: nestedDir, api }
    )

    expect(started[0]).toMatchObject({ projectKey: 'INV' })
  })

  it('hook does not fall back to credentials when manifest is invalid', async () => {
    const homeDir = makeTempDir('home-')
    const repoDir = makeTempDir('repo-')
    fs.mkdirSync(path.join(repoDir, '.876'), { recursive: true })
    fs.writeFileSync(
      path.join(repoDir, '.876', 'project.json'),
      '{not valid json',
      'utf8'
    )
    await writeCredentials(homeDir, {
      apiKey: '876_sk_test',
      apiUrl: 'https://projects.test',
      projectsApiUrl: 'https://projects.test',
      organizationId: 'org_1',
      userId: 'usr_1',
      projectKey: 'CRED',
    })

    const started: unknown[] = []
    const api: HookSessionApi = {
      async start(input) {
        started.push(input)
        return { id: 'ses_should_not_start' }
      },
      async update() {},
      async listWorkers() {
        return []
      },
      async isOpen() {
        return true
      },
      async unseenNotices() {
        return []
      },
      async markNoticesSeen() {
        return []
      },
      async end() {},
      async connected() {},
      async recover() {},
    }

    const output = await runHook(
      'codex',
      'PostToolUse',
      JSON.stringify({
        session_id: 'invalid-manifest-session',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'Implement', status: 'in_progress' }] },
      }),
      { homeDir, env: {}, cwd: repoDir, api }
    )

    expect(started).toEqual([])
    const parsed = JSON.parse(output) as {
      hookSpecificOutput?: { additionalContext?: string }
    }
    expect(parsed.hookSpecificOutput?.additionalContext).toContain(
      '.876/project.json invalid:'
    )
  })
})
