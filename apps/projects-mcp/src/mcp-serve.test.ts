import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Guards the MCP client launch contract: every client boots the server
 * through the `mcp` script (rebuild, then serve the compiled bundle) instead
 * of a `tsx` cold start, and that entry holds the stdio transport open
 * through the `initialize` handshake.
 */

const srcDir = join(import.meta.dirname)
const repoRoot = join(srcDir, '..', '..', '..')

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}

describe('MCP client launch contract', () => {
  it('does not activate Projects MCP for repository work', () => {
    for (const [file, key] of [
      ['.mcp.json', 'mcpServers'],
      ['opencode.json', 'mcp'],
    ] as const) {
      if (!existsSync(join(repoRoot, file))) continue
      const config = JSON.parse(readFileSync(join(repoRoot, file), 'utf8'))
      expect(config[key] ?? {}).not.toHaveProperty('876-projects')
    }
    expect(existsSync(join(repoRoot, '.codex', 'config.toml'))).toBe(false)
    for (const file of ['AGENTS.md', 'CLAUDE.md']) {
      if (!existsSync(join(repoRoot, file))) continue
      const instructions = readFileSync(join(repoRoot, file), 'utf8')
      expect(instructions).not.toContain('876-projects-mcp.md')
      expect(instructions).not.toContain('development_resume')
    }
  })

  it('shows the mcp script in every README client example', () => {
    const readme = readFileSync(
      join(repoRoot, 'apps', 'projects-mcp', 'README.md'),
      'utf8'
    )

    // One JSON example (Claude Code) and one TOML example (Codex).
    expect(countOccurrences(readme, '"--silent", "mcp"')).toBe(2)
    expect(readme).not.toContain('"--silent", "dev"')
  })

  it('completes the initialize handshake on the mcp entry', async () => {
    const child = spawn(
      'pnpm',
      ['--filter', '@876/projects-mcp', '--silent', 'mcp'],
      {
        cwd: repoRoot,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          PATH: process.env.PATH ?? '',
          API_876_SECRET_KEY: '876_sk_test',
          PROJECTS_ORGANIZATION_ID: 'org_test',
        },
      }
    )

    try {
      const handshake = new Promise<string>((resolve, reject) => {
        let stdout = ''
        let stderr = ''
        child.stdout.on('data', (chunk: Buffer) => {
          stdout += chunk.toString()
          if (stdout.includes('"id":1')) resolve(stdout)
        })
        child.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString()
        })
        child.on('error', reject)
        child.on('exit', (code, signal) => {
          reject(
            new Error(
              `server exited before answering initialize (code=${code} signal=${signal}): ${stderr.slice(-500)}`
            )
          )
        })
      })

      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'mcp-serve-test', version: '0.0.0' },
          },
        }) + '\n'
      )

      const response = await handshake

      expect(response).toContain('"id":1')
      expect(response).toContain('result')
    } finally {
      child.kill('SIGTERM')
    }
  }, 90000)
})
