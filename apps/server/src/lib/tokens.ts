import { SignJWT, jwtVerify } from 'jose'
import { randomUUID } from 'node:crypto'
import { unauthorized } from './errors.ts'

const ISSUER = 'riftpilot-api'
const AUDIENCE = 'riftpilot-desktop'

export interface AccessTokenClaims {
  sub: string
  sid: string
  jti: string
  iat: number
  exp: number
}

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export async function signAccessToken(input: {
  userId: string
  sessionId: string
  secret: string
  ttlSeconds: number
}): Promise<string> {
  return new SignJWT({ sid: input.sessionId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(input.userId)
    .setIssuedAt()
    .setJti(randomUUID())
    .setExpirationTime(`${input.ttlSeconds}s`)
    .sign(key(input.secret))
}

export async function verifyAccessToken(token: string, secret: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    })
    if (!payload.sub || typeof payload.sid !== 'string' || typeof payload.exp !== 'number') {
      throw new Error('missing claims')
    }
    return {
      sub: payload.sub,
      sid: payload.sid,
      jti: typeof payload.jti === 'string' ? payload.jti : '',
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: payload.exp,
    }
  } catch {
    throw unauthorized('Your session access token is invalid or expired.', 'invalid_access_token')
  }
}
