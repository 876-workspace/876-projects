// Records a finished agent-tools build in the daemon's local-tools-refresh
// record, the same file the scheduled refresh writes, so a manual build is
// visible to `eight76 daemon status`. Other fields (knowledge/catalog sync
// markers) are kept.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export function refreshRecordFile(env = process.env, home = homedir()) {
  const dir = env.PROJECTS_DAEMON_DIR || join(home, '.876', 'daemon')
  return join(dir, 'local-tools-refresh.json')
}

export function recordBuild({ commit, at = Date.now(), file }) {
  let previous = {}
  try {
    previous = JSON.parse(readFileSync(file, 'utf8')) ?? {}
  } catch {
    // no record yet
  }
  const next = {
    knowledgeSyncedSha: null,
    catalogSyncedSha: null,
    ...previous,
    builtSha: commit,
    at,
    // When the build finished; a failure recorded before this is superseded.
    buildCompletedAt: at,
    result: 'ok',
    error: null,
    failedSha: null,
  }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 })
  renameSync(`${file}.tmp`, file)
  return next
}
