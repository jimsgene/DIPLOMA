// Зурагтай хэрэглэгчийн avatar: зургийг нэвтрэлттэйгээр нэг удаа татаж кэшлэнэ, үгүй бол нэрийн эхний үсэг.
import { useEffect, useState } from 'react'
import { Avatar } from '@/components/ui'
import { fetchFileUrl } from '@/lib/http'
import { cn } from '@/lib/utils'

const cache = new Map<number, Promise<string | null>>()

function photoUrl(id: number) {
  if (!cache.has(id)) cache.set(id, fetchFileUrl(`/people/${id}/photo`).then((r) => r.url).catch(() => null))
  return cache.get(id)!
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
  useEffect(() => {
    if (!hasPhoto) return
    let alive = true
    void photoUrl(id).then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
  }, [id, hasPhoto])
  if (url) return <img src={url} alt="" className={cn('shrink-0 rounded-full object-cover', SIZES[size], className)} />
  return <Avatar name={name} size={size === 'xl' ? 'lg' : size} className={cn(size === 'xl' && 'size-20 text-lg', className)} />
}
