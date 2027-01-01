---
phases: [10, 12, 13]
---
# Approval of a plan

Status: agreed

## Context

The owner approves a plan once, usually in the chat with its orchestrator: "approved, go". 876 Projects has no place for that. The server refuses every accepted Decision that does not come from a signed-in person, so all Decisions of a plan stay proposed. The plan `low-friction-agent-launches` decided on a record that only the web app can create (its D04). It was never built, and it leaves out the way the owner really approves.

## Decision

An approval is a record on a Goal or a Plan. It names the person, the time, the way it was given, and each Decision with the revision that was approved.

| Way | Who records it | What it can cover |
| --- | --- | --- |
| `web`: the button in the web app | The signed-in person | Decisions, merges and deploy |
| `chat`: words of the person to their agent | The orchestrator of that person, with the exact words | Decisions of one Plan, nothing else |

- Agreed Decisions become accepted at once. Open questions and rejected Decisions never do.
- A Decision that is added later is new and stays proposed until the next approval. A Decision whose text changes after its approval stays accepted and is marked as changed since then.
- A record that came through a chat always says so: "Approved in chat, recorded by" and the session. 876 cannot prove the words, so it never shows them as a signature.
- A worker, a delegated credential and a session without a person behind it can record nothing.
- In a project whose setting `decisionApproval` is `human`, only the button counts.

## Rationale

The owner gives the approval once, in the place where they are. The record shows what it rests on, and the person can correct it.

## Alternatives considered

- Only the button: the owner has to repeat in the web app what they said, and it is forgotten. That is the state today.
- Finding the approval in the text of a prompt: 876 promises not to read prompts, and a guess can be wrong.
- Any agent may accept: then an agent approves its own plan.

## Consequences

This replaces D04 of `low-friction-agent-launches` and its Phase 8. An orchestrator that is wrong about what the person meant can record a false approval of Decisions. It cannot allow a merge or a deploy that way.
