import { nowUnixSeconds } from '../../core/lib/timestamps.js'

export function isExpired(item: { expires_at?: number | null }): boolean {
  return item.expires_at != null && item.expires_at < nowUnixSeconds()
}
