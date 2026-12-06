import type { SeedProvider } from './types.js'

// Providers referenced by seeded harnesses or routes. Model providers arrive
// from models.dev with higher source precedence.
export const SEED_PROVIDERS: SeedProvider[] = [
  {
    key: 'openai',
    name: 'OpenAI',
    iconKey: 'providers/openai',
    organizationKey: 'openai',
    websiteUrl: 'https://openai.com',
    documentationUrl: 'https://platform.openai.com/docs',
  },
  {
    key: 'google',
    name: 'Google',
    iconKey: 'providers/google',
    organizationKey: 'google',
    websiteUrl: 'https://deepmind.google',
    documentationUrl: 'https://ai.google.dev/gemini-api/docs',
  },
  {
    key: 'meta',
    name: 'Meta',
    iconKey: 'providers/meta',
    organizationKey: 'meta',
    websiteUrl: 'https://www.meta.com',
  },
  {
    key: 'openrouter',
    name: 'OpenRouter',
    iconKey: 'providers/openrouter',
    organizationKey: null,
    websiteUrl: 'https://openrouter.ai',
    documentationUrl: 'https://openrouter.ai/docs',
  },
  {
    key: 'microsoft',
    name: 'Microsoft',
    iconKey: 'providers/microsoft',
    organizationKey: 'microsoft',
    websiteUrl: 'https://www.microsoft.com',
  },
]
