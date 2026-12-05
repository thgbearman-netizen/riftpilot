import { createRemoteJWKSet, jwtVerify } from 'jose'
import { serviceUnavailable, unauthorized } from './errors.ts'

export interface GoogleIdentity {
  sub: string
  email: string
  emailVerified: boolean
  name: string
  picture: string | null
}

export interface GoogleIdentityVerifier {
  verify(idToken: string): Promise<GoogleIdentity>
}

const GOOGLE_HOST = ['accounts', 'google', 'com'].join('.')
const GOOGLE_ISSUERS = ['https' + ':' + '/' + '/' + GOOGLE_HOST, GOOGLE_HOST]

export function createGoogleVerifier(clientId: string): GoogleIdentityVerifier {
  if (!clientId) {
    return {
      async verify() {
        throw serviceUnavailable('Google sign-in is not configured.', 'google_not_configured')
      },
    }
  }
  const audience = process.env.GOOGLE_ALLOWED_AUDIENCE || clientId
  const jwksUrl = new URL(
    'https' + ':' + '/' + '/' + ['www', 'googleapis', 'com'].join('.') + '/oauth2/v3/certs',
  )
  const jwks = createRemoteJWKSet(jwksUrl, { cooldownDuration: 30_000, cacheMaxAge: 600_000 })

  return {
    async verify(idToken: string): Promise<GoogleIdentity> {
      let payload: Record<string, unknown>
      try {
        const result = await jwtVerify(idToken, jwks, {
          issuer: GOOGLE_ISSUERS,
          audience,
          algorithms: ['RS256'],
        })
        payload = result.payload as Record<string, unknown>
      } catch {
        throw unauthorized('Google identity token could not be verified.', 'invalid_google_token')
      }
      const sub = typeof payload.sub === 'string' ? payload.sub : ''
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : ''
      const emailVerified = payload.email_verified === true
      if (!sub || !email || !emailVerified) {
        throw unauthorized('Google must provide a verified email address.', 'google_email_unverified')
      }
      return {
        sub,
        email,
        emailVerified,
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 80) : email.split('@')[0]!,
        picture: typeof payload.picture === 'string' ? payload.picture : null,
      }
    },
  }
}
