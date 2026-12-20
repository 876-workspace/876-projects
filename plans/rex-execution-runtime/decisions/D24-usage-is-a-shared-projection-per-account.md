# D24: Usage is one projection per provider account

State: agreed (owner, 2026-12-20)

Usage belongs to a canonical provider account, identified by provider identity where the provider exposes one (not installation name or email). Installations on several machines are observations of that one account and are never shown as separate allowances; different accounts are never combined. Each provider keeps its own allowance dimensions (windows, model allowances, credits, balance); nothing is forced into one percentage or summed.

One normalized projection decides current, stale, unverified (reset passed), conflicting, unsupported, failed and signed-out states, and every surface (usage page, usage ring, Fleet, Live View, CLI, MCP) reads it. A historical reading is shown with its time and never as the current allowance. Conflicting observations are shown as conflicting, never averaged or resolved to the more favourable one. A passed reset is unverified until the provider confirms a new window.
