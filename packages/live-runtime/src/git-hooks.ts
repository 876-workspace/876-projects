import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Broker-installed git hooks (§10.3 v1). Local behavior is warn-only —
 * the CI check does the real gating — so a down broker never bricks
 * a developer's commits. v1 stamps worker commits (PROJECTS_EXECUTION_ID
 * from the launcher); interactive roots without that env stay unstamped
 * and are an explicit v1 gap.
 */
export const GIT_HOOKS_MARKER = '876-git-hooks v1'

export const PREPARE_COMMIT_MSG_HOOK = `#!/bin/sh
# 876-managed: stamp worker commits with execution trailers.
# Managed marker: ${GIT_HOOKS_MARKER}
MSG_FILE="$1"
[ -z "$PROJECTS_EXECUTION_ID" ] && exit 0
[ -z "$MSG_FILE" ] && exit 0
if grep -q "^876-Execution:" "$MSG_FILE" 2>/dev/null; then exit 0; fi
ADMISSION="unknown"
if command -v 876-broker >/dev/null 2>&1; then
  STAMPED="$(876-broker admission --execution "$PROJECTS_EXECUTION_ID" 2>/dev/null)" && ADMISSION="$STAMPED"
fi
{
  echo ""
  echo "876-Execution: $PROJECTS_EXECUTION_ID"
  echo "876-Admission: $ADMISSION"
} >> "$MSG_FILE"
exit 0
`

export const PRE_PUSH_HOOK = `#!/bin/sh
# 876-managed: warn when pushing while the execution is unadmitted.
# Managed marker: ${GIT_HOOKS_MARKER}
[ -z "$PROJECTS_EXECUTION_ID" ] && exit 0
if command -v 876-broker >/dev/null 2>&1; then
  OUT="$(876-broker admission --execution "$PROJECTS_EXECUTION_ID" 2>/dev/null)" || OUT="unknown"
  case "$OUT" in
    aseg_*) ;;
    *) echo "876 warning: execution $PROJECTS_EXECUTION_ID has no covering admission segment ($OUT); CI provenance may fail." >&2 ;;
  esac
else
  echo "876 warning: 876-broker not on PATH; skipping admission check." >&2
fi
exit 0
`

export const GIT_HOOK_SCRIPTS = {
  'prepare-commit-msg': PREPARE_COMMIT_MSG_HOOK,
  'pre-push': PRE_PUSH_HOOK,
} as const

export type GitHookName = keyof typeof GIT_HOOK_SCRIPTS

export type GitHookInstallResult =
  | { ok: true; path: string; changed: boolean }
  | { ok: false; path: string; error: string }

export async function installGitHooks(
  repoRoot: string
): Promise<GitHookInstallResult[]> {
  const results: GitHookInstallResult[] = []
  for (const [name, script] of Object.entries(GIT_HOOK_SCRIPTS)) {
    const path = join(repoRoot, '.git', 'hooks', name)
    let existing: string | null = null
    try {
      existing = await readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        results.push({
          ok: false,
          path,
          error: `cannot read ${path}: ${error instanceof Error ? error.message : 'unknown'}`,
        })
        continue
      }
    }
    if (existing !== null && !existing.includes(GIT_HOOKS_MARKER)) {
      results.push({
        ok: false,
        path,
        error:
          `foreign ${name} hook already installed; chain it manually or ` +
          `remove it, then rerun 876 projects init`,
      })
      continue
    }
    if (existing === script) {
      results.push({ ok: true, path, changed: false })
      continue
    }
    try {
      await mkdir(join(repoRoot, '.git', 'hooks'), { recursive: true })
      await writeFile(path, script, { encoding: 'utf8', mode: 0o755 })
    } catch (error) {
      results.push({
        ok: false,
        path,
        error: `cannot write ${path}: ${error instanceof Error ? error.message : 'unknown'}`,
      })
      continue
    }
    results.push({ ok: true, path, changed: true })
  }
  return results
}

export type GitHookState =
  'current' | 'stale' | 'missing' | 'foreign' | 'unreadable'

export async function inspectGitHooks(
  repoRoot: string
): Promise<Record<GitHookName, { state: GitHookState; path: string }>> {
  const report = {} as Record<
    GitHookName,
    { state: GitHookState; path: string }
  >
  for (const [name, script] of Object.entries(GIT_HOOK_SCRIPTS)) {
    const path = join(repoRoot, '.git', 'hooks', name)
    let existing: string
    try {
      existing = await readFile(path, 'utf8')
    } catch (error) {
      report[name as GitHookName] = {
        state:
          (error as NodeJS.ErrnoException).code === 'ENOENT'
            ? 'missing'
            : 'unreadable',
        path,
      }
      continue
    }
    report[name as GitHookName] = {
      state: !existing.includes(GIT_HOOKS_MARKER)
        ? 'foreign'
        : existing === script
          ? 'current'
          : 'stale',
      path,
    }
  }
  return report
}
