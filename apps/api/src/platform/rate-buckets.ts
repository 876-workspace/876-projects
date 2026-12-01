export class RateBuckets {
  private readonly buckets = new Map<string, { startedAt: number; count: number }>()

  constructor(
    private readonly windowMs: number,
    private readonly capacity = 10_000
  ) {}

  clear(): void {
    this.buckets.clear()
  }

  allow(key: string, limit: number, now: number): boolean {
    // Insertion order follows the start of each window. Drop expired keys
    // without scanning live buckets or scheduling a background timer.
    for (const [id, bucket] of this.buckets) {
      if (now - bucket.startedAt < this.windowMs) break
      this.buckets.delete(id)
    }
    const bucket = this.buckets.get(key)
    if (bucket) {
      if (bucket.count >= limit) return false
      bucket.count++
      return true
    }
    if (this.buckets.size >= this.capacity) return false
    this.buckets.set(key, { startedAt: now, count: 1 })
    return true
  }
}
