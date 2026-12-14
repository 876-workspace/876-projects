import type { ModuleRowStatus } from './module-row-status'

export function resolveModuleSetupStatus(
  availability: ModuleRowStatus['status'],
  review: unknown
): 'Setup unavailable' | 'Reviewed' | 'Review needed' {
  if (availability !== 'enabled') return 'Setup unavailable'
  if (review === true) return 'Reviewed'
  if (review === false) return 'Review needed'
  return 'Setup unavailable'
}
