// Статистикийн самбарын графикууд (SVG/HTML, нэмэлт сан хэрэггүй).
// Дүрэм: нэг тэнхлэг, нимгэн бар (≤24px, 4px бөөрөнхий үзүүр), бүдэг тор, hover tooltip, текст нь өгөгдлийн өнгө өмсөхгүй.
import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const SERIES = { brand: '#1c7ed6', accent: '#fd7e14', muted: '#ced4da', ai: '#845ef7' }

function Tooltip({ x, y, children }: { x: number | string; y: number | string; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11.5px] leading-snug whitespace-nowrap text-surface shadow-lift"
      style={{ left: x, top: y, marginTop: -8 }}
      role="tooltip"
    >
      {children}
    </div>
  )
}

/** Хэвтээ бар: утга ба дээд утга, баруун талд утгын шошго. */
export function HBarChart({
  rows,
  max,
  format = (v) => String(v),
  color = SERIES.brand,
  tooltip,
}: {
  rows: { label: string; value: number | null; hint?: string }[]
  max: number
  format?: (v: number) => string
  color?: string
  tooltip?: (r: { label: string; value: number | null; hint?: string }) => ReactNode
}) {
  const [hover, setHover] = useState<number | null>(null)
  return (
    <ul className="space-y-3" role="list">
      {rows.map((r, i) => {
        const pct = r.value === null || !max ? 0 : Math.max(0, Math.min(100, (r.value / max) * 100))
        return (
          <li key={r.label} className="grid grid-cols-[minmax(90px,170px)_1fr_64px] items-center gap-3 text-[13px]">
            <span className="truncate text-slate-600" title={r.label}>
              {r.label}
            </span>
            <span
              className="relative h-6 rounded-md"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="absolute inset-y-[3px] left-0 w-full rounded-r bg-slate-900/[0.04]" aria-hidden />
              <span
                className={cn('absolute inset-y-[3px] left-0 rounded-r-[4px] transition-[width,opacity] duration-700', hover !== null && hover !== i && 'opacity-50')}
                style={{ width: `${pct}%`, background: color }}
                aria-hidden
              />
              {hover === i && tooltip && <Tooltip x={Math.max(40, (pct / 100) * 300)} y={0}>{tooltip(r)}</Tooltip>}
            </span>
            <span className="text-right font-display font-semibold text-navy-900 tabular">{r.value === null ? '—' : format(r.value)}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Босоо багана: ангиллын давтамж (жишээ нь үнэлгээний A–F). */
export function ColumnChart({ rows, color = SERIES.brand, height = 180 }: { rows: { label: string; value: number; hint?: string }[]; color?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...rows.map((r) => r.value))
  const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, Math.round(max / 2), max]
  return (
    <div className="relative">
      <div className="relative flex gap-2 pl-7" style={{ height }}>
        {ticks.map((t) => (
          <div key={t} className="absolute right-0 left-7 border-t border-slate-900/[0.07]" style={{ bottom: (t / max) * (height - 22) + 22 }} aria-hidden>
            <span className="absolute -top-2 -left-7 w-5 text-right text-[10px] text-slate-400 tabular">{t}</span>
          </div>
        ))}
        {rows.map((r, i) => {
          const h = (r.value / max) * (height - 22)
          return (
            <div key={r.label} className="relative flex flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {r.value > 0 && <span className="mb-1 text-[11px] font-semibold text-slate-700 tabular">{r.value}</span>}
              <div
                className={cn('w-full max-w-6 rounded-t-[4px] transition-[height] duration-700', hover !== null && hover !== i && 'opacity-50')}
                style={{ height: Math.max(r.value ? 2 : 0, h), background: color }}
              />
              <span className="mt-1.5 h-4 text-[11px] font-medium text-slate-500">{r.label}</span>
              {hover === i && r.hint && <Tooltip x={0} y={height - h - 30}>{r.hint}</Tooltip>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Цэгэн график: AI нийцэл (x) ба багшийн оноо (y), 0–100%, диагональ = бүрэн тохирол. */
export function ScatterChart({ points, size = 260 }: { points: { x: number; y: number; label: string; sub?: string }[]; size?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const pad = 30
  const inner = size - pad - 10
  const sx = (v: number) => pad + (v / 100) * inner
  const sy = (v: number) => 10 + inner - (v / 100) * inner
  return (
    <div className="relative" style={{ width: size, maxWidth: '100%' }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full overflow-visible" role="img" aria-label="AI нийцэл ба багшийн онооны харьцаа">
        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={pad} x2={pad + inner} y1={sy(t)} y2={sy(t)} stroke="currentColor" strokeOpacity={0.07} />
            <line y1={10} y2={10 + inner} x1={sx(t)} x2={sx(t)} stroke="currentColor" strokeOpacity={0.07} />
            <text x={pad - 6} y={sy(t) + 3} textAnchor="end" fontSize={10} fill="#94a3b8">
              {t}
            </text>
            <text x={sx(t)} y={size - 6} textAnchor="middle" fontSize={10} fill="#94a3b8">
              {t}
            </text>
          </g>
        ))}
        <line x1={sx(0)} y1={sy(0)} x2={sx(100)} y2={sy(100)} stroke="currentColor" strokeOpacity={0.18} />
        {points.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="cursor-default">
            <circle cx={sx(p.x)} cy={sy(p.y)} r={12} fill="transparent" />
            <circle cx={sx(p.x)} cy={sy(p.y)} r={hover === i ? 6 : 5} fill={SERIES.ai} stroke="#fff" strokeWidth={2} opacity={hover !== null && hover !== i ? 0.4 : 1} />
          </g>
        ))}
      </svg>
      {hover !== null && (
        <Tooltip x={`${(sx(points[hover].x) / size) * 100}%`} y={`${(sy(points[hover].y) / size) * 100}%`}>
          <span className="block font-medium">{points[hover].label}</span>
          {points[hover].sub && <span className="block text-slate-300">{points[hover].sub}</span>}
          <span className="block text-slate-300">
            AI {Math.round(points[hover].x)}% · багш {Math.round(points[hover].y)}%
          </span>
        </Tooltip>
      )}
    </div>
  )
}

/** Давхарласан хувь бар: хугацаандаа / хоцорсон / илгээгээгүй. 2px зай сегментүүдийн хооронд. */
export function StackedBar({ parts, total }: { parts: { label: string; value: number; color: string }[]; total: number }) {
  const [hover, setHover] = useState<number | null>(null)
  return (
    <div className="relative">
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
        {parts.map((p, i) =>
          p.value > 0 ? (
            <div
              key={p.label}
              className={cn('h-full transition-[flex-grow] duration-700 first:rounded-l-full last:rounded-r-full', hover !== null && hover !== i && 'opacity-50')}
              style={{ flexGrow: p.value, flexBasis: 0, background: p.color }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              title={`${p.label}: ${p.value} / ${total}`}
            />
          ) : null,
        )}
      </div>
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-600">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  )
}
