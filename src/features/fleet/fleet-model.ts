import {
  formatResetDuration,
  type Machine,
  type UsageLimitReading,
} from '@876/projects/contracts'

/** Pressure at or above this percentage is shown as high, as in the fleet text. */
export const HIGH_PRESSURE_PERCENT = 10

const GIB = 1024 ** 3

export function formatGiB(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'Unknown'
  return `${(bytes / GIB).toFixed(bytes >= 10 * GIB ? 0 : 1)} GB`
}

export function formatMb(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
}

/** `90s`, `4m`, `1h20m` for a duration in milliseconds. */
export function formatMs(ms: number): string {
  if (!(ms > 0)) return 'None'
  return formatResetDuration(Math.round(ms / 1000))
}

export type MachineStateLabel = 'Offline' | 'Draining' | 'Online'

/** Offline wins: a machine that stopped reporting is not draining, it is gone. */
export function machineStateLabel(
  machine: Pick<Machine, 'online' | 'draining'>
): MachineStateLabel {
  if (!machine.online) return 'Offline'
  return machine.draining ? 'Draining' : 'Online'
}

export type CapacityView = {
  /** Share of memory in use, 0-100, or null when no snapshot was sent. */
  usedPercent: number | null
  availableBytes: number | null
  totalBytes: number | null
  pressure: number | null
  pressureLabel: 'High' | 'Low' | 'Unknown'
}

export function capacityView(machine: Machine): CapacityView {
  const snapshot = machine.snapshot
  if (!snapshot)
    return {
      usedPercent: null,
      availableBytes: null,
      totalBytes: machine.facts?.totalMemoryBytes ?? null,
      pressure: null,
      pressureLabel: 'Unknown',
    }
  const total = snapshot.totalMemoryBytes
  const available = snapshot.availableMemoryBytes
  const pressure =
    snapshot.memoryPressure === null && snapshot.cpuPressure === null
      ? null
      : Math.max(snapshot.memoryPressure ?? 0, snapshot.cpuPressure ?? 0)
  return {
    usedPercent:
      total > 0
        ? Math.min(100, Math.max(0, Math.round((1 - available / total) * 100)))
        : null,
    availableBytes: available,
    totalBytes: total,
    pressure,
    pressureLabel:
      pressure === null
        ? 'Unknown'
        : pressure >= HIGH_PRESSURE_PERCENT
          ? 'High'
          : 'Low',
  }
}

export function diskView(machine: Machine): {
  usedPercent: number | null
  freeBytes: number | null
  totalBytes: number | null
  alert: boolean
} {
  const total =
    machine.snapshot?.diskTotalBytes ?? machine.facts?.diskTotalBytes ?? null
  const free =
    machine.snapshot?.diskFreeBytes ?? machine.facts?.diskFreeBytes ?? null
  const usedPercent =
    total !== null && free !== null && total > 0
      ? Math.round((1 - free / total) * 100)
      : (machine.cleanup?.diskUsedPercent ?? null)
  return {
    usedPercent,
    freeBytes: free,
    totalBytes: total,
    alert: machine.cleanup?.diskAlert ?? false,
  }
}

/** Machine label for an id, falling back to the id so a row never goes blank. */
export function machineLabel(
  machines: readonly Pick<Machine, 'id' | 'label'>[],
  id: string
): string {
  return machines.find((machine) => machine.id === id)?.label ?? id
}

// ---- Quota -----------------------------------------------------------------

/** `5-hour` or `weekly`, with a leading `~` when the window length is inferred. */
export function windowLabel(
  reading: Pick<
    UsageLimitReading,
    'windowKind' | 'windowMinutes' | 'provenance'
  >
): string {
  const kind = reading.windowKind
    .replace(/_/g, ' ')
    .replace(/^five hour$/, '5-hour')
  return reading.windowMinutes === null || reading.provenance === 'inferred'
    ? `~${kind}`
    : kind
}
