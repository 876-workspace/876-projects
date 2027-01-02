# The record of the tool is the truth

Status: agreed

## Context

A to-do change reaches 876 as one event from a hook. Events get lost when the server refuses, the service restarts, the network fails or a tool changes its hooks. Nothing compares the result. The owner asked on 2027-01-02 to mirror the tools directly.

## Decision

The agent service reads the record that each tool keeps of its own session, and compares it with the last state that the server confirmed. It sends the whole list when they differ and repeats until the server confirms the same fingerprint. An event only tells the service to look now.

- A list has three readings: read, absent, unreadable. Only a list that was read can replace or clear one.
- When a tool clears its list after every to-do was done, 876 keeps the finished list until the tool writes a new one.
- Titles and statuses leave the machine. Descriptions, prompts and file contents do not.

## Alternatives considered

- **More reliable events.** Repaired three times in December. Each repair leaves the next way to lose one.
- **Asking the tool over its own interface.** Codex and opencode offer one only while their server runs, and Claude Code offers none for its list. Files work for a chat and for a worker.

## Consequences

The files of the tools are not a promised interface. A change of their form shows as unreadable and as an out of date card, not as a wrong list.
