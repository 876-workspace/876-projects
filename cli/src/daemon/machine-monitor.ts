import { chmod, readFile, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import type { MachineEnrollment, MachineFacts, MachineInventories } from '@876/projects'

export type MachineCredential = {
  machineId: string
  credential: string
  accountRefSalt?: string
}

export async function readMachineCredential(
  homeDir: string
): Promise<MachineCredential | null> {
  try {
    const parsed = JSON.parse(
      await readFile(join(homeDir, '.876', 'machine-credential.json'), 'utf8')
    ) as Partial<MachineCredential>
    if (
      typeof parsed.machineId !== 'string' ||
      !parsed.machineId ||
      typeof parsed.credential !== 'string' ||
      !parsed.credential
    ) {
      return null
    }
    return {
      machineId: parsed.machineId,
      credential: parsed.credential,
      ...(typeof parsed.accountRefSalt === 'string' && parsed.accountRefSalt
        ? { accountRefSalt: parsed.accountRefSalt }
        : {}),
    }
  } catch {
    return null
  }
}
import type { DaemonApi } from './api.js'
import {
  MachineInventory,
  MachineSampler,
  machineConfig,
  machineFacts,
  type MachineConfig,
} from './machine.js'
import type { ProcessObserver } from './observer.js'

/** One machine sample per heartbeat, including when no executions are running. */
export class MachineMonitor {
  private credential: string | null = null
  private accountRefSaltValue: string | null = null
  private enrolled = false
  private config: MachineConfig | null = null
  private facts: MachineFacts | null = null
  private inventories: MachineInventories | null = null
  private inventory: MachineInventory | null = null
  private repositories: { id: string; url: string | null }[] = []
  private pending: Promise<void> | null = null
  private draining = false
  private lastTick = 0
  private lastInventoryPublished = 0
  readonly sampler: MachineSampler

  constructor(
    private readonly homeDir: string,
    readonly id: string,
    private readonly api: () => DaemonApi | null,
    private readonly observer?: ProcessObserver,
    private readonly onEnrolled?: (
      enrolled: MachineEnrollment
    ) => Promise<void> | void
  ) {
    this.sampler = new MachineSampler(homeDir)
  }

  get isDraining() {
    return this.draining
  }

  get accountRefSalt(): string | null {
    return this.accountRefSaltValue
  }

  tick(
    processIds: string[] = [],
    queuedCount = 0,
    force = false
  ): Promise<void> {
    if (!force && Date.now() - this.lastTick < 60_000)
      return this.pending ?? Promise.resolve()
    this.pending ??= this.publish(processIds, queuedCount).finally(() => {
      this.pending = null
    })
    return this.pending
  }

  private async publish(processIds: string[], queuedCount: number) {
    const api = this.api()
    if (!api?.enrollMachine || !api.machineHeartbeat) return
    const file = join(this.homeDir, '.876', 'machine-credential.json')
    this.config ??= await machineConfig(this.homeDir)
    const facts = await machineFacts(this.homeDir)
    // Free disk is a live snapshot fact; it must not trigger fixed-fact updates.
    const fixed = (value: MachineFacts) =>
      JSON.stringify({ ...value, diskFreeBytes: null })
    const changedFacts = !this.facts || fixed(facts) !== fixed(this.facts)
    if (!this.enrolled) {
      try {
        const saved = JSON.parse(await readFile(file, 'utf8')) as {
          machineId: string
          credential: string
          accountRefSalt?: string
        }
        if (saved.machineId !== this.id || typeof saved.credential !== 'string')
          throw new Error('Machine credential does not match machine-id.')
        await chmod(file, 0o600)
        this.credential = saved.credential
        if (typeof saved.accountRefSalt === 'string' && saved.accountRefSalt) {
          this.accountRefSaltValue = saved.accountRefSalt
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      if (!this.credential) {
        this.credential = `machine_${randomBytes(32).toString('base64url')}`
        await writeFile(
          file,
          JSON.stringify({ machineId: this.id, credential: this.credential }),
          { mode: 0o600 }
        )
        await chmod(file, 0o600)
      }
      const enrolled = await api.enrollMachine(
        {
          machineId: this.id,
          label: this.config.label,
          role: this.config.role,
          facts,
        },
        this.credential
      )
      this.credential = enrolled.credential
      this.accountRefSaltValue = enrolled.accountRefSalt
      await writeFile(file, JSON.stringify(enrolled), { mode: 0o600 })
      await chmod(file, 0o600)
      this.enrolled = true
      await this.onEnrolled?.(enrolled)
    }
    const sample = await this.sampler.sample(processIds, queuedCount)
    const publishSnapshot = this.sampler.shouldPublish(sample)
    this.inventory ??= new MachineInventory(this.homeDir, this.config.roots)
    // Tool probes are cached for six hours; names/mtimes and checkouts refresh here.
    const inventories = await this.inventory.collect(this.repositories)
    const inventoryChanged =
      inventories.refreshedAt - this.lastInventoryPublished >= 6 * 3600 ||
      JSON.stringify({ ...inventories, refreshedAt: 0 }) !==
        JSON.stringify(
          this.inventories && { ...this.inventories, refreshedAt: 0 }
        )
    // Observation never blocks the heartbeat: a failed scan sends nothing new.
    const scan = await this.observer?.scan().catch(() => null)
    const result = await api.machineHeartbeat(this.id, this.credential!, {
      sampledAt: sample.sampledAt,
      ...(scan?.changed ? { processes: scan.processes } : {}),
      ...(publishSnapshot ? { snapshot: sample } : {}),
      ...(changedFacts ? { facts } : {}),
      ...(inventoryChanged ? { inventories } : {}),
    })
    if (scan?.changed) this.observer?.sentSet(scan.processes)
    this.draining = result.draining
    this.repositories = result.repositories
    if (publishSnapshot) this.sampler.publishedSnapshot(sample)
    this.facts = facts
    this.inventories = inventories
    if (inventoryChanged) this.lastInventoryPublished = inventories.refreshedAt
    this.lastTick = Date.now()
  }

  async settle() {
    await this.pending?.catch(() => undefined)
  }
}
