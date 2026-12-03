import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, tokenStore, UNAUTHORIZED_EVENT } from '@/lib/http'
import type { User } from '@/lib/types'

/** Төгсөлтийн нарийн бичгээр томилогдсон багш нарийн бичгийн эрхээр ажиллана (base_role-д жинхэнэ эрх үлдэнэ). */
function withActingRole(u: User): User {
  return u.acting_role ? { ...u, base_role: u.role, role: u.acting_role } : { ...u, base_role: u.role }
}

/** Microsoft-оор нэвтэрсний дараах OTP алхам: challenge ба кодыг илгээсэн (нуусан) имэйл */
export interface MicrosoftOtp {
  challenge: string
  email: string
}

interface AuthContextValue {
  profile: User | null
  loading: boolean
  /** /me ачаалахад гарсан алдаа (сервер ажиллахгүй гэх мэт) */
  loadError: string | null
  signIn: (email: string, password: string) => Promise<void>
  signInWithMicrosoft: (code: string) => Promise<MicrosoftOtp>
  verifyMicrosoftOtp: (challenge: string, code: string) => Promise<void>
  signUp: (v: { full_name: string; email: string; password: string }) => Promise<void>
  signOut: () => void
  refreshProfile: () => Promise<void>
  setProfile: (u: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<User | null>(null)
  const [loading, setLoading] = useState(Boolean(tokenStore.get()))
  const [loadError, setLoadError] = useState<string | null>(null)

  const refreshProfile = useCallback(async () => {
    if (!tokenStore.get()) {
      setProfile(null)
      return
    }
    try {
      const { user } = await api<{ user: User }>('/auth/me')
      setProfile(withActingRole(user))
      setLoadError(null)
    } catch (err) {
      setProfile(null)
      setLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    if (!tokenStore.get()) return
    void refreshProfile().finally(() => setLoading(false))
  }, [refreshProfile])

  // Токен хүчингүй болбол (эрх өөрчлөгдсөн, идэвхгүй болсон) нэвтрэх хуудас руу буцаана
  useEffect(() => {
    const onUnauthorized = () => setProfile(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { token, user } = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } })
    tokenStore.set(token)
    setLoadError(null)
    setProfile(withActingRole(user))
  }, [])

  // Microsoft 365-аар нэвтэрсний дараа сервер өгсөн нэг удаагийн кодыг солиход Outlook руу OTP илгээгдэнэ
  const signInWithMicrosoft = useCallback(
    (code: string) => api<MicrosoftOtp>('/auth/microsoft/exchange', { method: 'POST', body: { code } }),
    [],
  )

  // Outlook руу очсон 6 оронтой кодоор нэвтрэлтийг дуусгана
  const verifyMicrosoftOtp = useCallback(async (challenge: string, code: string) => {
    const { token, user } = await api<{ token: string; user: User }>('/auth/microsoft/verify', { method: 'POST', body: { challenge, code } })
    tokenStore.set(token)
    setLoadError(null)
    setProfile(withActingRole(user))
  }, [])

  // Оюутны өөрийн бүртгэл: амжилттай бол шууд нэвтэрсэн төлөвт орно
  const signUp = useCallback(async (v: { full_name: string; email: string; password: string }) => {
    const { token, user } = await api<{ token: string; user: User }>('/auth/signup', { method: 'POST', body: v })
    tokenStore.set(token)
    setLoadError(null)
    setProfile(withActingRole(user))
  }, [])

  const signOut = useCallback(() => {
    tokenStore.clear()
    setProfile(null)
  }, [])

  return (
    <AuthContext.Provider value={{ profile, loading, loadError, signIn, signInWithMicrosoft, verifyMicrosoftOtp, signUp, signOut, refreshProfile, setProfile: (u: User) => setProfile(withActingRole(u)) }}>{children}</AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/** Нэвтэрсэн хэрэглэгч (хамгаалагдсан хуудсанд л ашиглана) */
export function useProfile(): User {
  const { profile } = useAuth()
  if (!profile) throw new Error('Profile not loaded')
  return profile
}
