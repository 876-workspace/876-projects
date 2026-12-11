export function runsProjectLabel(name: string | null | undefined): string {
  return name?.trim() || 'Unknown project'
}
