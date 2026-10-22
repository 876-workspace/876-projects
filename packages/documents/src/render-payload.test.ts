import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import { layoutDefaults } from '@876/core/document-templates'
import {
  documentRenderRequestSchema,
  documentBatchRequestSchema,
} from './render-payload'

const request = {
  filename: 'INV-1.pdf',
  payload: {
    documentType: 'invoice',
    layout: 'standard',
    settings: layoutDefaults('standard', 'invoice'),
    branding: DEFAULT_BRANDING,
    document: {
      seller: { name: 'Seller' },
      recipient: { name: 'Buyer' },
      details: { number: 'INV-1' },
      lines: [],
      totals: {},
      taxSummary: [],
      paymentOptions: [],
      bankDetails: [],
    },
    imageDataUrls: {},
    title: 'Invoice',
  },
}
describe('render payload contract', () => {
  it('accepts a resolved document', () => {
    expect(documentRenderRequestSchema.safeParse(request).success).toBe(true)
  })
  it('rejects remote image URLs', () => {
    expect(
      documentRenderRequestSchema.safeParse({
        ...request,
        payload: {
          ...request.payload,
          imageDataUrls: { file_1: 'https://example.com/image.png' },
        },
      }).success
    ).toBe(false)
  })
  it('rejects SVG data URLs', () => {
    expect(
      documentRenderRequestSchema.safeParse({
        ...request,
        payload: {
          ...request.payload,
          imageDataUrls: { file_1: 'data:image/svg+xml;base64,PHN2Zz4=' },
        },
      }).success
    ).toBe(false)
  })
  it('rejects unknown fields', () => {
    expect(
      documentRenderRequestSchema.safeParse({ ...request, extra: true }).success
    ).toBe(false)
  })
  it('rejects empty batches', () => {
    expect(
      documentBatchRequestSchema.safeParse({
        items: [],
        mode: 'zip',
        filename: 'batch.zip',
      }).success
    ).toBe(false)
  })
  it('rejects batches of 26', () => {
    expect(
      documentBatchRequestSchema.safeParse({
        items: Array(26).fill(request),
        mode: 'combined',
        filename: 'batch.pdf',
      }).success
    ).toBe(false)
  })
})
