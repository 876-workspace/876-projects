import { describe, expect, it } from 'vitest'
import {
  isArchiveTarget,
  collectInstructions,
  formatImportRepoSummary,
  commandGuidance,
  type GitRunner,
} from './guidance-archive.js'
import type { HostEnvironment } from './env.js'
import { runCli, type CliOutput } from './cli.js'

const FAKE_GITHUB_TOKEN = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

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

describe('guidance archive CLI targets', () => {
  it('identifies valid target files and ignores other files', () => {
    expect(isArchiveTarget('CLAUDE.md')).toBe(true)
    expect(isArchiveTarget('AGENTS.md')).toBe(true)
    expect(isArchiveTarget('GEMINI.md')).toBe(true)
    expect(isArchiveTarget('apps/api/AGENTS.md')).toBe(true)
    expect(isArchiveTarget('packages/core/CLAUDE.md')).toBe(true)
    expect(isArchiveTarget('sub/folder/GEMINI.md')).toBe(true)
    expect(isArchiveTarget('.agents/rules/api/index.md')).toBe(true)
    expect(isArchiveTarget('.agents/skills/git-workflow/SKILL.md')).toBe(true)
    expect(isArchiveTarget('nested/.agents/rules/api/index.md')).toBe(true)

    expect(isArchiveTarget('README.md')).toBe(false)
    expect(isArchiveTarget('docs/architecture.md')).toBe(false)
    expect(isArchiveTarget('.agents/rules/api/index.ts')).toBe(false)
    expect(isArchiveTarget('.agents/skills/git-workflow/run.sh')).toBe(false)
    expect(isArchiveTarget('package.json')).toBe(false)
  })
})

describe('guidance archive instruction collector', () => {
  it('picks expected paths from git ls-files and reads them at HEAD', () => {
    const fakeLsFiles = [
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      'apps/api/AGENTS.md',
      '.agents/rules/api/index.md',
      '.agents/skills/delegation/SKILL.md',
      'README.md',
      'package.json',
      'src/index.ts',
    ].join('\n')

    const fileContents: Record<string, string> = {
      'HEAD:AGENTS.md': '# Agents root charter',
      'HEAD:CLAUDE.md': '# Claude charter',
      'HEAD:GEMINI.md': '# Gemini charter',
      'HEAD:apps/api/AGENTS.md': '# API Agents charter',
      'HEAD:.agents/rules/api/index.md': '# API Rules',
      'HEAD:.agents/skills/delegation/SKILL.md': '# Delegation Skill',
    }

    const fakeGit: GitRunner = (args) => {
      if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
        return 'a1b2c3d4e5f6789012345678901234567890abcd\n'
      }
      if (args[0] === 'remote' && args[1] === 'get-url') {
        return 'git@github.com:876/projects.git\n'
      }
      if (args[0] === 'ls-files') {
        return fakeLsFiles
      }
      if (args[0] === 'show') {
        const key = args[1]!
        if (key in fileContents) return fileContents[key]!
        throw new Error(`File not found in fake git: ${key}`)
      }
      throw new Error(`Unexpected git invocation: ${args.join(' ')}`)
    }

    const result = collectInstructions('/repo', fakeGit)

    expect(result.revision).toBe('a1b2c3d4e5f6789012345678901234567890abcd')
    expect(result.remoteUrl).toBe('git@github.com:876/projects.git')
    expect(result.repository).toBe('git@github.com:876/projects.git')
    expect(result.skipped).toEqual([])

    const paths = result.files.map((f) => f.path)
    expect(paths).toEqual([
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      'apps/api/AGENTS.md',
      '.agents/rules/api/index.md',
      '.agents/skills/delegation/SKILL.md',
    ])
    expect(paths).not.toContain('README.md')
    expect(paths).not.toContain('package.json')
    expect(paths).not.toContain('src/index.ts')
  })

  it('skips secret-bearing files and does not send them', () => {
    const fakeLsFiles = ['AGENTS.md', 'CLAUDE.md'].join('\n')
    const fileContents: Record<string, string> = {
      'HEAD:AGENTS.md': `# Agents\nSafe content.`,
      'HEAD:CLAUDE.md': `# Claude\nHere is a secret: token: ${FAKE_GITHUB_TOKEN}\nMore text.`,
    }

    const fakeGit: GitRunner = (args) => {
      if (args[0] === 'rev-parse')
        return 'a1b2c3d4e5f6789012345678901234567890abcd\n'
      if (args[0] === 'remote') return 'https://github.com/org/repo\n'
      if (args[0] === 'ls-files') return fakeLsFiles
      if (args[0] === 'show') return fileContents[args[1]!] ?? ''
      throw new Error(`Unexpected: ${args.join(' ')}`)
    }

    const result = collectInstructions('/repo', fakeGit)

    expect(result.files).toHaveLength(1)
    expect(result.files[0]!.path).toBe('AGENTS.md')
    expect(result.skipped).toEqual([
      { path: 'CLAUDE.md', reason: 'possible secret' },
    ])
  })

  it('skips files over 128 KiB with reason too large', () => {
    const fakeLsFiles = ['AGENTS.md'].join('\n')
    const largeContent = 'x'.repeat(131073)

    const fakeGit: GitRunner = (args) => {
      if (args[0] === 'rev-parse')
        return 'a1b2c3d4e5f6789012345678901234567890abcd\n'
      if (args[0] === 'remote') return ''
      if (args[0] === 'ls-files') return fakeLsFiles
      if (args[0] === 'show') return largeContent
      throw new Error(`Unexpected: ${args.join(' ')}`)
    }

    const result = collectInstructions('/repo', fakeGit)

    expect(result.files).toHaveLength(0)
    expect(result.skipped).toEqual([{ path: 'AGENTS.md', reason: 'too large' }])
  })
})

describe('guidance summary formatting', () => {
  it('formats exact summary line according to runtime-text §7 when no files are skipped', () => {
    const line = formatImportRepoSummary({
      count: 3,
      repository: 'https://github.com/org/repo',
      shortSha: 'a1b2c3d',
      skipped: [],
    })
    expect(line).toBe(
      'Archived 3 instruction files from https://github.com/org/repo@a1b2c3d (0 skipped: none). They are stored, not delivered to agents.'
    )
  })

  it('formats exact summary line according to runtime-text §7 when files are skipped', () => {
    const line = formatImportRepoSummary({
      count: 2,
      repository: 'https://github.com/org/repo',
      shortSha: 'a1b2c3d',
      skipped: [
        { path: 'SECRET.md', reason: 'possible secret' },
        { path: 'EMPTY.md', reason: 'empty' },
      ],
    })
    expect(line).toBe(
      'Archived 2 instruction files from https://github.com/org/repo@a1b2c3d (2 skipped: SECRET.md (possible secret), EMPTY.md (empty)). They are stored, not delivered to agents.'
    )
  })
})

describe('guidance import-repo command dispatch', () => {
  it('requires --project flag', async () => {
    const out = mockOutput()
    const code = await commandGuidance(fakeEnv, out, ['import-repo'])
    expect(code).toBe(1)
    expect(out.lines.join('\n')).toContain(
      'Error: --project <id|key> is required.'
    )
  })

  it('prints help line matching specification', async () => {
    const out = mockOutput()
    const code = await commandGuidance(fakeEnv, out, ['--help'])
    expect(code).toBe(0)
    expect(out.lines.join('\n')).toContain(
      "guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876"
    )
  })

  it('runs via runCli group dispatch', async () => {
    const out = mockOutput()
    const code = await runCli(['guidance', '--help'], fakeEnv, out)
    expect(code).toBe(0)
    expect(out.lines.join('\n')).toContain(
      "guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876"
    )
  })
})
