import { resolve } from 'node:path'

import { daemonPaths, type WorktreeSetup } from '@876/projects/agent-daemon'

import {
  findCheckoutRoot,
  prepareIsolatedWorktree,
  type IsolatedWorktreeResult,
} from '../worktree.js'

export const OVERLAP_WARNING =
  'Another daemon-managed execution is using this checkout. Use --worktree to avoid overlapping edits.'

export type WorkspaceParams = {
  executionId: string
  /** The folder the launch was asked to run in. */
  cwd: string
  /** Opt-in isolated worktree (D13); false launches in `cwd` unchanged. */
  isolated: boolean
  worktreeSetup?: WorktreeSetup
  /** Working folders of the other daemon-managed executions. */
  otherCwds: readonly string[]
  /** Install the new worktree's packages; false when the agent type needs none or the setting skips them. */
  installDeps: boolean
  homeDir: string
  env?: Record<string, string | undefined>
}

export type PreparedWorkspace =
  | {
      ok: true
      cwd: string
      createdWorktree: boolean
      /** The worktree this launch created, to remove when it does not start. */
      worktree?: Pick<
        IsolatedWorktreeResult,
        'worktreePath' | 'repoRoot' | 'branch'
      >
      warnings: string[]
    }
  | { ok: false; error: string }

/**
 * Chooses the folder a worker launches in, for the process and the Rex paths.
 * An isolated worktree is created and recorded as daemon-owned so cleanup
 * removes it after the worker exits; otherwise the caller is warned when
 * another execution already works in the same checkout.
 */
export async function prepareWorkspace(
  params: WorkspaceParams
): Promise<PreparedWorkspace> {
  const { cwd, env } = params
  if (params.isolated) {
    try {
      const prepared = await prepareIsolatedWorktree({
        repoCwd: cwd,
        ...params.worktreeSetup,
        executionId: params.executionId,
        homeDir: params.homeDir,
        daemonDir: daemonPaths(params.homeDir, env).dir,
        installDeps: params.installDeps,
        env,
      })
      return {
        ok: true,
        cwd: prepared.cwd,
        createdWorktree: true,
        worktree: {
          worktreePath: prepared.worktreePath,
          repoRoot: prepared.repoRoot,
          branch: prepared.branch,
        },
        warnings: [],
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }
  const otherFolders = [...new Set(params.otherCwds)]
  const warnings: string[] = []
  if (otherFolders.length > 0) {
    const [here, ...others] = await Promise.all(
      [cwd, ...otherFolders].map((folder) => findCheckoutRoot(folder, env))
    )
    if (
      (here !== null && others.includes(here)) ||
      (here === null &&
        otherFolders.some((folder) => resolve(folder) === resolve(cwd)))
    )
      warnings.push(OVERLAP_WARNING)
  }
  return { ok: true, cwd, createdWorktree: false, warnings }
}
