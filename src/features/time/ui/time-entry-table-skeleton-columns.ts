import type { DataTableSkeletonColumn } from '@/components/ui/components/data-table-skeleton'

/**
 * Skeleton columns mirroring `TimeEntryTable` headers so the loading state
 * shows the same columns the loaded table will.
 */
export const timeEntryTableSkeletonColumns: DataTableSkeletonColumn[] = [
  { label: 'Date' },
  { label: 'Context' },
  { label: 'Time' },
  { label: 'Duration' },
  { label: 'Worker' },
  { label: 'Status', cell: 'badge' },
  { label: 'Actions', srOnly: true, width: '48px' },
]
