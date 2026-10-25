/**
 * Canonical 876 Projects MCP server descriptor: the 876-owned source of
 * truth that harness adapters reconcile against. This is NOT a harness
 * configuration file; adapters translate it into each harness's native
 * registration format during `eight76 mcp sync`.
 */
export const PROJECTS_MCP_SERVER_NAME = '876-projects'

export interface CanonicalMcpServer {
  name: string
  transport: 'stdio'
  command: string
  args: string[]
  /** Working directory note; resolved against the target checkout at sync. */
  cwdNote: string
}

export const CANONICAL_PROJECTS_MCP: CanonicalMcpServer = {
  name: PROJECTS_MCP_SERVER_NAME,
  transport: 'stdio',
  command: 'pnpm',
  args: ['--filter', '@876/projects-mcp', '--silent', 'mcp'],
  cwdNote: 'Repository root of the 876 checkout the harness works in.',
}
