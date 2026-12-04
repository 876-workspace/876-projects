/** Admission limits shared with a queued heavy job, which must not load the queue. */

/** Memory pressure at or above this percentage admits no new worker or heavy job. */
export const MEMORY_PRESSURE_LIMIT = 20

/** Memory admission keeps free for the rest of the machine. */
export const memoryReserveMb = (totalMb: number) =>
  totalMb <= 4096 ? 768 : 1536
