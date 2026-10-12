import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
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
  it('boots the Claude Code server entry through the mcp script', () => {
    const config = JSON.parse(
      readFileSync(join(repoRoot, '.mcp.json'), 'utf8')
    ) as {
      mcpServers: Record<
        string,
        { type: string; command: string; args: string[] }
      >
    }

    expect(config.mcpServers['876-projects'].type).toBe('stdio')
    expect(config.mcpServers['876-projects'].command).toBe('pnpm')
    expect(config.mcpServers['876-projects'].args).toEqual([
      '--filter',
      '@876/projects-mcp',
      '--silent',
      'mcp',
    ])
  })

  it('never maps API_876_SECRET_KEY from PROJECTS_INTERNAL_KEY', () => {
    const config = JSON.parse(
      readFileSync(join(repoRoot, '.mcp.json'), 'utf8')
    ) as {
      mcpServers: Record<string, { env?: Record<string, string> }>
    }

    // An 876_projects_internal_... value fails startup validation (only
    // 876_sk_... platform keys can mint service tokens), and a host-set
    // variable shadows the correct key in apps/projects-mcp/.env. The entry
    // must omit the mapping so the package .env supplies the secret.
    const secretMapping =
      config.mcpServers['876-projects'].env?.['API_876_SECRET_KEY'] ?? ''
    expect(secretMapping).not.toContain('PROJECTS_INTERNAL_KEY')
  })

  it('boots the Codex server entry through the mcp script', () => {
    const toml = readFileSync(join(repoRoot, '.codex', 'config.toml'), 'utf8')
    const argsLine = toml.match(/^args = \[.*\]$/m)?.[0] ?? ''

    expect(argsLine).toContain('"mcp"')
    expect(argsLine).not.toContain('"dev"')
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
