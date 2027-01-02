/**
 * The mirror against real files and a small server: what Claude Code writes in
 * a temporary folder has to arrive, whatever is lost on the way.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ReportedSessionState } from '@876/projects'
import { createDaemonHttpApi } from '@876/projects/agent-daemon'
import { processStartTime, registerPid } from '@876/projects/agent-lineage'
import { writeState } from '@876/projects/agent-session-state'
import type { ReportedTodo } from '@876/projects/session-states'

import { createDaemonApi } from '../api.js'
import { Outbox } from '../outbox.js'
import type { Entry } from '../state.js'
import { createMirror } from './mirror.js'
import { createSessionList } from './sessions.js'
import { createClaudeSource } from './sources/claude.js'

const MACHINE = 'machine_1'

type Held = { fingerprint: string | null; items: ReportedTodo[] }

/** What the session-states route does, as far as the machine can tell. */
function fakeServer() {
  const held = new Map<string, Held>()
  const bodies: string[] = []
  const ended: string[] = []
  const state = {
    status: 200,
    /** Sessions the server says are not bound to this machine. */
    elsewhere: new Set<string>(),
    stored: 0,
  }

  const answer = (entry: ReportedSessionState) => {
    const session = entry.session
    if (ended.includes(session))
      return { session, state: 'refused', reason: 'session-ended' }
    if (state.elsewhere.has(session))
      return { session, state: 'refused', reason: 'not-on-this-machine' }
    const stored = held.get(session)
    if (!entry.todos || stored?.fingerprint === entry.todos.fingerprint)
      return { session, state: 'confirmed' }
    if (!entry.todos.items) return { session, state: 'todos-needed' }
    const { fingerprint, items } = entry.todos
    const finished =
      !items.length &&
      stored?.items.every((item) => ['done', 'skipped'].includes(item.status))
    held.set(session, {
      fingerprint,
      items: finished ? stored!.items : items,
    })
    state.stored += 1
    return { session, state: 'confirmed' }
  }

  const server: Server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      bodies.push(body)
      const send = (status: number, payload: object) => {
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(JSON.stringify(payload))
      }
      if (state.status !== 200)
        return send(state.status, {
          data: null,
          error: { code: 'projects/service-unavailable', message: 'Away.' },
        })
      const url = request.url ?? ''
      const end = /agent-sessions\/([^/]+)\/end$/.exec(url)
      if (end) {
        ended.push(end[1]!)
        return send(200, { data: {}, error: null })
      }
      const { sessions } = JSON.parse(body) as {
        sessions: ReportedSessionState[]
      }
      send(200, {
        data: { object: 'list', data: sessions.map(answer) },
        error: null,
      })
    })
  })

  return { server, held, bodies, ended, state, answer }
}

let home: string
let server: ReturnType<typeof fakeServer>
let baseUrl: string
let clock: number
let logs: string[]
let rebound: string[]
let entries: Entry[]
const processes: ChildProcess[] = []

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'mirror-'))
  server = fakeServer()
  await new Promise<void>((resolve) =>
    server.server.listen(0, '127.0.0.1', resolve)
  )
  baseUrl = `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`
  clock = Date.now()
  logs = []
  rebound = []
  entries = []
})

afterEach(async () => {
  for (const child of processes.splice(0)) child.kill('SIGKILL')
  server.server.closeAllConnections()
  await new Promise((resolve) => server.server.close(resolve))
  await rm(home, { recursive: true, force: true })
})

const project = () => join(home, '.claude', 'projects', '-work-sample')
const transcript = (native: string) => join(project(), `${native}.jsonl`)
const tasksFolder = (native: string) => join(home, '.claude', 'tasks', native)

const line = (entry: object) => `${JSON.stringify(entry)}\n`

const toolCall = (name: string, input: object) =>
  line({
    type: 'assistant',
    timestamp: new Date().toISOString(),
    message: {
      model: 'claude-sonnet-5-6',
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: 'toolu_1', name, input }],
    },
  })

/** A chat that a hook or the MCP server registered, with its own process. */
async function chat(
  native: string,
  executionId: string,
  options: { startTime?: string; transcript?: string } = {}
) {
  const child = spawn('sleep', ['60'])
  processes.push(child)
  await registerPid(home, {
    pid: child.pid!,
    startTime: options.startTime ?? (await processStartTime(child.pid!))!,
    harness: 'claude-code',
    nativeSessionId: native,
    nativeRef: `claude-code:${native}`,
    executionId,
    cwd: '/work/sample',
    registeredAt: Date.now(),
    configDir: join(home, '.claude'),
  })
  await mkdir(project(), { recursive: true })
  await writeFile(
    transcript(native),
    options.transcript ??
      toolCall('Bash', {
        command: 'pnpm test',
        description: 'PRIVATE description of the command',
      })
  )
}

const writeTask = async (
  native: string,
  id: string,
  subject: string,
  status = 'pending'
) => {
  await mkdir(tasksFolder(native), { recursive: true })
  await writeFile(
    join(tasksFolder(native), `${id}.json`),
    JSON.stringify({
      id,
      subject,
      status,
      description: 'PRIVATE notes of the task',
    })
  )
}

const titles = (executionId: string) =>
  server.held
    .get(executionId)
    ?.items.map((item) => `${item.title}:${item.status}`)

/** One run of the agent service: what a restart throws away. */
function service() {
  const api = createDaemonApi(
    createDaemonHttpApi({
      baseUrl,
      organizationId: 'org_1',
      credential: { headersFor: async () => ({ data: {}, error: null }) },
    })
  )
  const outbox = new Outbox(
    join(home, 'outbox.jsonl'),
    (op) => api.deliver(op),
    {
      now: () => clock,
      warn: () => {},
      onError: () => {},
      onDelivered: () => {},
    }
  )
  const mirror = createMirror({
    sources: [createClaudeSource({ memoryDir: join(home, '.876', 'mirror') })],
    sessions: createSessionList({
      homeDir: home,
      entries: () => entries,
      now: () => clock,
    }),
    send: (sessions) =>
      api.sessionStates!(MACHINE, 'machine_key', { sessions }),
    endSession: async (executionId, end) => {
      await outbox.enqueue(`mirror-end:${executionId}`, executionId, {
        kind: 'end-session',
        body: end,
      })
    },
    rebind: async ({ binding }) => {
      rebound.push(binding.executionId)
    },
    log: (message) => logs.push(message),
    now: () => clock,
  })

  /** Runs the loop of the service for a time, and its outbox beside it. */
  const run = async (seconds: number) => {
    for (let second = 0; second < seconds; second++) {
      await mirror.pass()
      await outbox.flush()
      clock += 1_000
    }
  }

  /** The heartbeat of the machine, answered by the server. */
  const heartbeat = () => {
    const report = mirror.heartbeat()
    if (report) report.answered(report.sessions.map(server.answer) as never[])
    return report?.sessions
  }

  return { mirror, outbox, run, heartbeat }
}

describe('mirror of Claude Code', () => {
  it('holds the same list within 5 seconds of each change of a task', async () => {
    await chat('native-1', 'agex_1')
    const { run } = service()
    await run(3)

    await writeTask('native-1', '1', 'Read the plan', 'in_progress')
    await run(6)
    expect(titles('agex_1')).toEqual(['Read the plan:in_progress'])

    await writeTask('native-1', '1', 'Read the plan', 'completed')
    await run(6)
    expect(titles('agex_1')).toEqual(['Read the plan:done'])

    await writeTask('native-1', '2', 'Write the code')
    await run(6)
    await writeTask('native-1', '2', 'Write the reader')
    await run(6)
    expect(titles('agex_1')).toEqual([
      'Read the plan:done',
      'Write the reader:pending',
    ])

    await unlink(join(tasksFolder('native-1'), '1.json'))
    await run(6)
    expect(titles('agex_1')).toEqual(['Write the reader:pending'])
  })

  it('sends the same list after changes made while the service was stopped', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'One')
    const before = service()
    await before.run(3)
    await before.mirror.stop()

    await writeTask('native-1', '1', 'One', 'completed')
    await writeTask('native-1', '2', 'Two')
    await writeTask('native-1', '3', 'Three')
    await service().run(1)

    expect(titles('agex_1')).toEqual([
      'One:done',
      'Two:pending',
      'Three:pending',
    ])
  })

  it('sends the present list once after the server was away', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'First')
    server.state.status = 503
    const { run } = service()
    await run(10)
    await writeTask('native-1', '1', 'Second')
    await run(20)

    server.state.status = 200
    await run(60)

    expect(server.state.stored).toBe(1)
    expect(titles('agex_1')).toEqual(['Second:pending'])
    // Once for each new reason, not once for each try.
    expect(logs).toEqual([
      'mirror: session-states of agex_1 failed: projects/service-unavailable',
    ])
  })

  it('sends the list again when the server lost its fingerprint', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'Kept')
    const { run, heartbeat } = service()
    await run(3)
    server.held.set('agex_1', { fingerprint: null, items: [] })

    heartbeat()
    await run(6)

    expect(titles('agex_1')).toEqual(['Kept:pending'])
  })

  it('leaves the list alone while a task file is half written', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'Whole', 'in_progress')
    const { run, heartbeat } = service()
    await run(3)

    await writeFile(join(tasksFolder('native-1'), '1.json'), '{"id":"1","sub')
    await run(6)
    expect(heartbeat()).toMatchObject([
      { todos: null, unreadable: 'task 1.json: cannot be parsed' },
    ])
    expect(titles('agex_1')).toEqual(['Whole:in_progress'])

    await writeTask('native-1', '1', 'Whole', 'completed')
    await run(6)
    expect(titles('agex_1')).toEqual(['Whole:done'])
  })

  it('keeps a finished list when its folder is emptied, also after a restart', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'Done', 'completed')
    const before = service()
    await before.run(3)
    await unlink(join(tasksFolder('native-1'), '1.json'))
    await before.run(8)
    expect(titles('agex_1')).toEqual(['Done:done'])

    const after = service()
    await after.run(3)

    // An emptied folder still reads as an empty list, and not as none.
    expect(after.heartbeat()?.[0]?.todos).not.toBeNull()
    expect(titles('agex_1')).toEqual(['Done:done'])
  })

  it('gives two sessions of one project folder each its own list', async () => {
    await chat('native-1', 'agex_1')
    await chat('native-2', 'agex_2')
    await writeTask('native-1', '1', 'Of the first')
    await writeTask('native-2', '1', 'Of the second')

    await service().run(3)

    expect(titles('agex_1')).toEqual(['Of the first:pending'])
    expect(titles('agex_2')).toEqual(['Of the second:pending'])
  })

  it('does not mirror a pid that another process uses now', async () => {
    await chat('native-1', 'agex_1', { startTime: '1' })
    await writeTask('native-1', '1', 'Of a process that is gone')
    const { run, heartbeat } = service()

    await run(3)

    expect(heartbeat()).toBeUndefined()
    expect(server.bodies).toEqual([])
  })

  it('mirrors a managed worker of the engine', async () => {
    const child = spawn('sleep', ['60'])
    processes.push(child)
    await mkdir(project(), { recursive: true })
    await writeFile(
      transcript('native-9'),
      toolCall('Read', { file_path: 'a' })
    )
    await writeTask('native-9', '1', 'Of the worker')
    entries.push({
      managed: true,
      phase: 'running',
      executionId: 'agex_worker',
      pid: child.pid!,
      startTime: await processStartTime(child.pid!),
      nativeRef: 'claude-code:native-9',
      cwd: '/work/sample',
      launch: { installEnv: { CLAUDE_CONFIG_DIR: join(home, '.claude') } },
    } as unknown as Entry)

    await service().run(3)

    expect(titles('agex_worker')).toEqual(['Of the worker:pending'])
  })

  it('confirms a chat that is quiet for 30 minutes as running each minute', async () => {
    await chat('native-1', 'agex_1')
    const { mirror, run, heartbeat } = service()
    await run(3)

    for (let minute = 0; minute < 30; minute++) {
      expect(heartbeat()).toMatchObject([
        { session: 'agex_1', process: 'running' },
      ])
      clock += 57_000
      await run(3)
    }

    // The process counts as heard while the answers keep coming.
    expect(mirror.reports('agex_1')).toBe(true)
    clock += 240_000
    expect(mirror.reports('agex_1')).toBe(false)
    // Nothing but the heartbeat was asked of the server.
    expect(server.bodies).toEqual([])
  })

  it('sends the activity and the model, and no description or prompt', async () => {
    await chat('native-1', 'agex_1')
    await appendFile(
      transcript('native-1'),
      line({
        type: 'user',
        message: { content: 'PRIVATE prompt of the person' },
      }) +
        toolCall('Edit', {
          file_path: '/work/sample/src/mirror.ts',
          new_string: 'PRIVATE content of the file',
        })
    )
    await writeTask('native-1', '1', 'Public title')
    const { run, heartbeat } = service()

    await run(3)

    const [entry] = heartbeat()!
    expect(entry).toMatchObject({
      activity: { text: expect.stringContaining('mirror.ts'), kind: 'editing' },
      model: 'claude-sonnet-5-6',
    })
    const sent = server.bodies.join('') + JSON.stringify(entry)
    expect(sent).toContain('Public title')
    expect(sent).not.toContain('PRIVATE')
  })

  it('binds a session again that the server has on another machine, once', async () => {
    await chat('native-1', 'agex_1')
    server.state.elsewhere.add('agex_1')
    const { run, heartbeat } = service()
    await run(3)

    heartbeat()
    await run(60)
    heartbeat()

    expect(rebound).toEqual(['agex_1'])
  })

  it('leaves a session the server ended alone, and asks again after ten minutes', async () => {
    await chat('native-1', 'agex_1')
    await writeTask('native-1', '1', 'One')
    server.ended.push('agex_1')
    const { run, heartbeat } = service()
    await run(3)

    heartbeat()
    await run(3)

    expect(heartbeat()).toBeUndefined()

    // The server took it back meanwhile.
    server.ended.length = 0
    await run(10 * 60 + 3)
    expect(heartbeat()).toHaveLength(1)
    expect(titles('agex_1')).toEqual(['One:pending'])
  })

  describe('a sub-agent', () => {
    const subagents = () => join(project(), 'native-1', 'subagents')

    async function withSubagent(last: object) {
      await chat('native-1', 'agex_1')
      await writeState(home, 'native-1', {
        harness: 'claude-code',
        sessionId: 'agex_1',
        children: { a1b2c3: 'agex_child' },
        childToolUses: { toolu_agent: 'a1b2c3' },
      })
      await mkdir(subagents(), { recursive: true })
      await writeFile(
        join(subagents(), 'agent-a1b2c3.jsonl'),
        line({ ...last, isSidechain: true })
      )
    }

    const working = {
      type: 'assistant',
      message: {
        model: 'claude-haiku-5-5',
        content: [{ type: 'tool_use', id: 't', name: 'Read', input: {} }],
      },
    }

    it.each([
      [
        'the result of its call',
        {
          type: 'user',
          toolUseResult: { agentId: 'a1b2c3', status: 'completed' },
          message: { content: [] },
        },
        'completed',
      ],
      [
        'a call that failed',
        {
          type: 'user',
          toolUseResult: 'Error',
          message: {
            content: [
              {
                type: 'tool_result',
                tool_use_id: 'toolu_agent',
                is_error: true,
              },
            ],
          },
        },
        'failed',
      ],
      [
        'the notice of a background one',
        {
          type: 'queue-operation',
          operation: 'enqueue',
          content:
            '<task-notification>\n<task-id>a1b2c3</task-id>\n<status>killed</status>\n</task-notification>',
        },
        'canceled',
      ],
    ])(
      'ends with %s, also after the server was away',
      async (_, ending, outcome) => {
        await withSubagent(working)
        const { run, outbox } = service()
        await run(3)
        expect(outbox.depth).toBe(0)

        server.state.status = 503
        await appendFile(transcript('native-1'), line(ending))
        await run(5)
        expect(outbox.depth).toBe(1)

        server.state.status = 200
        await run(70)

        expect(server.ended).toEqual(['agex_child'])
        expect(
          JSON.parse(server.bodies.find((b) => b.includes('outcome'))!)
        ).toMatchObject({ outcome })
      }
    )

    it('does not end at the asynchronous launch, but at its own answer', async () => {
      await withSubagent(working)
      await appendFile(
        transcript('native-1'),
        line({
          type: 'user',
          toolUseResult: { agentId: 'a1b2c3', status: 'async_launched' },
          message: { content: [] },
        })
      )
      const { run } = service()
      await run(10)
      expect(server.ended).toEqual([])

      const file = join(subagents(), 'agent-a1b2c3.jsonl')
      await appendFile(
        file,
        line({
          type: 'assistant',
          isSidechain: true,
          message: {
            model: 'claude-haiku-5-5',
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: 'PRIVATE answer' }],
          },
        })
      )
      // The file has rested.
      const past = new Date(clock - 10_000)
      await utimes(file, past, past)
      await run(5)

      expect(server.ended).toEqual(['agex_child'])
      expect(await readdir(subagents())).toEqual(['agent-a1b2c3.jsonl'])
    })
  })
})
