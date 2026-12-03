// Зурагтай хэрэглэгчийн avatar: зургийг нэвтрэлттэйгээр нэг удаа татаж кэшлэнэ, үгүй бол нэрийн эхний үсэг.
import { useEffect, useState } from 'react'
import { Avatar } from '@/components/ui'
import { fetchFileUrl } from '@/lib/http'
import { cn } from '@/lib/utils'

const cache = new Map<number, Promise<string | null>>()
const versions = new Map<number, number>()
const PHOTO_EVENT = 'dtpms:photo'

function photoUrl(id: number) {
  const v = versions.get(id)
  // Зураг солигдсоны дараа хөтчийн HTTP кэшийг тойрохын тулд ?v= нэмнэ
  if (!cache.has(id)) cache.set(id, fetchFileUrl(`/people/${id}/photo${v ? `?v=${v}` : ''}`).then((r) => r.url).catch(() => null))
  return cache.get(id)!
}

/** Хэрэглэгч зургаа сольсон эсвэл устгасны дараа: бүх avatar дахин татна */
export function invalidatePhoto(id: number) {
  cache.delete(id)
  versions.set(id, Date.now())
  window.dispatchEvent(new CustomEvent(PHOTO_EVENT, { detail: id }))
}

const SIZES = { sm: 'size-7', md: 'size-9', lg: 'size-12', xl: 'size-20' } as const

export function PersonAvatar({
  id,
  name,
  hasPhoto,
  size = 'md',
  className,
}: {
  id: number
  name: string
  hasPhoto?: boolean | null
  size?: keyof typeof SIZES
  className?: string
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [rev, setRev] = useState(0)
  useEffect(() => {
    const onChange = (e: Event) => (e as CustomEvent<number>).detail === id && setRev((r) => r + 1)
    window.addEventListener(PHOTO_EVENT, onChange)
    return () => window.removeEventListener(PHOTO_EVENT, onChange)
  }, [id])
  useEffect(() => {
    if (!hasPhoto) {
      setUrl(null)
      return
    }
    let alive = true
    void photoUrl(id).then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
  }, [id, hasPhoto, rev])
  if (url) return <img src={url} alt="" className={cn('shrink-0 rounded-full object-cover object-top', SIZES[size], className)} />
  return <Avatar name={name} size={size === 'xl' ? 'lg' : size} className={cn(size === 'xl' && 'size-20 text-lg', className)} />
}
