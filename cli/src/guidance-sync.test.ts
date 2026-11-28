import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GuidanceForRepositoryItem } from '@876/projects'

import { runCli, type CliOutput } from './cli.js'
import type { DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import { commandGuidance, type GitRunner } from './guidance-archive.js'
import {
  commandGuidanceCheck,
  commandGuidanceDiff,
  commandGuidanceSync,
  findBrokenRelativeLinks,
  parseSharedFile,
  sha256Hex,
} from './guidance-sync.js'

const tempDirs: string[] = []

function makeTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eight76-guidance-sync-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function mockOutput(): CliOutput & { lines: string[] } {
  const lines: string[] = []
  return { lines, log: (msg: string) => void lines.push(msg) }
}

const fakeEnv: HostEnvironment = {
  homeDir: '/home/dev/fake-home',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
}

function makeItem(
  slug: string,
  revision: number,
  body: string,
  overrides: Partial<GuidanceForRepositoryItem> = {}
): GuidanceForRepositoryItem {
  const kind = overrides.kind ?? 'rule'
  return {
    guidanceId: `gdnc_${slug}`,
    slug,
    kind,
    scopeType: 'organization',
    scopeId: 'org_1',
    channel: 'stable',
    revisionId: `gdrv_${slug}_${revision}`,
    revision,
    targetPath:
      kind === 'rule'
        ? `.agents/rules/${slug}.md`
        : `.agents/skills/${slug}/SKILL.md`,
    body,
    sha256: sha256Hex(body),
    applicability: {
      workIntents: [],
      roles: [],
      executionPatterns: [],
      harnesses: [],
      modelDevelopers: [],
      modelFamilies: [],
      models: [],
      projects: [],
      repositories: [],
      recoveryOnly: false,
      paths: [],
      tools: [],
      errorCodes: [],
    },
    ...overrides,
  }
}

describe('guidance sync/check/diff CLI', () => {
  it('prints guidance help lines via commandGuidance and runCli', async () => {
    const out = mockOutput()
    expect(await commandGuidance(fakeEnv, out, ['--help'])).toBe(0)
    const help = out.lines.join('\n')
    expect(help).toContain('guidance sync [--channel canary]')
    expect(help).toContain('guidance check [--strict]')
    expect(help).toContain('guidance diff <slug>')
    expect(help).toContain('guidance diff --all [--json]')
    expect(help).toContain('guidance diff <slug> --propose-upstream')

    const cliOut = mockOutput()
    expect(await runCli(['guidance', '--help'], fakeEnv, cliOut)).toBe(0)
    expect(cliOut.lines.join('\n')).toContain(
      'guidance sync [--channel canary]'
    )
  })

  it('walks through Scenario B: sync, edit detection, behind detection, removal, local file preservation, check, diff, and propose-upstream', async () => {
    const repoDir = makeTempRepo()
    fs.mkdirSync(path.join(repoDir, '.agents/rules'), { recursive: true })
    fs.mkdirSync(path.join(repoDir, 'docs'), { recursive: true })
    fs.writeFileSync(path.join(repoDir, 'docs/guide.md'), '# Guide\n', 'utf8')
    fs.writeFileSync(
      path.join(repoDir, '.agents/rules/local-only.md'),
      '# Repo-only rule without shared header\n',
      'utf8'
    )
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({
        name: 'fixture',
        scripts: { 'check:instructions': 'node check.mjs' },
      }),
      'utf8'
    )

    let stableFiles: GuidanceForRepositoryItem[] = [
      makeItem(
        'versions',
        4,
        '# Versions\nSee [guide](../../docs/guide.md) and stay on v0.\n'
      ),
      makeItem('deploy', 2, '# Deploy\nRun smoke checks.\n', {
        kind: 'skill',
      }),
    ]
    const canaryFiles: GuidanceForRepositoryItem[] = [
      makeItem('versions', 5, '# Versions\nCanary v0.\n', {
        channel: 'canary',
      }),
      makeItem('deploy', 2, '# Deploy\nRun smoke checks.\n', {
        kind: 'skill',
        channel: 'stable',
      }),
    ]

    const recordedChecks: Array<{
      repositoryId: string
      result: string
      findings: unknown[]
    }> = []
    const proposedUpstream: Array<{
      guidanceId: string
      body: string
      repository?: string
    }> = []

    const fakeApi = {
      organizationId: 'org_1',
      baseUrl: 'http://projects.test',
      projects: {
        guidance: {
          forRepository: vi.fn(
            async (_org: string, input: { channel?: 'stable' | 'canary' }) => ({
              data: {
                organizationId: 'org_1',
                repositoryId: 'repo_1',
                channel: input.channel ?? 'stable',
                files: input.channel === 'canary' ? canaryFiles : stableFiles,
              },
              error: null,
            })
          ),
          recordStandardsCheck: vi.fn(
            async (
              _org: string,
              repositoryId: string,
              input: { result: string; findings: unknown[] }
            ) => {
              recordedChecks.push({
                repositoryId,
                result: input.result,
                findings: input.findings,
              })
              return {
                data: {
                  id: 'ver_1',
                  repositoryId,
                  result: input.result,
                  status: input.result === 'clean' ? 'passed' : 'failed',
                  findingCount: input.findings.length,
                  verifiedAt: 1700000000,
                },
                error: null,
              }
            }
          ),
          proposeUpstream: vi.fn(
            async (
              _org: string,
              guidanceId: string,
              input: { body: string; repository?: string }
            ) => {
              proposedUpstream.push({ guidanceId, ...input })
              return {
                data: {
                  artifact: { id: guidanceId, slug: 'versions' },
                  revision: { id: 'gdrv_5', revision: 5 },
                },
                error: null,
              }
            }
          ),
        },
      },
    } as unknown as DelegationApi

    const fakeGit: GitRunner = (args) => {
      if (args[0] === 'rev-parse') return repoDir
      if (args[0] === 'remote') return 'git@github.com:876/sample.git\n'
      throw new Error(`Unexpected git args: ${args.join(' ')}`)
    }
    const checkInstructionsRunner = vi.fn(() => ({
      ok: true,
      output: 'check:instructions passed',
    }))

    // 1. First sync
    const syncOut = mockOutput()
    const syncCode = await commandGuidanceSync(['--repo', repoDir], {
      env: fakeEnv,
      out: syncOut,
      api: fakeApi,
      git: fakeGit,
      now: () => new Date('2026-11-15T18:00:00.000Z'),
      runCheckInstructions: checkInstructionsRunner,
    })
    expect(syncCode).toBe(0)
    expect(syncOut.lines).toEqual([
      'Wrote 2 shared files, removed 0, kept 1 local files. Lock: .agents/876.lock. Commit them in a pull request.',
      'check:instructions passed',
    ])
    expect(checkInstructionsRunner).toHaveBeenCalledTimes(1)

    const versionsContent = fs.readFileSync(
      path.join(repoDir, '.agents/rules/versions.md'),
      'utf8'
    )
    expect(
      versionsContent.startsWith(
        '<!-- 876:shared slug=versions revision=4 sha256='
      )
    ).toBe(true)
    expect(versionsContent).toContain(
      '— edit in 876 Projects, not here -->\n# Versions'
    )
    const parsed = parseSharedFile(versionsContent)
    expect(parsed.isShared).toBe(true)
    if (parsed.isShared) {
      expect(parsed.sha256).toBe(sha256Hex(parsed.body))
    }

    const lockRaw = JSON.parse(
      fs.readFileSync(path.join(repoDir, '.agents/876.lock'), 'utf8')
    )
    expect(lockRaw).toEqual({
      organization: 'org_1',
      generatedAt: '2026-11-15T18:00:00.000Z',
      files: [
        {
          path: '.agents/rules/versions.md',
          slug: 'versions',
          revision: 4,
          sha256: sha256Hex(stableFiles[0]!.body),
        },
        {
          path: '.agents/skills/deploy/SKILL.md',
          slug: 'deploy',
          revision: 2,
          sha256: sha256Hex(stableFiles[1]!.body),
        },
      ],
    })

    // 2. Clean check
    const cleanOut = mockOutput()
    const cleanCode = await commandGuidanceCheck(
      ['--strict', '--repo', repoDir],
      {
        env: fakeEnv,
        out: cleanOut,
        api: fakeApi,
        git: fakeGit,
      }
    )
    expect(cleanCode).toBe(0)
    expect(cleanOut.lines).toEqual([
      'Shared rules match 876 Projects (2 files).',
    ])
    expect(recordedChecks[0]?.result).toBe('clean')

    // 3. Edit local shared file & verify check + diff + propose-upstream
    const editedBody =
      '# Versions\nSee [guide](../../docs/guide.md) and stay on v0.\nAdded local note.\n'
    fs.writeFileSync(
      path.join(repoDir, '.agents/rules/versions.md'),
      `${versionsContent.split('\n')[0]}\n${editedBody}`,
      'utf8'
    )

    const diffSlugOut = mockOutput()
    expect(
      await commandGuidanceDiff(['versions', '--repo', repoDir], {
        env: fakeEnv,
        out: diffSlugOut,
        api: fakeApi,
        git: fakeGit,
      })
    ).toBe(0)
    expect(diffSlugOut.lines.join('\n')).toContain('+Added local note.')

    const diffAllOut = mockOutput()
    expect(
      await commandGuidanceDiff(['--all', '--json', '--repo', repoDir], {
        env: fakeEnv,
        out: diffAllOut,
        api: fakeApi,
        git: fakeGit,
      })
    ).toBe(0)
    const diffJson = JSON.parse(diffAllOut.lines[0]!)
    expect(diffJson.files).toHaveLength(1)
    expect(diffJson.files[0].slug).toBe('versions')

    const proposeOut = mockOutput()
    expect(
      await commandGuidanceDiff(
        ['versions', '--propose-upstream', '--repo', repoDir],
        { env: fakeEnv, out: proposeOut, api: fakeApi, git: fakeGit }
      )
    ).toBe(0)
    expect(proposeOut.lines).toEqual([
      'Sent your edit of versions as draft revision 5. A maintainer publishes it in 876 Projects.',
    ])
    expect(proposedUpstream[0]).toEqual({
      guidanceId: 'gdnc_versions',
      body: editedBody,
      repository: 'git@github.com:876/sample.git',
    })

    // 4. Advance upstream revision, add rogue unknown file & missing skill -> check --strict
    stableFiles = [
      makeItem(
        'versions',
        6,
        '# Versions\nSee [guide](../../docs/guide.md) and stay on v0.\n'
      ),
      makeItem('deploy', 2, '# Deploy\nRun smoke checks.\n', { kind: 'skill' }),
    ]
    fs.unlinkSync(path.join(repoDir, '.agents/skills/deploy/SKILL.md'))
    fs.writeFileSync(
      path.join(repoDir, '.agents/rules/rogue.md'),
      '<!-- 876:shared slug=rogue revision=1 sha256=deadbeef — edit in 876 Projects, not here -->\n# Rogue\n[missing](./does-not-exist.md)\n',
      'utf8'
    )

    const findingsOut = mockOutput()
    const strictCode = await commandGuidanceCheck(
      ['--strict', '--repo', repoDir],
      {
        env: fakeEnv,
        out: findingsOut,
        api: fakeApi,
        git: fakeGit,
      }
    )
    expect(strictCode).toBe(1)
    expect(findingsOut.lines).toEqual([
      'edited  .agents/rules/versions.md (local changes to a shared file)',
      'behind  .agents/rules/versions.md (revision 4, latest 6)',
      'missing .agents/skills/deploy/SKILL.md',
      'unknown .agents/rules/rogue.md (shared header, not assigned to this repository)',
      'broken  .agents/rules/rogue.md links to ./does-not-exist.md, which does not exist in this repository',
      'Run eight76 guidance sync to update, or move local changes into a repository-only file.',
    ])
    expect(recordedChecks[1]?.result).toBe('findings')

    // Check without --strict exits 0
    const nonStrictOut = mockOutput()
    expect(
      await commandGuidanceCheck(['--repo', repoDir], {
        env: fakeEnv,
        out: nonStrictOut,
        api: fakeApi,
        git: fakeGit,
      })
    ).toBe(0)

    // 5. Remove deploy skill & resync with canary channel; local-only.md stays untouched, rogue removed
    stableFiles = [stableFiles[0]!]
    const canarySyncOut = mockOutput()
    expect(
      await commandGuidanceSync(['--channel', 'canary', '--repo', repoDir], {
        env: fakeEnv,
        out: canarySyncOut,
        api: fakeApi,
        git: fakeGit,
        now: () => new Date('2026-11-15T19:00:00.000Z'),
        runCheckInstructions: checkInstructionsRunner,
      })
    ).toBe(0)
    expect(canarySyncOut.lines[0]).toBe(
      'Wrote 2 shared files, removed 1, kept 1 local files. Lock: .agents/876.lock. Commit them in a pull request.'
    )
    expect(fs.existsSync(path.join(repoDir, '.agents/rules/rogue.md'))).toBe(
      false
    )
    expect(
      fs.readFileSync(path.join(repoDir, '.agents/rules/local-only.md'), 'utf8')
    ).toBe('# Repo-only rule without shared header\n')

    const canaryLock = JSON.parse(
      fs.readFileSync(path.join(repoDir, '.agents/876.lock'), 'utf8')
    )
    expect(canaryLock.files).toEqual([
      {
        path: '.agents/rules/versions.md',
        slug: 'versions',
        revision: 5,
        sha256: sha256Hex('# Versions\nCanary v0.\n'),
        channel: 'canary',
      },
      {
        path: '.agents/skills/deploy/SKILL.md',
        slug: 'deploy',
        revision: 2,
        sha256: sha256Hex('# Deploy\nRun smoke checks.\n'),
      },
    ])
  })

  it('ignores external URLs, anchors, and links inside fenced or inline code when checking links', () => {
    const repoDir = makeTempRepo()
    fs.mkdirSync(path.join(repoDir, '.agents/rules'), { recursive: true })
    fs.writeFileSync(path.join(repoDir, 'EXISTS.md'), '# ok\n', 'utf8')
    const body = [
      'See [ext](https://example.com) and [hash](#section) and [real](../../EXISTS.md#top).',
      'Inline `[fake](./nope.md)` is ignored.',
      '```markdown',
      '[fenced](./missing-in-fence.md)',
      '```',
      'Here is [real-broken](./actually-missing.md).',
    ].join('\n')

    const broken = findBrokenRelativeLinks(
      repoDir,
      '.agents/rules/sample.md',
      body
    )
    expect(broken).toEqual([{ target: './actually-missing.md' }])
  })

  it('fails guidance check --strict when AGENTS.md charter block differs or is missing, and passes when it matches', async () => {
    const repoDir = makeTempRepo()
    const canonicalDir = makeTempRepo()
    const canonicalCharter = [
      '<!-- BEGIN:876-ecosystem (synced from 876-projects; edit there, then run eight76 guidance sync) -->',
      '',
      '## 876 ecosystem rules',
      '',
      'Presence first.',
      '',
      '<!-- END:876-ecosystem -->',
    ].join('\n')
    const canonicalPath = path.join(canonicalDir, 'charter-block.md')
    fs.writeFileSync(canonicalPath, canonicalCharter + '\n', 'utf8')

    const recordedChecks: Array<{ result: string; findings: unknown[] }> = []
    const fakeApi = {
      organizationId: 'org_1',
      baseUrl: 'http://projects.test',
      projects: {
        guidance: {
          forRepository: vi.fn(async () => ({
            data: {
              organizationId: 'org_1',
              repositoryId: 'repo_1',
              channel: 'stable',
              files: [],
            },
            error: null,
          })),
          recordStandardsCheck: vi.fn(
            async (
              _org: string,
              repositoryId: string,
              input: { result: string; findings: unknown[] }
            ) => {
              recordedChecks.push(input)
              return {
                data: {
                  id: 'ver_charter',
                  repositoryId,
                  result: input.result,
                  status: input.result === 'clean' ? 'passed' : 'failed',
                  findingCount: input.findings.length,
                  verifiedAt: 1700000000,
                },
                error: null,
              }
            }
          ),
        },
      },
    } as unknown as DelegationApi
    const fakeGit: GitRunner = (args) => {
      if (args[0] === 'rev-parse') return repoDir
      if (args[0] === 'remote') return 'git@github.com:876/sample.git\n'
      throw new Error(`Unexpected git args: ${args.join(' ')}`)
    }

    // 1. Matching charter block passes --strict
    fs.writeFileSync(
      path.join(repoDir, 'AGENTS.md'),
      `# Sample\n\n${canonicalCharter}\n`,
      'utf8'
    )
    const cleanOut = mockOutput()
    expect(
      await commandGuidanceCheck(['--strict', '--repo', repoDir], {
        env: fakeEnv,
        out: cleanOut,
        api: fakeApi,
        git: fakeGit,
        canonicalCharterPath: canonicalPath,
      })
    ).toBe(0)
    expect(recordedChecks.at(-1)?.result).toBe('clean')

    // 2. Edited charter block fails --strict (and exits 0 without --strict)
    fs.writeFileSync(
      path.join(repoDir, 'AGENTS.md'),
      `# Sample\n\n${canonicalCharter.replace('Presence first.', 'Presence optional.')}\n`,
      'utf8'
    )
    const driftStrictOut = mockOutput()
    expect(
      await commandGuidanceCheck(['--strict', '--repo', repoDir], {
        env: fakeEnv,
        out: driftStrictOut,
        api: fakeApi,
        git: fakeGit,
        canonicalCharterPath: canonicalPath,
      })
    ).toBe(1)
    expect(driftStrictOut.lines).toContain(
      'edited  AGENTS.md (876 ecosystem charter block differs from canonical)'
    )
    expect(recordedChecks.at(-1)).toMatchObject({
      result: 'findings',
      findings: [
        expect.objectContaining({
          kind: 'edited',
          path: 'AGENTS.md',
          slug: '876-ecosystem',
        }),
      ],
    })

    const driftNonStrictOut = mockOutput()
    expect(
      await commandGuidanceCheck(['--repo', repoDir], {
        env: fakeEnv,
        out: driftNonStrictOut,
        api: fakeApi,
        git: fakeGit,
        canonicalCharterPath: canonicalPath,
      })
    ).toBe(0)

    // 3. Missing charter block fails --strict
    fs.writeFileSync(
      path.join(repoDir, 'AGENTS.md'),
      '# Sample\nNo charter block here.\n',
      'utf8'
    )
    const missingOut = mockOutput()
    expect(
      await commandGuidanceCheck(['--strict', '--repo', repoDir], {
        env: fakeEnv,
        out: missingOut,
        api: fakeApi,
        git: fakeGit,
        canonicalCharterPath: canonicalPath,
      })
    ).toBe(1)
    expect(missingOut.lines).toContain(
      'missing AGENTS.md (876 ecosystem charter block missing)'
    )
  })
})
