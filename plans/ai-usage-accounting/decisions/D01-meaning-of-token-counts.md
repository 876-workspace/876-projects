# Meaning of token counts

## Context

Tools count differently. Claude Code reports input without cache, Codex includes it, and OpenCode keeps reasoning outside output. Four screens add counts that already contain each other.

## Decision

| Count | Meaning |
| --- | --- |
| Input | Everything sent to the model, cache reads and cache writes included |
| Cached input | The part of input read from the cache |
| Cache write, five minutes and one hour | The parts of input written to the cache |
| Output | Everything the model produced, reasoning included |
| Reasoning | The part of output spent on reasoning |
| Total | Input plus output |

Each reader converts to this meaning. Nothing after the reader adds the parts again. Uncached input is input minus cached input minus both kinds of cache write.

## Rationale

It is what the ledger and its price calculation already use, and what Codex and Grok report.

## Alternatives considered

- **Store each tool's own meaning.** Every screen would need to know every tool.

## Consequences

The Claude and OpenCode readers add before they store. `cachedInputTokens` can never be larger than `inputTokens`.
