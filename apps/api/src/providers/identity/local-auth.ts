import { generateId as generateCoreId } from '@876/projects/shared/core/lib/id/index'
import { randomBytes, scrypt as deriveKey, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { SignJWT, jwtVerify } from 'jose'
import { localIdentityRepository as repository } from './local.repository.js'
import { localSigningKey } from './local-signing.js'

const scrypt = promisify(deriveKey)

export async function hashLocalPassword(password: string): Promise<string> {
  if (password.length < 12 || password.length > 1024)
    throw new Error('Use a password between 12 and 1024 characters.')
  const salt = randomBytes(16).toString('hex')
  const hash = (await scrypt(password, salt, 64)) as Buffer
  return `scrypt:${salt}:${hash.toString('hex')}`
}

export async function checkLocalPassword(
  password: string,
  stored: string
): Promise<boolean> {
  if (password.length > 1024) return false
  const [scheme, salt, encoded] = stored.split(':')
  if (
    scheme !== 'scrypt' ||
    !salt ||
    !encoded ||
    !/^[a-f0-9]{128}$/.test(encoded)
  )
    return false
  const hash = (await scrypt(password, salt, 64)) as Buffer
  return timingSafeEqual(hash, Buffer.from(encoded, 'hex'))
}

export async function createLocalSession(
  userId: string,
  organizationId: string
) {
  const key = localSigningKey()
  const membership = await repository.membership(organizationId, userId)
  if (
    !membership?.active ||
    !membership.user.active ||
    !membership.organization.active
  )
    return null
  const id = generateCoreId('session')
  const expiresAt = Math.floor(Date.now() / 1000) + 8 * 3600
  await repository.createSession({
    id,
    userId,
    organizationId,
    expiresAt: new Date(expiresAt * 1000),
  })
  const token = await new SignJWT({ organizationId, tokenUse: 'session' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('projects-local')
    .setAudience('projects')
    .setSubject(userId)
    .setJti(id)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key)
  return { token, expiresAt }
}

export async function verifyLocalSession(token: string) {
  const key = localSigningKey()
  let payload
  try {
    payload = (
      await jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer: 'projects-local',
        audience: 'projects',
      })
    ).payload
  } catch {
    return null
  }
  if (
    !payload.jti ||
    !payload.sub ||
    typeof payload.organizationId !== 'string' ||
    payload.tokenUse !== 'session'
  )
    return null
  const session = await repository.session(payload.jti)
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt.getTime() <= Date.now() ||
    session.userId !== payload.sub ||
    session.organizationId !== payload.organizationId ||
    !session.user.active ||
    !session.organization.active
  )
    return null
  const membership = await repository.membership(
    session.organizationId,
    session.userId
  )
  if (!membership?.active) return null
  return {
    userId: session.userId,
    organizationId: session.organizationId,
    realm: 'local',
    sessionId: session.id,
  }
}

export async function loginLocal(
  email: string,
  password: string,
  organizationId: string
) {
  const user = await repository.userByEmail(email.trim().toLowerCase())
  // Derive a key even for an unknown email to avoid a cheap account-existence oracle.
  const hash =
    user?.passwordHash ?? `scrypt:${'0'.repeat(32)}:${'0'.repeat(128)}`
  if (!(await checkLocalPassword(password, hash)) || !user?.active) return null
  return createLocalSession(user.id, organizationId)
}
