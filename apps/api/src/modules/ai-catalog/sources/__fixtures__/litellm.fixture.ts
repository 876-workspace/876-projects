/**
 * An excerpt of the LiteLLM price file, model_prices_and_context_window.json,
 * from https://github.com/BerriAI/litellm (December 2026).
 * Copyright (c) 2023 Berri AI, MIT licence.
 */
export const LITELLM_PRICES = {
  'claude-opus-5-5': {
    litellm_provider: 'anthropic',
    input_cost_per_token: 4e-6,
    output_cost_per_token: 2e-5,
    cache_creation_input_token_cost: 5e-6,
    cache_creation_input_token_cost_above_1hr: 8e-6,
    search_context_cost_per_query: {
      search_context_size_high: 0.01,
      search_context_size_low: 0.01,
      search_context_size_medium: 0.01,
    },
  },
  'claude-sonnet-5-5': {
    litellm_provider: 'anthropic',
    input_cost_per_token: 2e-6,
    output_cost_per_token: 1e-5,
    cache_creation_input_token_cost: 2.5e-6,
    cache_creation_input_token_cost_above_1hr: 4e-6,
    search_context_cost_per_query: {
      search_context_size_high: 0.01,
      search_context_size_low: 0.01,
      search_context_size_medium: 0.01,
    },
  },
  'gpt-5.5': {
    litellm_provider: 'openai',
    input_cost_per_token: 5e-6,
    output_cost_per_token: 3e-5,
    search_context_cost_per_query: {
      search_context_size_high: 0.01,
      search_context_size_low: 0.01,
      search_context_size_medium: 0.01,
    },
  },
  'gemini/gemini-3-pro-image-preview': {
    litellm_provider: 'gemini',
    input_cost_per_token: 2e-6,
    output_cost_per_token: 1.2e-5,
    search_context_cost_per_query: {
      search_context_size_low: 0.014,
      search_context_size_medium: 0.014,
      search_context_size_high: 0.014,
    },
  },
}
