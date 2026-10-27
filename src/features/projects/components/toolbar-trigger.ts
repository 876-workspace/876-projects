export function projectsToolbarTriggerClass(): string {
  // Mirrors the secondary small Projects button so popover/sheet triggers
  // render identically without nesting a button inside a trigger.
  return 'border-line bg-surface text-fg hover:bg-surface-2 inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border px-3 text-xs font-medium whitespace-nowrap transition-colors'
}
