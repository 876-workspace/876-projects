import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  type CipherGCM,
} from 'node:crypto'

/**
 * Envelope encryption for individual sensitive columns (AES-256-GCM under the
 * local `SECURE_FIELD_KEY`). The `context` map is authenticated associated
 * data: it binds the ciphertext to the row that owns it, so a value copied
 * onto another record fails to decrypt rather than disclosing under the wrong
 * identity. The stored ciphertext carries a provider prefix.
 */
export const LOCAL_AESGCM_PREFIX = 'la1:'

const NONCE_BYTES = 12
const KEY_BYTES = 32
const TAG_BYTES = 16

/** Sealing or unsealing failed. Never carries the plaintext. */
export class SecureFieldError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'SecureFieldError'
  }
}

export type SealedValue = {
  ciphertext: string
  keyId: string | null
  provider: string
}

export type SecureFieldContext = Readonly<Record<string, string>>

export type SecureFieldProvider = {
  readonly provider: string
  seal(plaintext: string, context: SecureFieldContext): Promise<SealedValue>
  unseal(sealed: SealedValue, context: SecureFieldContext): Promise<string>
}

/** Serialize the AAD deterministically: sorted keys, no whitespace. */
function encodeContext(context: SecureFieldContext): Buffer {
  const entries = Object.entries(context)
  if (entries.length === 0)
    throw new SecureFieldError('A secure field context is required.')
  const sorted = entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const json = `{${sorted
    .map(([key, value]) => `${JSON.stringify(key)}:${JSON.stringify(value)}`)
    .join(',')}}`
  return Buffer.from(json, 'utf8')
}

export class LocalAesGcmProvider implements SecureFieldProvider {
  readonly provider = 'local_aesgcm'
  readonly #key: Buffer

  constructor(key: Buffer) {
    if (key.length !== KEY_BYTES)
      throw new SecureFieldError(
        'SECURE_FIELD_KEY must decode to exactly 32 bytes.'
      )
    this.#key = key
  }

  async seal(
    plaintext: string,
    context: SecureFieldContext
  ): Promise<SealedValue> {
    const aad = encodeContext(context)
    const nonce = randomBytes(NONCE_BYTES)
    const cipher = createCipheriv('aes-256-gcm', this.#key, nonce) as CipherGCM
    cipher.setAAD(aad)
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ])
    const body = Buffer.concat([encrypted, cipher.getAuthTag()])
    return {
      ciphertext: `${LOCAL_AESGCM_PREFIX}${nonce.toString('base64')}.${body.toString('base64')}`,
      keyId: null,
      provider: this.provider,
    }
  }

  async unseal(
    sealed: SealedValue,
    context: SecureFieldContext
  ): Promise<string> {
    const aad = encodeContext(context)
    const body = sealed.ciphertext.startsWith(LOCAL_AESGCM_PREFIX)
      ? sealed.ciphertext.slice(LOCAL_AESGCM_PREFIX.length)
      : sealed.ciphertext
    const separator = body.indexOf('.')
    if (separator === -1)
      throw new SecureFieldError('The sealed value is malformed.')
    const nonce = Buffer.from(body.slice(0, separator), 'base64')
    const payload = Buffer.from(body.slice(separator + 1), 'base64')
    if (nonce.length !== NONCE_BYTES || payload.length <= TAG_BYTES)
      throw new SecureFieldError('The sealed value is malformed.')
    const ciphertext = payload.subarray(0, payload.length - TAG_BYTES)
    const tag = payload.subarray(payload.length - TAG_BYTES)
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.#key, nonce)
      decipher.setAAD(aad)
      decipher.setAuthTag(tag)
      return Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]).toString('utf8')
    } catch (error) {
      throw new SecureFieldError('The sealed value could not be decrypted.', {
        cause: error,
      })
    }
  }
}

/** Raises on seal: a missing key must be loud, never plaintext storage. */
export class UnconfiguredProvider implements SecureFieldProvider {
  readonly provider = 'unconfigured'

  async seal(): Promise<SealedValue> {
    throw new SecureFieldError(
      'No secure field provider is configured. Set SECURE_FIELD_KEY.'
    )
  }

  async unseal(): Promise<string> {
    throw new SecureFieldError('No secure field provider is configured.')
  }
}

export function resolveSecureFieldProvider(settings: {
  secureFieldKey?: string
}): SecureFieldProvider {
  if (!settings.secureFieldKey) return new UnconfiguredProvider()
  const key = Buffer.from(settings.secureFieldKey, 'base64')
  // Node's base64 decoder is lenient; reject keys that are not canonical base64.
  if (
    key.toString('base64').replace(/=+$/, '') !==
    settings.secureFieldKey.replace(/=+$/, '')
  )
    throw new SecureFieldError('SECURE_FIELD_KEY must be valid base64.')
  return new LocalAesGcmProvider(key)
}
