import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HeavyRequest } from '@876/projects/agent-daemon'
import { Costs } from './costs.js'
import { HeavyQueue, decideHeavyAdmission, heavyPriority, memoryReserveMb, type Capacity } from './queue.js'

function request(overrides: Partial<HeavyRequest> = {}): HeavyRequest {
  return { jobClass: 'test', key: 'projects:test', maxWaitMs: 60_000, ownerPid: 123,
    ownerStartTime: '12345', executionId: 'exec_worker', ...overrides }
}
function setup() {
  let capacity: Capacity = { availableMb: 4000, totalMb: 4096, cores: 2, pressure: 0 }
  let now = 0
  const activity = vi.fn(async (_id: string, _text: string, _running: boolean): Promise<void> => {})
  const alive = vi.fn(async () => true)
  const sample = vi.fn(async () => 1700)
  const costs = new Costs('/unused/costs.json')
  const record = vi.spyOn(costs, 'record').mockResolvedValue()
  const queue = new HeavyQueue({ costs, capacity: async () => capacity, now: () => now, activity, alive, sample })
  return { queue, activity, alive, sample, record, setCapacity: (value: Partial<Capacity>) => { capacity = { ...capacity, ...value } },
    setTime: (value: number) => { now = value } }
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

describe('heavy admission decision table', () => {
  const base = { availableMb: 4000, totalMb: 4096, cores: 2, pressure: 0 }
  it.each([
    [{ availableMb: 2303 }, 0, false, 'MB required'],
    [{ availableMb: 2304 }, 0, true, ''],
    [{ pressure: 19.99 }, 0, true, ''],
    [{ pressure: 20 }, 0, false, 'memory pressure'],
    [{ cores: 1 }, 1, false, 'limit 1'],
    [{ cores: 5 }, 2, false, 'limit 2'],
    [{ cores: 4 }, 1, true, ''],
    [{ totalMb: 8192, availableMb: 3071 }, 0, false, 'MB required'],
  ])('capacity %j and %i running -> admitted=%s', (override, running, admitted, reason) => {
    const result = decideHeavyAdmission({ ...base, ...override }, 1536, running)
    expect(result.admit).toBe(admitted)
    if (!result.admit) expect(result.reason).toContain(reason)
  })
  it('accounts for memory reserved before children allocate', () => {
    expect(decideHeavyAdmission({ ...base, cores: 8 }, 1536, 1, 2000).admit).toBe(false)
    expect(memoryReserveMb(4096)).toBe(768)
    expect(memoryReserveMb(4097)).toBe(1536)
  })
  it('orders exclusive jobs, orchestrators, workers, then background', () => {
    expect(['deploy', 'migrate'].map((jobClass) => heavyPriority(request({ jobClass: jobClass as 'deploy' | 'migrate' })))).toEqual([0, 0])
    expect(heavyPriority(request({ role: 'orchestrator' }))).toBe(1)
    expect(heavyPriority(request())).toBe(2)
    expect(heavyPriority(request({ executionId: undefined }))).toBe(3)
  })
})

describe('HeavyQueue', () => {
  it('admits ordinary work without waiting for an unreachable activity API', async () => {
    const { queue, activity } = setup()
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    activity.mockImplementationOnce(() => pending)
    try {
      expect((await queue.enqueue(request())).state).toBe('admitted')
    } finally { release(); await queue.stop() }
  })
  it('serializes two jobs and updates activity when capacity is released', async () => {
    const { queue, activity } = setup()
    const first = await queue.enqueue(request())
    const second = await queue.enqueue(request({ key: 'console:typecheck' }))
    expect(first.state).toBe('admitted')
    expect(second).toMatchObject({ state: 'queued', reason: expect.stringContaining('behind projects:test') })
    await queue.finish(first.id)
    expect(queue.status(second.id).state).toBe('admitted')
    expect(activity.mock.calls.map((call) => call[1])).toContain('running console:typecheck')
    await queue.stop()
  })
  it('lets higher priority work overtake pending work and keeps FIFO within a priority', async () => {
    const { queue, setCapacity, activity } = setup()
    setCapacity({ availableMb: 0 })
    const worker = await queue.enqueue(request())
    const orchestrator = await queue.enqueue(request({ role: 'orchestrator', key: 'console:check' }))
    const deploy = await queue.enqueue(request({ jobClass: 'deploy', key: 'console:deploy' }))
    expect(queue.status(worker.id).position).toBe(3)
    expect(activity.mock.calls.some((call) => String(call[1]).includes('2nd, behind console:deploy'))).toBe(true)
    setCapacity({ availableMb: 4000 })
    await queue.tick()
    expect(queue.status(deploy.id).state).toBe('admitted')
    await queue.finish(deploy.id)
    expect(queue.status(orchestrator.id).state).toBe('admitted')
    expect(queue.status(worker.id).state).toBe('queued')
    await queue.stop()
  })
  it('admits multiple jobs only when both slots and reserved memory allow them', async () => {
    const { queue, setCapacity } = setup()
    setCapacity({ availableMb: 10_000, totalMb: 16_384, cores: 4 })
    const jobs = await Promise.all([queue.enqueue(request()), queue.enqueue(request())])
    await queue.tick()
    expect(jobs.map((job) => queue.status(job.id).state)).toEqual(['admitted', 'admitted'])
    await queue.stop()
  })
  it('expires a wait and never starts an expired job after capacity returns', async () => {
    const { queue, setCapacity, setTime } = setup()
    setCapacity({ pressure: 40 })
    const job = await queue.enqueue(request({ maxWaitMs: 100 }))
    setTime(100)
    await queue.tick()
    expect(queue.status(job.id)).toMatchObject({ state: 'expired', reason: expect.stringContaining('pressure') })
    setCapacity({ pressure: 0 })
    await queue.tick()
    expect(queue.status(job.id).state).toBe('expired')
    await queue.stop()
  })
  it('reaps dead clients by pid/start identity and learns the process tree peak', async () => {
    const { queue, alive, sample, record, setTime } = setup()
    const job = await queue.enqueue(request())
    await queue.started(job.id, 200, '54321')
    setTime(2000)
    await queue.tick()
    expect(sample).toHaveBeenCalledWith(200, '54321')
    setTime(2500)
    await queue.tick()
    expect(sample).toHaveBeenCalledTimes(1)
    alive.mockResolvedValue(false)
    await queue.tick()
    expect(queue.status(job.id).state).toBe('failed')
    expect(record).toHaveBeenCalledWith('projects:test', 1700, 4096)
    await queue.stop()
  })
})
