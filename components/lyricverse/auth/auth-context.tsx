'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider,
  onIdTokenChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { auth, googleAuthProvider } from '@/src/lib/firebase'

interface AuthContextValue {
  user: User | null
  loading: boolean
  signingIn: boolean
  authError: string | null
  youtubeAccessToken: string | null
  youtubeAuthBusy: boolean
  getToken: () => Promise<string | null>
  signInWithGoogle: () => Promise<void>
  connectYouTubeCaptions: () => Promise<string | null>
  clearYouTubeAccess: () => void
  signOut: () => Promise<void>
  clearAuthError: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [youtubeAccessToken, setYoutubeAccessToken] = useState<string | null>(null)
  const [youtubeAuthBusy, setYoutubeAuthBusy] = useState(false)
  const tokenRef = useRef<string | null>(null)

  useEffect(() => {
    let resolved = false
    const safetyTimer = window.setTimeout(() => {
      if (!resolved) {
        resolved = true
        setLoading(false)
      }
    }, 4000)

    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      resolved = true
      window.clearTimeout(safetyTimer)
      setUser(nextUser)
      if (nextUser) {
        try {
          tokenRef.current = await nextUser.getIdToken()
        } catch {
          tokenRef.current = null
        }
      } else {
        tokenRef.current = null
        setYoutubeAccessToken(null)
      }
      setLoading(false)
    })

    return () => {
      window.clearTimeout(safetyTimer)
      unsubscribe()
    }
  }, [])

  const getToken = useCallback(async () => {
    const current = auth.currentUser
    if (!current) {
      tokenRef.current = null
      return null
    }
    try {
      const fresh = await current.getIdToken()
      tokenRef.current = fresh
      return fresh
    } catch {
      tokenRef.current = null
      return null
    }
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

  /**
   * Requests optional YouTube Data API caption read permission strictly in JS memory
   * so users can check captions on videos owned by their own YouTube channel.
   */
  const connectYouTubeCaptions = useCallback(async (): Promise<string | null> => {
    setYoutubeAuthBusy(true)
    setAuthError(null)
    try {
      const ytProvider = new GoogleAuthProvider()
      ytProvider.addScope('https://www.googleapis.com/auth/youtube.force-ssl')
      ytProvider.setCustomParameters({ prompt: 'consent' })
      const result = await signInWithPopup(auth, ytProvider)
      tokenRef.current = await result.user.getIdToken()
      const oauthCred = GoogleAuthProvider.credentialFromResult(result)
      const accessToken = oauthCred?.accessToken ?? null
      setYoutubeAccessToken(accessToken)
      if (!accessToken) {
        setAuthError('Google sign-in completed, but YouTube captions permission was not granted.')
      }
      return accessToken
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError('YouTube account authorization could not be completed.')
      }
      return null
    } finally {
      setYoutubeAuthBusy(false)
    }
  }, [])

  const clearYouTubeAccess = useCallback(() => {
    setYoutubeAccessToken(null)
  }, [])

  const signOut = useCallback(async () => {
    setAuthError(null)
    tokenRef.current = null
    setYoutubeAccessToken(null)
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
        youtubeAccessToken,
        youtubeAuthBusy,
        getToken,
        signInWithGoogle,
        connectYouTubeCaptions,
        clearYouTubeAccess,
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
