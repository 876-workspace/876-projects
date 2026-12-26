/** Gallery sections, in order. Later phases fill in the placeholders. */
export const GALLERY_SECTIONS = [
  { id: 'environment', label: 'Environment' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'actions', label: 'Actions' },
  { id: 'shell', label: 'Shell' },
  { id: 'lists', label: 'Lists' },
  { id: 'views', label: 'Views' },
  { id: 'records', label: 'Records' },
  { id: 'states', label: 'States' },
  { id: 'pwa', label: 'Install and offline' },
] as const

export type GallerySectionId = (typeof GALLERY_SECTIONS)[number]['id']

export function resolveGallerySection(value: unknown): GallerySectionId {
  return (
    GALLERY_SECTIONS.find((section) => section.id === value)?.id ??
    'environment'
  )
}

/** The shell section's fixture pages, one per top bar configuration. */
export const SHELL_FIXTURE_NAMES = [
  'root-list',
  'root-page',
  'pushed-list',
  'record',
  'form',
  'settings',
] as const

export type ShellFixtureName = (typeof SHELL_FIXTURE_NAMES)[number]

export function resolveShellFixture(value: unknown): ShellFixtureName | null {
  return SHELL_FIXTURE_NAMES.find((name) => name === value) ?? null
}

/** The records section's fixture pages (Phase 5). */
export const RECORD_FIXTURE_NAMES = [
  'issue',
  'long-title',
  'no-media',
  'archived',
  'viewer',
  'project',
  'form',
] as const

export type RecordFixtureName = (typeof RECORD_FIXTURE_NAMES)[number]

export function resolveRecordFixture(value: unknown): RecordFixtureName | null {
  return RECORD_FIXTURE_NAMES.find((name) => name === value) ?? null
}
