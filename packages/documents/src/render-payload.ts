import { z } from 'zod'
import { brandingSchema } from '@876/core/branding'
import {
  DOCUMENT_DETAIL_FIELD_KEYS,
  templateFileIdSchema,
  documentTemplateLayoutKeySchema,
  documentTemplateSettingsSchema,
  documentTemplateTypeSchema,
} from '@876/core/document-templates'
import type { TemplatedDocumentData } from './types'

const nullable = z.string().nullable().optional()
const addressSchema = z.strictObject({
  line1: z.string().nullable(),
  line2: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  postalCode: z.string().nullable(),
  country: z.string().nullable(),
})
const imageUrlSchema = z
  .string()
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
const partySchema = z.strictObject({
  name: z.string(),
  email: nullable,
  phone: nullable,
})
export const templatedDocumentDataSchema: z.ZodType<TemplatedDocumentData> =
  z.strictObject({
    status: z
      .strictObject({
        label: z.string(),
        tone: z.enum(['paid', 'partial', 'overdue', 'void', 'draft']),
      })
      .nullable()
      .optional(),
    seller: partySchema.extend({
      logoUrl: imageUrlSchema.nullable().optional(),
      website: nullable,
      taxId: nullable,
      address: addressSchema.nullable().optional(),
    }),
    recipient: partySchema.extend({
      billingAddress: addressSchema.nullable().optional(),
      shippingAddress: addressSchema.nullable().optional(),
    }),
    details: z.partialRecord(
      z.enum(DOCUMENT_DETAIL_FIELD_KEYS),
      z.string().nullable()
    ),
    detailsCustomFields: z
      .array(
        z.strictObject({
          key: z.string(),
          label: z.string(),
          value: z.string(),
        })
      )
      .optional(),
    customColumns: z
      .array(z.strictObject({ key: z.string(), label: z.string() }))
      .optional(),
    lines: z.array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        description: nullable,
        sku: nullable,
        quantity: z.string(),
        unit: nullable,
        rate: z.string(),
        discount: nullable,
        tax: nullable,
        taxRate: nullable,
        amount: z.string(),
        source: z.enum(['time']).nullable().optional(),
        hours: z.string().max(32).nullable().optional(),
        customFields: z.record(z.string(), z.string()).optional(),
      })
    ),
    totals: z.strictObject({
      subtotal: nullable,
      discount: nullable,
      shipping: nullable,
      adjustment: nullable,
      tax: nullable,
      taxableAmount: nullable,
      total: nullable,
      amountPaid: nullable,
      amountCredited: nullable,
      refunds: nullable,
      writeOff: nullable,
      retention: nullable,
      balanceDue: nullable,
      amountInWords: nullable,
    }),
    taxSummary: z.array(
      z.strictObject({ label: z.string(), rate: nullable, amount: z.string() })
    ),
    notes: nullable,
    terms: nullable,
    paymentUrl: nullable,
    paymentOptions: z.array(z.string()),
    bankDetails: z.array(
      z.strictObject({ label: z.string(), value: z.string() })
    ),
    qrCodeUrl: imageUrlSchema.nullable().optional(),
    statement: z
      .strictObject({
        kind: z.enum(['ledger', 'unpaid']).optional(),
        period: z.string(),
        openingBalance: z.string(),
        entries: z.array(
          z.strictObject({
            date: z.string(),
            type: z.string(),
            number: z.string(),
            details: z.string(),
            amount: z.string(),
            payment: z.string(),
            balance: z.string(),
          })
        ),
        closingBalance: z.string(),
        aging: z
          .array(z.strictObject({ label: z.string(), amount: z.string() }))
          .optional(),
      })
      .optional(),
  })

export const documentRenderPayloadSchema = z.strictObject({
  documentType: documentTemplateTypeSchema,
  layout: documentTemplateLayoutKeySchema,
  settings: documentTemplateSettingsSchema,
  branding: brandingSchema,
  document: templatedDocumentDataSchema,
  imageDataUrls: z.record(templateFileIdSchema, imageUrlSchema),
  title: z.string(),
  lang: z.string().optional(),
})
export const documentRenderRequestSchema = z.strictObject({
  payload: documentRenderPayloadSchema,
  filename: z.string(),
  appendPdfs: z.array(z.base64()).max(3).optional(),
  /**
   * Base64 PNG/JPEG annexures. The renderer converts each to its own fitted
   * PDF page and appends it after `appendPdfs`.
   */
  appendImages: z.array(z.base64()).max(3).optional(),
})
export const documentBatchRequestSchema = z.strictObject({
  items: z.array(documentRenderRequestSchema).min(1).max(25),
  mode: z.enum(['combined', 'zip']),
  filename: z.string(),
})
export type DocumentRenderPayload = z.infer<typeof documentRenderPayloadSchema>
export type DocumentRenderRequest = z.infer<typeof documentRenderRequestSchema>
export type DocumentBatchRequest = z.infer<typeof documentBatchRequestSchema>
