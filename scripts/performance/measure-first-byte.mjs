#!/usr/bin/env node
/**
 * Times a live page from outside, one new connection per request.
 *
 *   node scripts/performance/measure-first-byte.mjs <url> [--count 20]
 *     [--gap 2] [--cookie-file <path>] [--json]
 *
 * `--cookie-file` holds one cookie header, for a signed-in page. It is sent and
 * never printed. Redirects are not followed; the statuses seen are reported.
 */
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const USAGE =
  'Usage: measure-first-byte.mjs <url> [--count 20] [--gap 2] [--cookie-file <path>] [--json]'

const REQUEST_TIMEOUT_MS = 30_000

/** More than this share of failed requests makes the run fail. */
const MAX_FAILED_SHARE = 0.1

const PHASES = [
  ['connect', 'Connection'],
  ['firstByte', 'First byte'],
  ['total', 'Total'],
]

/** Nearest-rank percentile: always one of the measured values. */
export function percentile(values, rank) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil((rank / 100) * sorted.length) - 1)]
}

/** `cold`, `warm` or `unknown`, from a `Server-Timing` header. */
export function workerState(header) {
  const state = /(?:^|,)\s*worker\s*;\s*desc="?(cold|warm-\d+)"?/.exec(
    header ?? ''
  )?.[1]
  if (!state) return 'unknown'
  return state === 'cold' ? 'cold' : 'warm'
}

/**
 * Sums up the samples. A sample is `{ error }` when no answer came; a status of
 * 400 or more also counts as failed and is left out of the timings.
 */
export function summarise(samples) {
  const answered = samples.filter((sample) => !sample.error)
  const good = answered.filter((sample) => sample.status < 400)
  const states = good.map((sample) => workerState(sample.serverTiming))
  const cold = states.filter((state) => state === 'cold').length
  const known = states.filter((state) => state !== 'unknown').length

  const statuses = {}
  for (const { status } of answered)
    statuses[status] = (statuses[status] ?? 0) + 1

  const times = {}
  for (const [key] of PHASES) {
    const values = good.map((sample) => sample[key])
    times[key] = {
      min: percentile(values, 0),
      median: percentile(values, 50),
      p75: percentile(values, 75),
      p95: percentile(values, 95),
    }
  }

  return {
    requests: samples.length,
    failed: samples.length - good.length,
    statuses,
    errors: [...new Set(samples.flatMap((sample) => sample.error ?? []))],
    worker: {
      cold,
      warm: known - cold,
      unknown: states.length - known,
      coldShare: known === 0 ? null : cold / known,
    },
    times,
  }
}

/** One request on its own connection; never rejects. */
function measure(url, headers) {
  const secure = url.protocol === 'https:'

  return new Promise((resolve) => {
    const startedAt = performance.now()
    const since = () => Math.round(performance.now() - startedAt)
    // Only the code: a message could repeat a header.
    const fail = (error) => resolve({ error: error.code ?? error.name })
    let connect = 0

    const request = (secure ? https : http).get(
      url,
      {
        agent: false,
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
      (response) => {
        const firstByte = since()
        response.on('error', fail)
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            serverTiming: response.headers['server-timing'],
            connect,
            firstByte,
            total: since(),
          })
        )
        response.resume()
      }
    )
    request.on('socket', (socket) =>
      socket.once(secure ? 'secureConnect' : 'connect', () => {
        connect = since()
      })
    )
    request.on('error', fail)
  })
}

async function readOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      count: { type: 'string', default: '20' },
      gap: { type: 'string', default: '2' },
      'cookie-file': { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })

  const count = Number(values.count)
  const gap = Number(values.gap)
  if (positionals.length !== 1) throw new Error(USAGE)
  if (!Number.isInteger(count) || count < 1) throw new Error(USAGE)
  if (!Number.isFinite(gap) || gap < 0) throw new Error(USAGE)

  const url = new URL(positionals[0])
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    throw new Error('Use an https address, or http on this machine.')

  const headers = { 'cache-control': 'no-cache' }
  if (values['cookie-file']) {
    const cookie = (await readFile(values['cookie-file'], 'utf8'))
      .trim()
      .replace(/^cookie:\s*/i, '')
    if (!cookie || /[\r\n]/.test(cookie))
      throw new Error('The cookie file must hold one cookie header line.')
    headers.cookie = cookie
  }

  return { url, count, gap, headers, json: values.json }
}

function report(url, summary) {
  const { worker } = summary
  const share =
    worker.coldShare === null
      ? 'unknown'
      : `${Math.round(worker.coldShare * 100)}%`
  const list = (entries) =>
    entries.map(([name, count]) => `${name} x${count}`).join(', ') || 'none'

  return [
    `${url.origin}${url.pathname}`,
    `Requests: ${summary.requests}, failed: ${summary.failed}`,
    `Statuses: ${list(Object.entries(summary.statuses))}`,
    ...(summary.errors.length ? [`Errors: ${summary.errors.join(', ')}`] : []),
    `Cold answers: ${share} (cold ${worker.cold}, warm ${worker.warm}, unknown ${worker.unknown})`,
    '',
    'ms           min  median     p75     p95',
    ...PHASES.map(([key, label]) => {
      const { min, median, p75, p95 } = summary.times[key]
      const cells = [min, median, p75, p95]
        .map((value) => String(value ?? '-').padStart(8))
        .join('')
      return `${label.padEnd(10)}${cells.slice(2)}`
    }),
  ].join('\n')
}

async function main(argv) {
  const { url, count, gap, headers, json } = await readOptions(argv)

  const samples = []
  for (let i = 0; i < count; i++) {
    if (i > 0) await sleep(gap * 1000)
    samples.push(await measure(url, headers))
  }

  const summary = summarise(samples)
  console.log(json ? JSON.stringify(summary) : report(url, summary))
  if (summary.failed > summary.requests * MAX_FAILED_SHARE) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
