export function localSigningKey() {
  const value = process.env.LOCAL_AUTH_SECRET
  if (!value || Buffer.byteLength(value) < 32)
    throw new Error('LOCAL_AUTH_SECRET must contain at least 32 bytes.')
  return new TextEncoder().encode(value)
}
