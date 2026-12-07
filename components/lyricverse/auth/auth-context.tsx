'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { onIdTokenChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth'
import { auth, googleAuthProvider } from '@/src/lib/firebase'

interface AuthContextValue {
  user: User | null
  loading: boolean
  signingIn: boolean
  authError: string | null
  getToken: () => Promise<string | null>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  clearAuthError: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const tokenRef = useRef<string | null>(null)

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      setUser(nextUser)
      if (nextUser) {
        try {
          tokenRef.current = await nextUser.getIdToken()
        } catch {
          tokenRef.current = null
        }
      } else {
        tokenRef.current = null
      }
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])

  const getToken = useCallback(async () => {
    const current = auth.currentUser
    if (!current) {
      tokenRef.current = null
      return null
    }
    const fresh = await current.getIdToken()
    tokenRef.current = fresh
    return fresh
  }, [])

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true)
    setAuthError(null)
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider)
      tokenRef.current = await credential.user.getIdToken()
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError('Sign-in could not be completed. Please try again.')
      }
    } finally {
      setSigningIn(false)
    }
  }, [])

  const signOut = useCallback(async () => {
    setAuthError(null)
    tokenRef.current = null
    await firebaseSignOut(auth)
  }, [])

  const clearAuthError = useCallback(() => setAuthError(null), [])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingIn,
        authError,
        getToken,
        signInWithGoogle,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
