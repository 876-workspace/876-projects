import type {
  Branding as CoreBranding,
  BrandingUpdate,
} from '../../core/lib/branding/index.js'

/** The branding fields are owned by the shared Core contract. */
export type Branding = CoreBranding & {
  object: 'branding'
  updatedAt: number | null
}

export type BrandingUpdateParams = BrandingUpdate
