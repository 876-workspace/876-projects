/**
 * The comparison of `eight76 check live-view` as the agent service runs it:
 * every ten minutes, with one request for the whole machine. A difference is
 * reported when it stands in two runs, and once.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import {
  compareSession,
  formatDifference,
  liveSide,
  type Difference,
  type LiveApi,
  type LiveSide,
  type ToolSide,
} from '../../check-live-view.js'

const RUN_EVERY_MS = 10 * 60_000
/** The highest page of a request that expands lists. */
const PAGE = 10

export type MachineReading = {
  sides: Map<string, LiveSide>
  /** False when the answer left sessions out, which says nothing of them. */
  complete: boolean
  /** Where the next run starts; null from the top. */
  next: string | null
}

/** Every session of a machine that one request of the live view holds. */
export async function readLiveMachine(
  api: LiveApi,
  machineId: string,
  after: string | null
): Promise<MachineReading> {
  const { data, error } = await api.projects.live.orchestrators.list(
    api.organizationId,
    {
      scope: 'team',
      machine: machineId,
      limit: PAGE,
      ...(after ? { starting_after: after } : {}),
      expand: [
        'data.todos',
        'data.issues',
        'data.agents',
        'data.agents.data.todos',
        'data.agents.data.issue',
      ],
    },
    { signal: AbortSignal.timeout(10_000) }
  )
  if (error || !data) throw new Error(error?.message ?? 'no data')

  const sides = new Map<string, LiveSide>()
  let complete = !data.has_more && !after
  for (const card of data.data) {
    sides.set(card.id, liveSide(card, card.todos?.data ?? []))
    if (card.agents?.has_more) complete = false
    for (const agent of card.agents?.data ?? [])
      sides.set(agent.id, liveSide(agent, agent.todos?.data ?? []))
  }
  return {
    sides,
    complete,
    next: data.has_more ? (data.data.at(-1)?.id ?? null) : null,
  }
}

export type LiveViewRunOptions = {
  /** The sessions of this machine as their tools record them. */
  tools: () => Promise<ToolSide[]>
  live: (after: string | null) => Promise<MachineReading>
  /** Writes the entry in the inbox of the owner. */
  notify?: (differences: Difference[], lines: string[]) => Promise<void>
  log: (message: string) => void
  /** Keeps what stands over a restart of the service. */
  stateFile: string
  now?: () => number
}

/** Since when a difference stands, in Unix seconds. */
type Standing = Record<string, { since: number; reported: boolean }>

export function createLiveViewRun(options: LiveViewRunOptions) {
  const now = options.now ?? Date.now
  let standing: Standing | null = null
  let after: string | null = null
  let running: Promise<void> | null = null
  let timer: ReturnType<typeof setInterval> | undefined

  async function run() {
    const held: Standing = (standing ??= await readFile(
      options.stateFile,
      'utf8'
    )
      .then((text) => JSON.parse(text) as Standing)
      .catch(() => ({})))
    const tools = await options.tools()
    const listed = new Set(tools.map((tool) => tool.session))
    for (const key of Object.keys(held))
      if (!listed.has(key.split('|')[0]!)) delete held[key]

    const due: Difference[] = []
    // Without a session nothing is asked of the server.
    if (tools.length) {
      let reading: MachineReading
      try {
        reading = await options.live(after)
      } catch (error) {
        after = null
        throw error
      }
      after = reading.next
      for (const tool of tools) {
        const side = reading.sides.get(tool.session)
        if (!side && !reading.complete) continue
        const found = compareSession(tool, side ?? null, now())
        const keys = new Set(
          found.map((item) => `${item.session}|${item.field}`)
        )
        for (const key of Object.keys(held))
          if (key.startsWith(`${tool.session}|`) && !keys.has(key))
            delete held[key]
        for (const item of found) {
          const key = `${item.session}|${item.field}`
          const known = held[key]
          if (!known)
            held[key] = {
              since: Math.floor(now() / 1000),
              reported: false,
            }
          else if (!known.reported)
            due.push({ ...item, since: item.since ?? known.since })
        }
      }
    }

    if (due.length) {
      const lines = due.map((item) => formatDifference(item, now()))
      for (const line of lines) options.log(`live view differs: ${line}`)
      // Kept as unreported when the entry fails, so the next run writes it.
      await options.notify?.(due, lines)
      for (const item of due)
        held[`${item.session}|${item.field}`]!.reported = true
    }
    await mkdir(dirname(options.stateFile), { recursive: true, mode: 0o700 })
    await writeFile(options.stateFile, `${JSON.stringify(held)}\n`, {
      mode: 0o600,
    })
  }

  /** One run; a call during a run waits for that one. Never throws. */
  function pass(): Promise<void> {
    running ??= run()
      .catch((error: unknown) =>
        options.log(
          `live view check failed: ${error instanceof Error ? error.message : String(error)}`
        )
      )
      .finally(() => {
        running = null
      })
    return running
  }

  return {
    pass,
    start() {
      if (timer) return
      timer = setInterval(() => void pass(), RUN_EVERY_MS)
      timer.unref?.()
    },
    async stop() {
      clearInterval(timer)
      timer = undefined
      await running
    },
  }
}
