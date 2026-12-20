import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'

const exec = promisify(execFile)
const MAX_OUTPUT = 2 * 1024 * 1024
const TIMEOUT_MS = 5000
const STREAM_MS = 10 * 60_000
const ref = z.string().regex(/^(?:block|session):[a-f0-9-]+$/)
const block = z.object({
  block_id: ref,
  label: z.string().optional(),
  creator_name: z.string(),
})
const version = z.object({
  rex_version: z.string(),
  api_revision: z.number().int(),
})
const exit = z.object({
  exit_code: z.number().int(),
  error: z.string().optional(),
})
const processInfo = z.object({
  last_exit: exit.nullable(),
  child: z.object({ pid: z.number().int().positive() }).nullable().optional(),
})
const status = z.object({
  state: z.string(),
  kind: z.string().optional(),
  progress: z.number().nullable().optional(),
  id: z.string().optional(),
  app: z.string().optional(),
})
const eventEnvelope = z.object({
  type: z.literal('session_event'),
  payload: z.object({
    event: z.object({
      type: z.string(),
      payload: z.object({
        block_id: ref,
        name: z.string().optional(),
        payload: z.unknown().optional(),
      }),
    }),
  }),
})

export type RexBlock = z.infer<typeof block>
export type RexProcess = z.infer<typeof processInfo>
export type RexVersion = z.infer<typeof version>
export type RexExit = z.infer<typeof exit>
export type RexEvent =
  | { type: 'created' | 'closed' | 'changed'; ref: string }
  | { type: 'exit'; ref: string; exit: RexExit }
  | { type: 'status'; ref: string; status: z.infer<typeof status> }

export function parseRexEvent(line: string): RexEvent | undefined {
  try {
    const parsed = eventEnvelope.safeParse(JSON.parse(line))
    if (!parsed.success) return
    const event = parsed.data.payload.event
    const { block_id: ref, name, payload } = event.payload
    if (event.type === 'block_created') return { type: 'created', ref }
    if (event.type === 'block_closed') return { type: 'closed', ref }
    if (event.type !== 'block_event') return
    if (name === 'process_changed') return { type: 'changed', ref }
    if (name === 'child_exited') {
      const result = exit.safeParse(payload)
      if (result.success) return { type: 'exit', ref, exit: result.data }
    }
    if (name === 'program_status_changed') {
      const result = z
        .object({ id: z.string(), record: status })
        .safeParse(payload)
      if (result.success)
        return {
          type: 'status',
          ref,
          status: { ...result.data.record, id: result.data.id },
        }
    }
  } catch {
    /* Unknown or malformed events are ignored. */
  }
}

export class RexServerRestarted extends Error {}

export class RexClient {
  constructor(
    private readonly binary = 'rex',
    private readonly timeoutMs = TIMEOUT_MS,
    private readonly machine?: string
  ) {}

  private args(args: string[]) {
    return ['--autostart=false', '--timeout', `${this.timeoutMs}ms`, ...(this.machine ? ['-S', this.machine] : []), ...args]
  }

  private async call(args: string[], timeout = this.timeoutMs) {
    const { stdout } = await exec(this.binary, this.args(args), {
      timeout,
      killSignal: 'SIGKILL',
      maxBuffer: MAX_OUTPUT,
    })
    return stdout
  }

  private async json<T>(args: string[], schema: z.ZodType<T>): Promise<T> {
    return schema.parse(JSON.parse(await this.call(args)))
  }

  version() {
    return this.json(['version', '--json'], version)
  }
  server() {
    return this.json(
      ['whoami', '--json'],
      version.extend({ instance_id: z.string() })
    )
  }
  onMachine(machine: string) {
    return new RexClient(this.binary, this.timeoutMs, machine)
  }

  private sessions() {
    return this.json(['list', '--json'], z.object({
      sessions: z.array(z.object({ session_id: ref, label: z.string().optional() })),
    }))
  }

  async ensureSession(label: string) {
    if ((await this.sessions()).sessions.some((session) => session.label === label)) return
    try {
      await this.json(['new', label, '--json'], z.object({ session_id: ref }))
    } catch (error) {
      if (!(await this.sessions()).sessions.some((session) => session.label === label)) throw error
    }
  }

  async run(args: string[]) {
    const creation = z.object({ block_ids: z.tuple([ref]).rest(ref) })
    const separator = args.indexOf('--')
    const wait = args.slice(0, separator < 0 ? args.length : separator).includes('--wait')
    let stdout: string
    try {
      stdout = await this.call(['run', ...args])
    } catch (error) {
      if (!wait) throw error
      const result = error as { code?: unknown; stdout?: unknown }
      if (typeof result.code !== 'number' || typeof result.stdout !== 'string' || !result.stdout.trim()) throw error
      stdout = result.stdout
    }
    return creation.parse(JSON.parse(stdout)).block_ids[0]
  }

  async wait(blockRef: string) {
    const target = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/).parse(blockRef)
    const args = ['wait', target, '--json', '--for', '24h']
    let stdout: string
    try {
      stdout = await this.call(args, 24 * 60 * 60_000 + this.timeoutMs)
    } catch (error) {
      const result = error as { code?: unknown; stdout?: unknown }
      if (typeof result.code !== 'number' || typeof result.stdout !== 'string' || !result.stdout.trim()) throw error
      stdout = result.stdout
    }
    return exit.parse(JSON.parse(stdout))
  }

  async copyFile(source: string, destination: string) {
    await this.call(['cp', source, `:${destination}`])
  }

  /** Runs `script` on the Rex machine; `$1` is a path where a leading `~/` means that machine's home. */
  private async shell(script: string, path: string) {
    await this.call(['run', '-s', 'eight76', '--shell=none', '--focus=false', '--wait', '--', 'sh', '-c', script, '_', path])
  }

  async makeDir(path: string) {
    await this.shell(
      'case $1 in "~/"*) set -- "$HOME/${1#"~/"}";; esac; mkdir -p -m 700 "$1" && chmod 700 "$1"',
      path
    )
  }

  async removeFile(path: string) {
    await this.shell(
      'case $1 in "~/"*) set -- "$HOME/${1#"~/"}";; esac; rm -f "$1"',
      path
    )
  }

  async list(): Promise<RexBlock[]> {
    const { sessions } = await this.sessions()
    const blocks: RexBlock[] = []
    for (const session of sessions) {
      const result = await this.json(
        ['block', 'list', '-s', session.session_id, '--json'],
        z.object({ blocks: z.array(block) })
      )
      blocks.push(...result.blocks)
    }
    return blocks
  }
  async inspect(blockRef: string) {
    return (
      await this.json(
        ['block', 'inspect', ref.parse(blockRef), '--json'],
        z.object({ block })
      )
    ).block
  }
  process(blockRef: string) {
    return this.json(
      ['block', 'call', '-b', ref.parse(blockRef), 'process'],
      processInfo
    )
  }
  async close(blockRef: string) {
    await this.call(['block', 'close', ref.parse(blockRef)])
  }

  async *events(signal: AbortSignal): AsyncGenerator<RexEvent> {
    if (signal.aborted) return
    const child = spawn(this.binary, this.args(['events', '--all', '--json']), {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    let failure: Error | undefined
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-4096)
    })
    const done = new Promise<number | null>((resolve) => {
      child.once('error', (error) => {
        failure = error
      })
      child.once('close', resolve)
    })
    const stop = () => child.kill('SIGKILL')
    const timer = setTimeout(stop, STREAM_MS)
    signal.addEventListener('abort', stop, { once: true })
    try {
      let pending = ''
      child.stdout.setEncoding('utf8')
      for await (const chunk of child.stdout) {
        pending += chunk
        if (pending.length > MAX_OUTPUT)
          throw new Error('Rex event output exceeded limit')
        let newline: number
        while ((newline = pending.indexOf('\n')) >= 0) {
          const parsed = parseRexEvent(pending.slice(0, newline))
          pending = pending.slice(newline + 1)
          if (parsed) yield parsed
        }
      }
      const code = await done
      if (signal.aborted) return
      if (/server went away/i.test(stderr))
        throw new RexServerRestarted('Rex server restarted')
      if (failure) throw failure
      if (code !== 0 && code !== null)
        throw new Error(`Rex event stream failed (${code})`)
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      stop()
      await done
    }
  }
}
