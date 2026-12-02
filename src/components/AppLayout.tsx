import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  BookOpenCheck,
  CalendarRange,
  ClipboardList,
  FileSignature,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  MessagesSquare,
  Contact,
  CalendarClock as CalendarClockIcon,
  Menu,
  Settings2,
  Sheet,
  UserCircle,
  Users,
  X,
} from 'lucide-react'
import { useAuth, useProfile } from '@/auth/AuthProvider'

import { PersonAvatar } from '@/components/PersonAvatar'
import { api } from '@/lib/http'
import { ROLE_LABEL } from '@/lib/labels'
import { cohortLabel, useMeta, timeAgo } from '@/lib/meta'
import type { AppNotification, AppRole } from '@/lib/types'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  end?: boolean
}
interface NavGroup {
  title?: string
  items: NavItem[]
}

const I = {
  dashboard: { to: '/', label: 'Нүүр', icon: LayoutDashboard, end: true },
  channel: { to: '/channel', label: 'Үндсэн суваг', icon: MessagesSquare },
  teachers: { to: '/teachers', label: 'Багш нар', icon: Contact },
  schedule: { to: '/schedule', label: 'Хуваарь, протокол', icon: CalendarClockIcon },
  registration: { to: '/registration', label: 'Төгсөгчийн бүртгэл', icon: FileSignature },
  registrations: { to: '/registrations', label: 'Төгсөгчдийн бүртгэл', icon: FileSignature },
  topics: { to: '/topics', label: 'Сэдвийн сан', icon: Lightbulb },
  myThesis: { to: '/my-thesis', label: 'Миний диплом', icon: BookOpenCheck },
  assignments: { to: '/assignments', label: 'Үзлэг, даалгавар', icon: ClipboardList },
  projects: { to: '/projects', label: 'Төслүүд', icon: FolderKanban },
  gradebook: { to: '/gradebook', label: 'Дүнгийн нэгтгэл', icon: Sheet },
  reviews: { to: '/reviews', label: 'Шүүмж', icon: GraduationCap },
  settings: { to: '/settings', label: 'Үзлэгийн тохиргоо', icon: Settings2 },
  users: { to: '/users', label: 'Хэрэглэгчид', icon: Users },
} satisfies Record<string, NavItem>

const NAV: Record<AppRole, NavGroup[]> = {
  student: [{ items: [I.dashboard, I.channel, I.registration, I.topics, I.teachers, I.myThesis, I.assignments] }],
  advisor: [
    { items: [I.dashboard, I.channel] },
    { title: 'Ажил', items: [I.assignments, I.projects, I.topics, I.schedule, I.gradebook] },
    { title: 'Бусад', items: [I.registrations, I.reviews, I.teachers] },
  ],
  reviewer: [{ items: [I.dashboard, I.channel, I.reviews, I.assignments] }],
  head: [
    { items: [I.dashboard, I.channel] },
    { title: 'Урсгал', items: [I.registrations, I.topics, I.projects, I.assignments, I.schedule] },
    { title: 'Дүн ба тохиргоо', items: [I.gradebook, I.reviews, I.settings, I.users, I.teachers] },
  ],
  secretary: [
    { items: [I.dashboard, I.channel] },
    { title: 'Урсгал', items: [I.registrations, I.topics, I.projects, I.assignments, I.schedule] },
    { title: 'Дүн ба тохиргоо', items: [I.gradebook, I.reviews, I.settings, I.users, I.teachers] },
  ],
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const profile = useProfile()
  const { signOut } = useAuth()
  const { meta } = useMeta()
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-brand-600/25 blur-3xl" aria-hidden />
      <div className="relative flex items-center gap-3 px-5 pt-6 pb-5">
        <span className="flex size-10 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
          <GraduationCap className="size-5 text-accent-400" aria-hidden />
        </span>
        <div className="leading-tight">
          <p className="font-display text-[14px] font-semibold text-white">Дипломын явц</p>
          <p className="text-[12px] text-slate-400">СЭЗИС · МСМ-ийн тэнхим</p>
        </div>
      </div>
      {meta?.year && (
        <div className="relative mx-4 mb-3 flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-[12px] text-slate-300 ring-1 ring-white/10">
          <CalendarRange className="size-3.5 text-accent-400" aria-hidden />
          {cohortLabel(meta.year)}
        </div>
      )}
      <nav className="relative flex-1 overflow-y-auto px-3 py-2" aria-label="Үндсэн цэс">
        {NAV[profile.role].map((g, gi) => (
          <div key={gi} className={cn(gi > 0 && 'mt-5')}>
            {g.title && <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.18em] text-slate-500 uppercase">{g.title}</p>}
            <div className="space-y-0.5">
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-colors',
                      isActive ? 'bg-white/[0.09] font-medium text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute top-2 bottom-2 -left-3 w-1 rounded-r-full bg-accent-400" aria-hidden />}
                      <item.icon className={cn('size-[18px]', isActive ? 'text-accent-400' : 'text-slate-500 group-hover:text-slate-300')} />
                      {item.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="relative border-t border-white/10 p-3">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-2.5 py-2', isActive ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]')}
        >
          <PersonAvatar id={profile.id} name={profile.full_name} hasPhoto={profile.has_photo} size="sm" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-medium text-white">{profile.full_name}</p>
            <p className="truncate text-[11px] text-slate-400">
              {profile.acting_role && profile.base_role && profile.base_role !== profile.role ? `${ROLE_LABEL[profile.base_role]} · нарийн бичиг` : ROLE_LABEL[profile.role]}
            </p>
          </div>
          <UserCircle className="size-4 text-slate-500" aria-hidden />
        </NavLink>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13px] text-slate-400 hover:bg-white/[0.05] hover:text-white"
        >
          <LogOut className="size-4" aria-hidden />
          Гарах
        </button>
      </div>
    </div>
  )
}

function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<{ notifications: AppNotification[]; unread: number }>({ notifications: [], unread: 0 })
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    let alive = true
    const load = () =>
      api<{ notifications: AppNotification[]; unread: number }>('/notifications')
        .then((d) => alive && setData(d))
        .catch(() => {})
    void load()
    const t = setInterval(load, 30_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [location.pathname])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function markAll() {
    await api('/notifications/read', { method: 'POST', body: {} }).catch(() => {})
    setData((d) => ({ unread: 0, notifications: d.notifications.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })) }))
  }

  async function openItem(n: AppNotification) {
    setOpen(false)
    if (!n.read_at) {
      void api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => {})
      setData((d) => ({ unread: Math.max(0, d.unread - 1), notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) }))
    }
    if (n.link) navigate(n.link)
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-900/5"
        aria-label={`Мэдэгдэл${data.unread ? `, ${data.unread} уншаагүй` : ''}`}
        aria-expanded={open}
      >
        <Bell className="size-[19px]" />
        {data.unread > 0 && (
          <span className="absolute top-1.5 right-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-white ring-2 ring-surface">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-2rem))] animate-rise overflow-hidden rounded-2xl border border-line bg-white shadow-lift">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="font-display text-sm font-semibold text-navy-900">Мэдэгдэл</p>
            {data.unread > 0 && (
              <button type="button" onClick={() => void markAll()} className="text-xs font-medium text-brand-600 hover:underline">
                Бүгдийг уншсан болгох
              </button>
            )}
          </div>
          <ul className="max-h-[420px] overflow-y-auto border-t border-line">
            {data.notifications.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-500">Шинэ мэдэгдэл алга.</li>}
            {data.notifications.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => void openItem(n)}
                  className={cn('flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-paper', !n.read_at && 'bg-brand-50/40')}
                >
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-brand-500')} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-[13px] leading-snug text-slate-800">{n.title}</span>
                    {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{n.body}</span>}
                    <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function AppLayout() {
  const profile = useProfile()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="min-h-screen lg:pl-[264px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] bg-navy-950 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Цэс">
          <div className="absolute inset-0 bg-navy-950/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-rise bg-navy-950">
            <button
              type="button"
              className="absolute top-6 right-3 z-10 rounded-lg p-1 text-slate-300 hover:text-white"
              onClick={() => setMobileOpen(false)}
              aria-label="Цэс хаах"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line/70 bg-surface/85 px-4 backdrop-blur-md sm:px-8">
        <button
          type="button"
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-900/5 lg:hidden"
          onClick={() => setMobileOpen(true)}
          aria-label="Цэс нээх"
        >
          <Menu className="size-5" />
        </button>
        <Link to="/" className="font-display text-sm font-semibold text-navy-900 lg:hidden">
          Дипломын явц
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <NotificationBell />
          <Link to="/profile" className="hidden items-center gap-2.5 rounded-xl py-1 pr-3 pl-1 hover:bg-slate-900/5 sm:flex">
            <PersonAvatar id={profile.id} name={profile.full_name} hasPhoto={profile.has_photo} size="sm" />
            <span className="text-[13px] font-medium text-slate-700">{profile.full_name}</span>
          </Link>
        </div>
      </header>

      <main key={location.pathname} className="mx-auto max-w-[1240px] px-4 py-8 sm:px-8 lg:py-10">
        <Outlet />
      </main>
    </div>
  )
}
