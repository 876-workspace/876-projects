import { join } from 'node:path'

/**
 * The checkout the daemon keeps the local 876 tools built from. It is the
 * daemon's own worktree, never the shared working checkout people switch
 * branches in.
 */
export const localToolsRepo = (
  homeDir: string,
  env: Record<string, string | undefined> = process.env
) =>
  env.EIGHT76_LOCAL_TOOLS_REPO?.trim() || join(homeDir, 'wt', 'agent-tools-main')

/** The shared checkout the tools worktree is created from when it is missing. */
export const localToolsSource = (
  homeDir: string,
  env: Record<string, string | undefined> = process.env
) =>
  env.EIGHT76_LOCAL_TOOLS_SOURCE?.trim() ||
  join(homeDir, 'projects', '876-projects')

/**
 * A commit or ref the tools are pinned to instead of origin/main, for when
 * main is known to break this machine. Unset means follow origin/main.
 */
export const localToolsPin = (
  env: Record<string, string | undefined> = process.env
) => env.EIGHT76_LOCAL_TOOLS_PIN?.trim() || undefined

/** The installed `eight76` launcher people and the daemon start the CLI with. */
export const eight76Launcher = (
  homeDir: string,
  env: Record<string, string | undefined> = process.env
) => join(env.BIN_DIR?.trim() || join(homeDir, '.local', 'bin'), 'eight76')
