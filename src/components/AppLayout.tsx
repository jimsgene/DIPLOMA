import { useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  FilePlus2,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessageSquareText,
  Settings2,
  UserCircle,
  Users,
  X,
} from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'
import { ROLE_LABEL } from '@/lib/labels'
import type { AppRole } from '@/lib/types'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  end?: boolean
}

const NAV: Record<AppRole, NavItem[]> = {
  admin: [
    { to: '/admin', label: 'Хянах самбар', icon: LayoutDashboard, end: true },
    { to: '/admin/topics', label: 'Сэдэв батлах', icon: FileSignature },
    { to: '/admin/theses', label: 'Дипломын ажлууд', icon: BookOpenCheck },
    { to: '/admin/inspections', label: 'Үзлэг удирдах', icon: Settings2 },
    { to: '/admin/report', label: 'Онооны тайлан', icon: BarChart3 },
    { to: '/admin/users', label: 'Хэрэглэгчид', icon: Users },
  ],
  teacher: [
    { to: '/teacher', label: 'Хянах самбар', icon: LayoutDashboard, end: true },
    { to: '/teacher/students', label: 'Удирдаж буй оюутнууд', icon: ClipboardList },
    { to: '/review', label: 'Шүүмж', icon: MessageSquareText },
  ],
  student: [
    { to: '/student', label: 'Хянах самбар', icon: LayoutDashboard, end: true },
    { to: '/student/topic', label: 'Сэдэв санал болгох', icon: FilePlus2 },
    { to: '/student/thesis', label: 'Миний диплом', icon: ListChecks },
  ],
  reviewer: [{ to: '/review', label: 'Шүүмжлэх диплом', icon: ClipboardCheck, end: true }],
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const profile = useProfile()
  const { signOut } = useAuth()
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex size-9 items-center justify-center rounded-md bg-white/10">
          <GraduationCap className="size-5 text-accent-500" aria-hidden />
        </span>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-white">Дипломын явц</p>
          <p className="text-xs text-slate-300">СЭЗИС · МСМ-ийн тэнхим</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3 py-2" aria-label="Үндсэн цэс">
        {NAV[profile.role].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                isActive ? 'bg-white/10 font-medium text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={cn('size-4', isActive ? 'text-accent-500' : 'text-slate-400')} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 px-3 py-3">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn('flex items-center gap-3 rounded-md px-3 py-2 text-sm', isActive ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white')
          }
        >
          <UserCircle className="size-4 text-slate-400" />
          Миний профайл
        </NavLink>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-4 text-slate-400" />
          Гарах
        </button>
      </div>
    </div>
  )
}

export function AppLayout() {
  const profile = useProfile()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const initials = profile.full_name
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(-1)[0]
    ?.slice(0, 2)
    .toUpperCase()

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-navy-900 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Цэс">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-navy-900">
            <button
              type="button"
              className="absolute right-3 top-5 rounded p-1 text-slate-300 hover:text-white"
              onClick={() => setMobileOpen(false)}
              aria-label="Цэс хаах"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
        <button
          type="button"
          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
          onClick={() => setMobileOpen(true)}
          aria-label="Цэс нээх"
        >
          <Menu className="size-5" />
        </button>
        <p className="hidden text-sm text-slate-500 sm:block">Тэнхимийн дипломын төслийн явцын удирдлагын систем</p>
        <div className="ml-auto flex items-center gap-3">
          <div className="text-right leading-tight">
            <p className="text-sm font-medium text-slate-900">{profile.full_name || profile.email}</p>
            <p className="text-xs text-slate-500">{ROLE_LABEL[profile.role]}</p>
          </div>
          <span className="flex size-9 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700" aria-hidden>
            {initials || '?'}
          </span>
        </div>
      </header>

      <main key={location.pathname} className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  )
}
