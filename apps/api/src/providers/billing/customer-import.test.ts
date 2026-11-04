import { describe, expect, it } from 'vitest'
import { CustomerImportRowSchema, IMPORTABLE_FIELDS } from './customer-import.js'

describe('customer import address fields', () => {
  it('maps each default address column and validates its row value', () => {
    const fields = [
      'addressCompany',
      'addressLine1',
      'addressLine2',
      'addressCity',
      'addressCountryCode',
      'addressPhone',
    ]
    expect(
      IMPORTABLE_FIELDS.filter((field) => fields.includes(field.key)).map(
        (field) => field.key
      )
    ).toEqual(fields)
    expect(
      CustomerImportRowSchema.parse({
        name: 'Ada',
        addressCompany: 'Acme',
        addressLine1: '1 Main',
        addressLine2: 'Apt 2',
        addressCity: 'Kingston',
        addressCountryCode: 'JM',
        addressPhone: '123',
      })
    ).toMatchObject({
      addressCompany: 'Acme',
      addressLine1: '1 Main',
      addressLine2: 'Apt 2',
      addressCity: 'Kingston',
      addressCountryCode: 'JM',
      addressPhone: '123',
    })
  })
})
