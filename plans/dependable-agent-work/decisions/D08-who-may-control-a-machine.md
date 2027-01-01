---
phases: [14]
---
# Who may control a machine

Status: agreed

## Context

A machine has an owner and is private or shared with the organization. The routes that control it ask only whether the caller is a member with the delivery module.

## Decision

| Action | Owner of the machine | Administrator | Other member, shared machine | Other member, private machine |
| --- | --- | --- | --- | --- |
| Start a worker or a heavy job on it | Yes | Yes | Yes | No |
| Stop a process, clean up, end stuck agents | Yes | Yes, recorded | No | No |
| Drain, retire, revoke, change its visibility | Yes | Yes, recorded | No | No |

- A machine without an owner, from before ownership existed, is controlled by administrators only. Starting work on it follows its visibility.
- A service key that names no person keeps working, as in D01: the daemon and the jobs of the server use it. A worker controls no machine. It starts work only as Phase 1 allows.
- The access of a worker follows the rule for its session in D01: who may change the session may revoke or prolong its access.
- When the owner or the administrator cannot be read, the answer is a temporary refusal.

## Consequences

A member who wants a shared machine drained asks its owner or an administrator. The refusal says so and names the person.
