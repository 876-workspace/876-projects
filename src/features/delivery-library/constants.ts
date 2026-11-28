import { orgPageHref } from './data/hrefs'
import { withQuery } from './data/period'

export const DELIVERY_LIBRARY_MODULE = 'delivery-library'

export const DELIVERY_LIBRARY_NAV_KEY = 'cloud-delivery-library'

export const DELIVERY_RESOURCE_KINDS = [
  'stack',
  'starter',
  'skill',
  'component',
  'quality',
] as const

export type DeliveryResourceKind = (typeof DELIVERY_RESOURCE_KINDS)[number]

export const OFFERING_KINDS = [
  'website',
  'application',
  'integration',
  'consulting',
] as const

export const CAPABILITY_KINDS = ['base', 'addon', 'integration'] as const

export const DISCOVERY_DOCUMENT_CATEGORIES = [
  'brand assets',
  'content',
  'access',
  'references',
] as const

export const D08_DRAFT_NOTICE =
  'Draft AI / catalog recommendations — human review required (D08). AI never approves scope baselines, change orders, or engagement transitions.'

const RESOURCE_KIND_LABELS: Record<DeliveryResourceKind, string> = {
  stack: 'Stack',
  starter: 'Starter',
  skill: 'Skill',
  component: 'Component',
  quality: 'Quality',
}

const CAPABILITY_KIND_LABELS: Record<(typeof CAPABILITY_KINDS)[number], string> = {
  base: 'Base',
  addon: 'Add-on',
  integration: 'Integration',
}

/** `/x/delivery-library[/path]` */
export function deliveryLibraryHref(path: readonly string[] = []): string {
  return orgPageHref(DELIVERY_LIBRARY_MODULE, path)
}

/** `/x/delivery-library/offerings/<id>` */
export function deliveryLibraryOfferingHref(offeringId: string): string {
  return deliveryLibraryHref(['offerings', offeringId])
}

export type DeliveryLibrarySelectQuery = {
  engagementId?: string
  offeringId?: string
  inquiry?: string
}

/** `/x/delivery-library/select[?...]` */
export function deliveryLibrarySelectHref(
  query: DeliveryLibrarySelectQuery = {}
): string {
  return withQuery(deliveryLibraryHref(['select']), query)
}

/** `/x/delivery-library/selections/<id>` */
export function deliveryLibrarySelectionHref(selectionId: string): string {
  return deliveryLibraryHref(['selections', selectionId])
}

/** `/projects/<projectId>` */
export function projectDetailHref(projectId: string): string {
  return `/projects/${encodeURIComponent(projectId)}`
}

export function formatResourceKind(kind: string): string {
  return RESOURCE_KIND_LABELS[kind as DeliveryResourceKind] ?? kind
}

export function formatCapabilityKind(kind: string): string {
  return CAPABILITY_KIND_LABELS[kind as (typeof CAPABILITY_KINDS)[number]] ?? kind
}
