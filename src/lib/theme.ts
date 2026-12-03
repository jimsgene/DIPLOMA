// Dark / Light тем: localStorage-д хадгална, анх нээхэд системийн тохиргоог дагана
import { useEffect, useState } from 'react'
import { reduced } from '@/lib/motion'

export type Theme = 'dark' | 'light'
const KEY = 'dtpms.theme'
let timer: number | undefined

function apply(t: Theme) {
  const root = document.documentElement
  if (!reduced()) {
    root.classList.add('theme-anim')
    window.clearTimeout(timer)
    timer = window.setTimeout(() => root.classList.remove('theme-anim'), 350)
  }
  root.dataset.theme = t
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (localStorage.getItem(KEY)) return
      const t: Theme = mq.matches ? 'dark' : 'light'
      apply(t)
      setTheme(t)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const toggle = () => {
    const t: Theme = theme === 'dark' ? 'light' : 'dark'
    apply(t)
    try {
      localStorage.setItem(KEY, t)
    } catch {
      /* хувийн горим */
    }
    setTheme(t)
  }
  return { theme, toggle }
}
