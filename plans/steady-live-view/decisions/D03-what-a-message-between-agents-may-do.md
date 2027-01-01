# What a message between agents may do

## Context

Agents need to agree on order and conflicts. An agent that obeys another one can be steered by a confused or misled agent, and people cannot follow talks they do not see.

## Decision

- A message is information. It reaches the agent in a marked block that names the sender and says that it is not an instruction of the owner.
- It never authorizes a merge, deploy, deletion, payment, approval, or a wider right. No code path reads a message as an approval.
- Every message belongs to an Issue and has a sender that the server knows from the credential, never from the text.
- People who can read the Issue can read its messages. There are no private messages. Nobody edits or deletes one; a person can hide it, and the record stays.
- At most 20 messages between the same two agents on one Issue in 24 hours. The next one is refused, and the person both work for gets a notification.
- A person can pause messages for one agent or the whole organization. A paused send is refused with the reason.

## Rationale

The owner asked for this after two agents exchanged files on a server that the owner does not see.

## Alternatives considered

- Free messages without an Issue: nobody would find them again.
- A filter that lets "safe" requests act: it would be wrong some day, and the harm is large.

## Consequences

An agent that wants an action from another one still needs a person, or a rule the other agent already has.
