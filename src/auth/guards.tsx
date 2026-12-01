import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth, HOME_BY_ROLE } from './AuthProvider'
import { Button, LoadingState, Notice } from '@/components/ui'
import type { AppRole } from '@/lib/types'

/** Нэвтрээгүй хэрэглэгчийг нэвтрэх хуудас руу шилжүүлнэ */
export function RequireAuth() {
  const { session, profile, loading, profileError, signOut } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingState label="Нэвтрэлтийг шалгаж байна…" />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!profile) {
    if (!profileError) return <LoadingState label="Профайл ачаалж байна…" />
    return (
      <div className="mx-auto max-w-md p-8">
        <Notice tone="red" title="Профайл ачаалж чадсангүй">
          {profileError}
        </Notice>
        <Button className="mt-4" variant="secondary" onClick={() => void signOut()}>
          Гарах
        </Button>
      </div>
    )
  }
  return <Outlet />
}

/** Зөвхөн заасан эрхтэй хэрэглэгч нэвтрэх route. (Жинхэнэ хамгаалалт нь DB-ийн RLS.) */
export function RequireRole({ roles }: { roles: AppRole[] }) {
  const { profile } = useAuth()
  if (!profile) return null
  if (!roles.includes(profile.role)) return <Navigate to={HOME_BY_ROLE[profile.role]} replace />
  return <Outlet />
}

export function HomeRedirect() {
  const { profile } = useAuth()
  if (!profile) return null
  return <Navigate to={HOME_BY_ROLE[profile.role]} replace />
}
