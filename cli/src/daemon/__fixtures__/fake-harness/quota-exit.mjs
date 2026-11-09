console.error(
  `RESOURCE_EXHAUSTED (429): Individual quota reached for model ${process.env.FAKE_QUOTA_MODEL ?? 'gemini-4-argon-medium'}. Resets in 160h28m`
)
process.exit(3)
