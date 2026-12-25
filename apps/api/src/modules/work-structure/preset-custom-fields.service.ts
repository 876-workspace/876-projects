import * as repository from './preset-custom-fields.repository.js'

/** Seed preset custom fields inside the caller's transaction. */
export function seedPresetCustomFields(
  ...args: Parameters<typeof repository.seedPresetCustomFields>
) {
  return repository.seedPresetCustomFields(...args)
}
