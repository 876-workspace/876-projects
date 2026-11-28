---
status: accepted
category: architecture
---

# New records get time-ordered IDs and old records keep theirs

Random IDs scatter index writes as tables grow. New records use UUIDv7 in the same `prefix_<32 hex>` shape, and existing IDs stay, because links, commit messages and plan files already hold them.
