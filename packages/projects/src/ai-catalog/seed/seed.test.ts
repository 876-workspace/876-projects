import { describe, expect, it } from 'vitest'

import { isCanonicalReasoningEffort } from '../../delivery-enums'
import {
  SEED_HARNESSES,
  SEED_HARNESS_MODELS,
  SEED_MODELS,
  SEED_ORGANIZATIONS,
  SEED_PROVIDERS,
  deriveHarnessAliases,
  validateSeedCatalog,
} from './index'

describe('ai catalog seed validity', () => {
  it('parses the whole bootstrap dataset', () => {
    const catalog = validateSeedCatalog()
    expect(catalog.models.length).toBeGreaterThanOrEqual(90)
    expect(catalog.harnesses.length).toBeGreaterThanOrEqual(35)
    expect(catalog.organizations.length).toBeGreaterThanOrEqual(30)
  })

  it('gives every canonical model a developer organization', () => {
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    for (const model of SEED_MODELS) {
      if (model.recordClass === 'custom') continue
      expect(
        orgKeys.has(model.developerOrganizationKey),
        `${model.key} developer`
      ).toBe(true)
    }
  })

  it('gives every provider a known organization or an explicit null', () => {
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    for (const provider of SEED_PROVIDERS) {
      if (
        provider.organizationKey === null ||
        provider.organizationKey === undefined
      )
        continue
      expect(orgKeys.has(provider.organizationKey)).toBe(true)
    }
  })

  it('never uses ultra as canonical reasoning effort', () => {
    for (const model of SEED_MODELS) {
      for (const option of model.runtimeOptions ?? []) {
        if (option.semanticKey !== 'reasoning.effort') continue
        for (const value of option.options ?? [])
          expect(isCanonicalReasoningEffort(value), `${model.key}`).toBe(true)
      }
    }
    for (const binding of SEED_HARNESS_MODELS) {
      for (const option of binding.optionDescriptors ?? []) {
        if (option.semanticKey !== 'reasoning.effort') continue
        for (const value of option.options ?? [])
          expect(
            isCanonicalReasoningEffort(value),
            `${binding.harnessKey}/${binding.rawModelIdentifier}`
          ).toBe(true)
      }
    }
  })

  it('keeps model provider keys pointed at known providers', () => {
    const providerKeys = new Set(SEED_PROVIDERS.map((provider) => provider.key))
    for (const model of SEED_MODELS)
      expect(providerKeys.has(model.providerKey), model.key).toBe(true)
  })

  it('resolves every harness-model binding to a known harness and model', () => {
    const harnessKeys = new Set(SEED_HARNESSES.map((harness) => harness.key))
    const modelKeys = new Set(SEED_MODELS.map((model) => model.key))
    for (const binding of SEED_HARNESS_MODELS) {
      expect(harnessKeys.has(binding.harnessKey)).toBe(true)
      expect(modelKeys.has(binding.modelKey), binding.modelKey).toBe(true)
    }
  })

  it('gives every harness a kind, status, and steward-or-null', () => {
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    const { harnesses } = validateSeedCatalog()
    for (const harness of harnesses) {
      expect(harness.kind).toBeTruthy()
      expect(harness.status).toBeTruthy()
      if (harness.organizationKey)
        expect(orgKeys.has(harness.organizationKey)).toBe(true)
    }
  })

  it('derives harness-scoped aliases including the Junie gpt mapping', () => {
    const aliases = deriveHarnessAliases()
    const junieGpt = aliases.find(
      (alias) =>
        alias.scope === 'harness' &&
        alias.harnessKey === 'junie' &&
        alias.alias === 'gpt'
    )
    expect(junieGpt?.modelKey).toBe('gpt-6.1-sol')
  })

  it('keeps controller harnesses distinct from execution harnesses', () => {
    const t3 = SEED_HARNESSES.find((harness) => harness.key === 't3-code')
    expect(t3?.kind).toBe('controller')
  })

  it('stamps authoritative records with source and verification date', () => {
    for (const model of SEED_MODELS) {
      if (model.verificationStatus !== 'authoritative') continue
      expect(model.sourceKey).toBeTruthy()
      expect(model.lastVerifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
})
