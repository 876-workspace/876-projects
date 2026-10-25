/**
 * A document type whose default note and terms are shared by 876 Invoice and
 * 876 Books.
 */
export type DocumentPreferenceType =
  'quote' | 'invoice' | 'sales-receipt' | 'credit-note'

/**
 * This object represents an organization's default customer note and terms
 * for one document type. New documents copy these values when created.
 */
export interface DocumentPreference {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'document-preference'

  /**
   * The document type these defaults apply to.
   */
  documentType: DocumentPreferenceType

  /**
   * The default note shown to the customer.
   */
  customerNote: string | null

  /**
   * The default terms and conditions.
   */
  termsAndConditions: string | null

  /**
   * Time at which the defaults were last updated, or `null` when never set.
   * Measured in seconds since the Unix epoch.
   */
  updatedAt: number | null
}

/**
 * Parameters for updating one document type's defaults. An omitted field is
 * left unchanged; `null` or a blank string clears it.
 */
export interface DocumentPreferenceUpdateParams {
  /**
   * The default note shown to the customer. At most 5,000 characters.
   */
  customerNote?: string | null

  /**
   * The default terms and conditions. At most 5,000 characters.
   */
  termsAndConditions?: string | null
}
