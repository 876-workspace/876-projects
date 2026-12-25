# Source of the Grok limit

## Context

`grok usage` does not print the plan's limit on a machine without Grok's background service. The `/usage` screen does. The web endpoint behind it needs the token in `~/.grok/auth.json`, which expires every six hours.

## Decision

Start `grok agent --no-leader stdio` and send `_x.ai/billing` and `_x.ai/auth/info` over its JSON-RPC connection. Create no session and send no prompt.

## Rationale

Grok refreshes and keeps its own token, so 876 never opens a token file. It costs no usage. The Codex reader already works this way.

## Alternatives considered

- **Call the web endpoint with the token.** Breaks the rule that 876 never reads token files, and fails after six hours.
- **Read the `/usage` screen.** Depends on the layout of a terminal screen.

## Consequences

The method is undocumented and may change with a Grok release.
