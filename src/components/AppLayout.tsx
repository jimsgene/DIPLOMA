import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  BookOpenCheck,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  ListChecks,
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
  tasks: { to: '/tasks', label: 'Ажлын самбар', icon: ListChecks },
  channel: { to: '/channel', label: 'Үндсэн суваг', icon: MessagesSquare },
  calendar: { to: '/calendar', label: 'Хуанли', icon: CalendarDays },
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
  student: [{ items: [I.dashboard, I.calendar, I.channel, I.topics, I.teachers, I.myThesis, I.assignments] }],
  advisor: [
    { items: [I.dashboard, I.calendar, I.channel] },
    { title: 'Ажил', items: [I.assignments, I.projects, I.topics, I.schedule, I.gradebook] },
    { title: 'Бусад', items: [I.registrations, I.reviews, I.teachers] },
  ],
  reviewer: [{ items: [I.dashboard, I.calendar, I.channel, I.reviews, I.assignments] }],
  head: [
    { items: [I.dashboard, I.calendar, I.tasks, I.channel] },
    { title: 'Урсгал', items: [I.registrations, I.topics, I.projects, I.assignments, I.schedule] },
    { title: 'Дүн ба тохиргоо', items: [I.gradebook, I.reviews, I.settings, I.users, I.teachers] },
  ],
  secretary: [
    { items: [I.dashboard, I.calendar, I.tasks, I.channel] },
    { title: 'Урсгал', items: [I.registrations, I.topics, I.projects, I.assignments, I.schedule] },
    { title: 'Дүн ба тохиргоо', items: [I.gradebook, I.reviews, I.settings, I.users, I.teachers] },
  ],
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white', className)} aria-hidden>
      <GraduationCap className="size-5" />
    </span>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const profile = useProfile()
  const { signOut } = useAuth()
  const { meta } = useMeta()
  return (
    <div className="flex h-full flex-col">
      {meta?.year && (
        <div className="mx-3 mt-3 mb-1 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs font-semibold whitespace-nowrap text-brand-600">
          <CalendarRange className="size-4" aria-hidden />
          {cohortLabel(meta.year)}
        </div>
      )}
      <nav className="flex-1 overflow-y-auto py-2" aria-label="Үндсэн цэс">
        {NAV[profile.role].map((g, gi) => (
          <div key={gi} className={cn(gi > 0 && 'mt-2 border-t border-line pt-2')}>
            {g.title && <p className="mt-1 mb-1 px-5 text-xs font-semibold text-slate-500">{g.title}</p>}
            <div>
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 items-center gap-3 border-r-[3px] px-5 text-sm transition-colors',
                      isActive ? 'border-brand-600 bg-brand-100 text-brand-600' : 'border-transparent text-navy-950 hover:bg-paper hover:text-brand-600',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon className={cn('size-4', isActive ? 'text-brand-600' : 'text-navy-950')} />
                      {item.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-2.5 py-2', isActive ? 'bg-brand-100' : 'hover:bg-paper')}
        >
          <PersonAvatar id={profile.id} name={profile.full_name} hasPhoto={profile.has_photo} size="sm" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-navy-900">{profile.full_name}</p>
            <p className="truncate text-xs text-slate-500">
              {profile.acting_role && profile.base_role && profile.base_role !== profile.role ? `${ROLE_LABEL[profile.base_role]} · нарийн бичиг` : ROLE_LABEL[profile.role]}
            </p>
          </div>
          <UserCircle className="size-4 text-slate-400" aria-hidden />
        </NavLink>
        {profile.role === 'student' && (
          <NavLink
            to={I.registration.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'mt-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                isActive ? 'bg-brand-100 text-brand-600' : 'text-navy-950 hover:bg-paper hover:text-brand-600',
              )
            }
          >
            {({ isActive }) => (
              <>
                <I.registration.icon className={cn('size-4', isActive ? 'text-brand-600' : 'text-slate-500')} />
                {I.registration.label}
              </>
            )}
          </NavLink>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-navy-800 hover:bg-red-50 hover:text-red-700"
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
        className="relative flex size-9 items-center justify-center rounded-lg border border-control text-slate-600 transition-colors hover:bg-paper"
        aria-label={`Мэдэгдэл${data.unread ? `, ${data.unread} уншаагүй` : ''}`}
        aria-expanded={open}
      >
        <Bell className="size-[19px]" />
        {data.unread > 0 && (
          <span className="absolute top-1.5 right-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-2rem))] animate-rise overflow-hidden rounded-2xl border border-line bg-white shadow-lift">
          <div className="flex items-center justify-between px-4 py-3">
            <p className="text-sm font-bold text-navy-900">Мэдэгдэл</p>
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
    <div className="min-h-screen bg-paper">
      <header className="fixed inset-x-0 top-0 z-30 flex h-[60px] items-center gap-3 bg-white px-4 shadow-[0_2px_2px_rgb(0_0_0/0.02),0_1px_0_rgb(0_0_0/0.02)]">
        <button
          type="button"
          className="rounded-lg p-2 text-slate-600 hover:bg-paper lg:hidden"
          onClick={() => setMobileOpen(true)}
          aria-label="Цэс нээх"
        >
          <Menu className="size-5" />
        </button>
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="leading-tight">
            <span className="block text-base font-bold text-heading">Дипломын явц</span>
            <span className="hidden text-xs text-slate-500 sm:block">СЭЗИС · МСМ-ийн тэнхим</span>
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <NotificationBell />
          <Link to="/profile" className="hidden items-center gap-2 rounded-lg py-1 pr-3 pl-1 hover:bg-paper sm:flex">
            <PersonAvatar id={profile.id} name={profile.full_name} hasPhoto={profile.has_photo} size="sm" />
            <span className="text-sm font-medium text-navy-900">{profile.full_name}</span>
          </Link>
        </div>
      </header>

      <aside className="fixed top-[60px] bottom-0 left-0 z-20 hidden w-[240px] bg-white shadow-[0_0_3px_rgb(0_0_0/0.02),0_0_1px_rgb(0_0_0/0.05)] lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Цэс">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-rise border-r border-line bg-white">
            <div className="flex h-[60px] items-center gap-2.5 border-b border-line px-4">
              <BrandMark />
              <span className="text-base font-bold text-black">Дипломын явц</span>
              <button type="button" className="ml-auto rounded-lg p-1.5 text-slate-500 hover:bg-paper" onClick={() => setMobileOpen(false)} aria-label="Цэс хаах">
                <X className="size-5" />
              </button>
            </div>
            <div className="h-[calc(100%-60px)]">
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      <main key={location.pathname} className="pt-[60px] lg:pl-[240px]">
        <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
