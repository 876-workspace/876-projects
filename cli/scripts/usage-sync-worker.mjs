// usage-sync-worker.mjs [account]: one turn-free usage read, summed up in one line
// for usage-sync, which logs it and retries when this exits non-zero.
// The work is `eight76 usage collect`: no model turn, 3 s per API request and
// 50 s in all. usage-sync puts usage-readonly.d first on PATH, so claude, codex
// and agy can do nothing but the usage and sign-in reads.
import { execFile } from 'node:child_process'

const CLI =
  process.env.EIGHT76_CLI ?? '/root/projects/876-projects/cli/dist/cli.js'
const TIMEOUT_MS = Number(process.env.USAGE_SYNC_TIMEOUT_MS) || 50_000

const only = process.argv[2]
const args = ['usage', 'collect', '--json']
if (only) args.push('--account', only)

const clip = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 120)

execFile(
  process.execPath,
  [CLI, ...args],
  { timeout: TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 20 },
  (error, stdout, stderr) => {
    let report = null
    try {
      report = JSON.parse(stdout)
    } catch {
      // Reported below with what was printed instead.
    }
    const accounts = report?.accounts ?? []
    const ok = accounts.filter((entry) => entry.status === 'read').length
    const bad = accounts.filter((entry) => entry.status === 'failed')
    const failure = error?.killed
      ? 'timed out'
      : report
        ? report.error
        : `unreadable output: ${clip(stdout || stderr)}`
    const errors = bad
      .map(
        (entry) =>
          ` ${entry.account}=ERR${String(entry.error ?? '').replace(/\s+/g, '')}`
      )
      .join('')
    console.log(
      `ok=${ok} bad=${bad.length}${failure ? ` ERR(${clip(failure)})` : ''}${errors}`
    )
    process.exitCode = ok > 0 && bad.length === 0 && !failure ? 0 : 1
  }
)
