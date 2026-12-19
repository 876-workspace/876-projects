/** Gallery sections, in order. Later phases fill in the placeholders. */
export const GALLERY_SECTIONS = [
  { id: 'environment', label: 'Environment' },
  { id: 'overlays', label: 'Overlays' },
  { id: 'actions', label: 'Actions' },
  { id: 'states', label: 'States' },
] as const

export type GallerySectionId = (typeof GALLERY_SECTIONS)[number]['id']

export function resolveGallerySection(value: unknown): GallerySectionId {
  return (
    GALLERY_SECTIONS.find((section) => section.id === value)?.id ??
    'environment'
  )
}
