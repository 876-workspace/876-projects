/** Gallery sections, in order. Later phases fill in the placeholders. */
export const GALLERY_SECTIONS = [
  { id: 'environment', label: 'Environment' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'actions', label: 'Actions' },
  { id: 'shell', label: 'Shell' },
  { id: 'lists', label: 'Lists' },
  { id: 'states', label: 'States' },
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
