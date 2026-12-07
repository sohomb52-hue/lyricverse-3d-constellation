import { adminAuth } from './firebase-admin'

export class AuthError extends Error {
  status: number

  constructor(message: string, status = 401) {
    super(message)
    this.status = status
  }
}

export interface AuthenticatedUser {
  uid: string
  email: string
}

export async function authenticateRequest(request: Request): Promise<AuthenticatedUser> {
  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthError('Unauthorized: Missing token', 401)
  }

  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    throw new AuthError('Unauthorized: Missing token', 401)
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token)
    return {
      uid: decoded.uid,
      email: decoded.email ?? '',
    }
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error)
    throw new AuthError('Unauthorized: Invalid token', 401)
  }
}
