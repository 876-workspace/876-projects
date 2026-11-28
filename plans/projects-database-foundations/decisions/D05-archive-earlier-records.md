# The earlier records come back as an archive before any merge

The paused Neon database reuses Issue keys that hostbox has issued again. We restore it into its own read-only database on hostbox, and resolve old keys there, because merging first would collide and an archive does not depend on the new schema.
