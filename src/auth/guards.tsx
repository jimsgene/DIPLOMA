import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { Button, LoadingState, Notice } from '@/components/ui'
import type { AppRole } from '@/lib/types'

/** Нэвтрээгүй хэрэглэгчийг нэвтрэх хуудас руу шилжүүлнэ */
export function RequireAuth() {
  const { profile, loading, loadError, signOut, refreshProfile } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingState label="Нэвтрэлтийг шалгаж байна…" />
  if (!profile && loadError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <Notice tone="red" title="Сервертэй холбогдож чадсангүй">
          {loadError}
        </Notice>
        <div className="mt-4 flex gap-2">
          <Button onClick={() => void refreshProfile()}>Дахин оролдох</Button>
          <Button variant="secondary" onClick={signOut}>
            Гарах
          </Button>
        </div>
      </div>
    )
  }
  if (!profile) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  // Оюутан анх нэвтрэхдээ өөрийн үнэлгээний асуулгыг бөглөнө
  if (profile.needs_self_assessment && location.pathname !== '/welcome') return <Navigate to="/welcome" replace />
  return <Outlet />
}

/** Зөвхөн заасан эрхтэй хэрэглэгч нэвтрэх route. (Жинхэнэ хамгаалалт нь API-ийн эрхийн шалгалт.) */
export function RequireRole({ roles }: { roles: AppRole[] }) {
  const { profile } = useAuth()
  if (!profile) return null
  if (!roles.includes(profile.role)) return <Navigate to="/" replace />
  return <Outlet />
}
