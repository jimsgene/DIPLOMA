// GSAP хөдөлгөөн: хуудас гарч ирэх, тоо гүйх. prefers-reduced-motion-д унтарна.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import gsap from 'gsap'

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Хуудасны дээд түвшний хэсгүүд 8px доороос бүдгэрч гарч ирнэ (дараалан). */
export function usePageReveal(scope: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = scope.current
    if (!el || reduced()) return
    const ctx = gsap.context(() => {
      const page = el.firstElementChild
      const items = page ? Array.from(page.children) : []
      if (items.length) gsap.from(items, { y: 8, opacity: 0, duration: 0.5, ease: 'power2.out', stagger: 0.05, clearProps: 'transform,opacity' })
    }, el)
    return () => ctx.revert()
  }, [scope, key])
}

/** Өмнөх утгаасаа шинэ утга руу гүйдэг тоо. */
export function CountUp({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const el = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  useLayoutEffect(() => {
    const node = el.current!
    if (reduced() || from.current === value) {
      node.textContent = format(value)
      from.current = value
      return
    }
    const o = { v: from.current }
    node.textContent = format(o.v)
    const tw = gsap.to(o, { v: value, duration: 0.9, ease: 'power2.out', onUpdate: () => void (node.textContent = format(o.v)) })
    return () => {
      tw.kill()
      from.current = o.v
    }
    // format-ийг дуудагч бүр шинээр үүсгэдэг тул зөвхөн утгаар
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return <span ref={el} className="tabular" />
}
