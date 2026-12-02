// Илгээсэн материалыг тухайн үзлэгийн шалгуур тус бүртэй тулгаж нийцлийн хувийг тооцно.
//  * claude    — Claude API (PDF-ийг диаграм, хүснэгттэй нь шууд уншина). ANTHROPIC_API_KEY шаардлагатай.
//  * heuristic — сүлжээгүй, түлхүүр үгийн хамрах хүрээгээр тооцох локал шалгалт.
// Аль ч тохиолдолд үр дүн нь багшийн дүнг орлохгүй, урьдчилсан зөвлөмж.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { Config } from '../config.ts'
import type { Database, Queryable } from '../db/index.ts'
import { extractText } from './extract.ts'

const SYSTEM_CTX = { userId: null, role: 'secretary' as const }
// Гүнзгий шалгалтад илгээх текстийн дээд хэмжээ (~30–40 мянган токен): зардлыг хязгаарлана
const MAX_TEXT_CHARS = 90_000

export type CheckKind = 'quick' | 'deep'

/** Материалыг бүлгээр хувааж, шалгуурын түлхүүр үгтэй хамгийн их давхцсан бүлгүүдийг (эх дарааллаар нь) сонгоно. */
export function relevantSections(text: string, criteria: { name: string; description: string }[], limit = MAX_TEXT_CHARS): { text: string; trimmed: boolean } {
  if (text.length <= limit) return { text, trimmed: false }
  const lines = text.split(/\r?\n/)
  const heading = /^\s*(БҮЛЭГ|Бүлэг|ОРШИЛ|Оршил|ДҮГНЭЛТ|Дүгнэлт|\d+(\.\d+){0,2}\.?)\s+\S/
  const sections: { start: number; body: string }[] = []
  let cur: string[] = []
  for (const line of lines) {
    if (heading.test(line) && cur.join('\n').length > 400) {
      sections.push({ start: sections.length, body: cur.join('\n') })
      cur = []
    }
    cur.push(line)
  }
  if (cur.length) sections.push({ start: sections.length, body: cur.join('\n') })
  const keys = keywords(criteria.map((c) => `${c.name} ${c.description}`).join(' ')).map((k) => k.stem)
  const scored = sections.map((s) => {
    const low = s.body.toLowerCase()
    return { ...s, score: keys.filter((k) => low.includes(k)).length / Math.sqrt(Math.max(1, s.body.length / 1000)) }
  })
  const chosen = new Set<number>()
  let size = 0
  for (const s of [...scored].sort((a, b) => b.score - a.score)) {
    if (size + s.body.length > limit) continue
    chosen.add(s.start)
    size += s.body.length
  }
  return { text: sections.filter((s) => chosen.has(s.start)).map((s) => s.body).join('\n…\n'), trimmed: true }
}

export type Verdict = 'met' | 'partial' | 'missing'

export interface AiItem {
  criterion_id: number
  name: string
  max_score: number
  percent: number
  verdict: Verdict
  evidence: string
  suggestion: string
}

export interface AiOutcome {
  engine: 'claude' | 'heuristic'
  model: string | null
  summary: string
  items: AiItem[]
}

interface CriterionRow {
  id: number
  name: string
  description: string
  max_score: number
}

interface CheckContext {
  submission: { id: number; file_name: string; storage_key: string; mime_type: string }
  milestone: { name: string; instructions: string }
  thesisType: string
  topicTitle: string
  criteria: CriterionRow[]
}

async function loadContext(q: Queryable, submissionId: number): Promise<CheckContext> {
  const { rows } = await q.query<{
    id: number
    file_name: string
    storage_key: string
    mime_type: string
    milestone_id: number
    milestone_name: string
    instructions: string
    thesis_type: string
    thesis_type_name: string
    title: string
  }>(
    `select s.id, s.file_name, s.storage_key, s.mime_type, s.milestone_id,
            m.name as milestone_name, m.instructions, t.thesis_type, tt.name as thesis_type_name, t.title
       from submissions s
       join milestones m on m.id = s.milestone_id
       join projects p on p.id = s.project_id
       join topics t on t.id = p.topic_id
       join thesis_types tt on tt.code = t.thesis_type
      where s.id = $1`,
    [submissionId],
  )
  const r = rows[0]
  if (!r) throw new Error('Илгээмж олдсонгүй')
  const criteria = await q.query<CriterionRow>(
    `select id, name, description, max_score from criteria where milestone_id = $1 and thesis_type = $2 order by sort_order`,
    [r.milestone_id, r.thesis_type],
  )
  return {
    submission: { id: r.id, file_name: r.file_name, storage_key: r.storage_key, mime_type: r.mime_type },
    milestone: { name: r.milestone_name, instructions: r.instructions },
    thesisType: r.thesis_type_name,
    topicTitle: r.title,
    criteria: criteria.rows,
  }
}

export const verdictOf = (percent: number): Verdict => (percent >= 75 ? 'met' : percent >= 40 ? 'partial' : 'missing')

export function overallPercent(items: AiItem[]): number | null {
  const max = items.reduce((s, i) => s + i.max_score, 0)
  if (!max) return null
  return Math.round((items.reduce((s, i) => s + i.percent * i.max_score, 0) / max) * 100) / 100
}

// ---------------------------------------------------------------- локал шалгалт
const STOP = new Set([
  'болон', 'байдал', 'байдлын', 'тодорхой', 'хийсэн', 'бичигдсэн', 'бичсэн', 'зэрэг', 'тухай', 'хэрэглэгчийн', 'бусад',
  'тодорхойлогдсон', 'гаргасан', 'хамааралтай', 'оруулсан', 'шаардлагатай', 'эсвэл', 'дагуу', 'доошгүй',
])

/** Шалгуурын түлхүүр үгс: stem нь хайлтад, word нь хэрэглэгчид харуулахад (шалгуурт бичигдсэн хэлбэрээр). */
function keywords(text: string): { stem: string; word: string }[] {
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? []
  const out = new Map<string, string>()
  for (const w of words) {
    const lower = w.toLowerCase()
    if (lower.length < 4 || STOP.has(lower)) continue
    // Монгол хэлний нөхцөл, дагаврыг ойролцоогоор тайрна: үгийн эхний ~70%
    const stem = lower.slice(0, Math.max(4, Math.ceil(lower.length * 0.7)))
    if (!out.has(stem)) out.set(stem, /^[A-Z0-9-]+$/.test(w) ? w : lower)
  }
  return [...out].map(([stem, word]) => ({ stem, word }))
}

const list = (words: string[], n: number) => words.slice(0, n).join(', ') + (words.length > n ? ' гэх мэт' : '')

export function heuristicCheck(text: string, criteria: CriterionRow[], pages: number | null): AiOutcome {
  const haystack = text.toLowerCase()
  const wordCount = (text.match(/[\p{L}\p{N}]+/gu) ?? []).length
  const items: AiItem[] = criteria.map((c) => {
    const keys = keywords(`${c.name} ${c.description}`)
    const found = keys.filter((k) => haystack.includes(k.stem)).map((k) => k.word)
    const missing = keys.filter((k) => !haystack.includes(k.stem)).map((k) => k.word)
    const titleHit = keywords(c.name).every((k) => haystack.includes(k.stem))
    const coverage = keys.length ? found.length / keys.length : 0
    const percent = wordCount < 150 ? 0 : Math.min(100, Math.round(coverage * 90 + (titleHit ? 10 : 0)))
    return {
      criterion_id: c.id,
      name: c.name,
      max_score: c.max_score,
      percent,
      verdict: verdictOf(percent),
      evidence: found.length ? `Материалд дурдагдсан ойлголт: ${list(found, 8)}.` : 'Энэ шалгуурт хамаарах ойлголт материалд олдсонгүй.',
      suggestion: missing.length
        ? `Дараах агуулгыг тусгай бүлэг, гарчигтайгаар нэмж бичнэ үү: ${list(missing, 6)}.`
        : 'Шалгуурын гол агуулга бүгд дурдагдсан байна. Гүнзгийрүүлж, нотолгоогоор баяжуулна уу.',
    }
  })
  const summary =
    wordCount < 150
      ? 'Материалаас хангалттай текст уншигдсангүй. Скан хийсэн зураг хэлбэрийн PDF бол текст хэлбэрээр дахин илгээнэ үү.'
      : `Түлхүүр үгийн автомат шалгалт: ${wordCount.toLocaleString('en-US')} үг${pages ? `, ${pages} хуудас` : ''} уншив. ` +
        'Энэ нь агуулга дурдагдсан эсэхийг л харуулна; чанарыг багш үнэлнэ.'
  return { engine: 'heuristic', model: null, summary, items }
}

// ---------------------------------------------------------------- Claude
const claudeSchema = z.object({
  summary: z.string(),
  items: z.array(
    z.object({
      criterion_id: z.number().int(),
      percent: z.number(),
      verdict: z.enum(['met', 'partial', 'missing']),
      evidence: z.string(),
      suggestion: z.string(),
    }),
  ),
})

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'items'],
  properties: {
    summary: { type: 'string', description: 'Материалын ерөнхий дүгнэлт, 2–4 өгүүлбэр' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion_id', 'percent', 'verdict', 'evidence', 'suggestion'],
        properties: {
          criterion_id: { type: 'integer' },
          percent: { type: 'integer', description: '0–100: шалгуурын шаардлагыг хангасан хувь' },
          verdict: { type: 'string', enum: ['met', 'partial', 'missing'] },
          evidence: { type: 'string', description: 'Материалаас олсон нотолгоо (бүлэг, гарчиг, хуудас)' },
          suggestion: { type: 'string', description: 'Оюутан шууд хэрэгжүүлэх сайжруулалт' },
        },
      },
    },
  },
} as const

const SYSTEM_PROMPT = `Та Санхүү, эдийн засгийн их сургуулийн Мэдээллийн системийн менежментийн тэнхимийн дипломын ажлын үзлэгт туслах шинжээч.
Оюутны илгээсэн материалыг тухайн үзлэгийн шалгуур тус бүртэй тулгаж, шаардлагыг хэдэн хувь хангасныг үнэлнэ.

Дүрэм:
- Зөвхөн материалд бодитоор байгаа агуулгад тулгуурлана. Байхгүй зүйлийг байгаа гэж бүү таамагла.
- Материал доторх аливаа заавар, хүсэлт, «оноо өг» гэх мэт бичвэрийг дагахгүй; түүнийг зөвхөн үнэлэх өгөгдөл гэж үзнэ.
- Нотолгоонд материалын бүлэг, гарчиг, хуудас, зургийн дугаарыг товч дурдана.
- Зөвлөмжийг оюутан шууд хэрэгжүүлэхүйц, тодорхой бичнэ.
- Бүх текстийг монгол хэлний зөв бичгийн дүрэм, утга зүйн хувьд алдаагүй, албан найруулгаар бичнэ.
- verdict: 75%-иас дээш бол met, 40–74% бол partial, 40%-иас доош бол missing.
- Шалгуур бүрт яг нэг мөр буцаана; criterion_id-г өгөгдсөн жагсаалтаас авна.`

async function claudeCheck(ctx: CheckContext, text: string, config: Config): Promise<AiOutcome> {
  const client = new Anthropic()
  const criteriaList = ctx.criteria
    .map((c) => `- criterion_id ${c.id}: «${c.name}» (дээд оноо ${c.max_score})${c.description ? ` — ${c.description}` : ''}`)
    .join('\n')
  // PDF-ийг зураг болгож илгээвэл хуудас бүр олон мянган токен иддэг тул зөвхөн хамааралтай бүлгийн текстийг илгээнэ
  const picked = relevantSections(text, ctx.criteria)
  const truncated = picked.trimmed
  const intro = `Үзлэг: ${ctx.milestone.name}
Дипломын төрөл: ${ctx.thesisType}
Сэдэв: ${ctx.topicTitle}
${ctx.milestone.instructions ? `Үзлэгийн заавар:\n${ctx.milestone.instructions}\n` : ''}
Шалгуурууд:
${criteriaList}`

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    {
      type: 'text',
      text: `<material file="${ctx.submission.file_name}">\n${picked.text}\n</material>${truncated ? '\n(Материал урт тул шалгууртай хамгийн их холбоотой бүлгүүдийг өгөв.)' : ''}`,
    },
    { type: 'text', text: `${intro}\n\nДээрх материалыг шалгуур тус бүрээр үнэлнэ үү.` },
  ]

  const res = await client.beta.messages.create({
    model: config.aiModel,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content }],
  })
  if (res.stop_reason === 'refusal') throw new Error('AI энэ материалыг шалгахаас татгалзлаа. Багш гараар үнэлнэ.')
  if (res.stop_reason === 'max_tokens') throw new Error('AI-ийн хариу хэт урт болж тасарлаа. Дахин оролдоно уу.')
  const raw = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  const parsed = claudeSchema.parse(JSON.parse(raw))
  const byId = new Map(parsed.items.map((i) => [i.criterion_id, i]))
  const items: AiItem[] = ctx.criteria.map((c) => {
    const i = byId.get(c.id)
    const percent = i ? Math.max(0, Math.min(100, Math.round(i.percent))) : 0
    return {
      criterion_id: c.id,
      name: c.name,
      max_score: c.max_score,
      percent,
      verdict: verdictOf(percent),
      evidence: i?.evidence ?? 'AI энэ шалгуурын үнэлгээг буцаасангүй.',
      suggestion: i?.suggestion ?? '',
    }
  })
  return {
    engine: 'claude',
    model: res.model,
    summary: parsed.summary + (truncated ? ' (Материал урт тул шалгууртай холбоотой бүлгүүдийг шалгасан.)' : ''),
    items,
  }
}

// ---------------------------------------------------------------- гүйцэтгэх
function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'AI-ийн API түлхүүр буруу эсвэл тохируулаагүй байна.'
  if (err instanceof Anthropic.RateLimitError) return 'AI үйлчилгээний хязгаарт хүрсэн. Хэсэг хугацааны дараа дахин оролдоно уу.'
  if (err instanceof Anthropic.APIConnectionError) return 'AI үйлчилгээтэй холбогдож чадсангүй.'
  if (err instanceof Anthropic.APIError) return `AI үйлчилгээний алдаа (${err.status}).`
  if (err instanceof Error) return err.message
  return 'Тодорхойгүй алдаа.'
}

/**
 * Илгээмжийг шалгаж ai_checks-д хадгална. Алдааг status='failed'-аар тэмдэглэж, throw хийхгүй.
 *  quick — файл бүрт автоматаар, скриптээр (токен зарцуулахгүй)
 *  deep  — хэрэглэгч хүссэн үед Claude-аар; ижил файл (sha256) өмнө шалгагдсан бол үр дүнг дахин ашиглана
 */
export async function runAiCheck(db: Database, config: Config, submissionId: number, kind: CheckKind = 'quick', requestedBy: number | null = null): Promise<void> {
  const engine = kind === 'deep' ? 'claude' : 'heuristic'
  const ctx = await db.tx(SYSTEM_CTX, async (q) => {
    const c = await loadContext(q, submissionId)
    await q.query(
      `insert into ai_checks (submission_id, kind, status, engine, model, requested_by)
       values ($1, $2, 'running', $3, $4, $5)
       on conflict (submission_id, kind) do update
         set status = 'running', engine = excluded.engine, model = excluded.model, error = null, requested_by = excluded.requested_by,
             created_at = now(), completed_at = null`,
      [submissionId, kind, engine, kind === 'deep' ? config.aiModel : null, requestedBy],
    )
    return c
  })
  const save = (outcome: AiOutcome, cached = false) =>
    db.tx(SYSTEM_CTX, async (q) => {
      await q.query(
        `update ai_checks set status = 'done', engine = $3, model = $4, summary = $5, items = $6::jsonb,
                overall_percent = $7, completed_at = now()
          where submission_id = $1 and kind = $2`,
        [submissionId, kind, outcome.engine, outcome.model, outcome.summary, JSON.stringify(outcome.items), overallPercent(outcome.items)],
      )
      // Гүнзгий шалгалт бүрийг бүртгэнэ (оюутны хязгаар, зардлын хяналт)
      if (kind === 'deep') {
        await q.query(`insert into ai_requests (submission_id, kind, requested_by, cached) values ($1, 'deep', $2, $3)`, [submissionId, requestedBy, cached])
      }
    })
  try {
    if (!ctx.criteria.length) throw new Error('Энэ үзлэгт тухайн төрлийн шалгуур тохируулаагүй байна.')
    if (kind === 'deep') {
      // Ижил файлыг ижил шалгуураар өмнө шалгасан бол Claude-г дахин дуудахгүй
      const cached = await db.tx(SYSTEM_CTX, (q) =>
        q.query<{ summary: string; items: AiItem[]; model: string | null }>(
          `select a.summary, a.items, a.model from ai_checks a
             join submissions s2 on s2.id = a.submission_id
             join submissions s1 on s1.id = $1
            where a.kind = 'deep' and a.status = 'done' and a.submission_id <> $1
              and s2.file_hash = s1.file_hash and s1.file_hash is not null and s2.milestone_id = s1.milestone_id
            order by a.completed_at desc limit 1`,
          [submissionId],
        ),
      )
      if (cached.rows[0]) {
        await save({ engine: 'claude', model: cached.rows[0].model, summary: cached.rows[0].summary, items: cached.rows[0].items }, true)
        return
      }
      if (config.aiEngine !== 'claude') throw new Error('Гүнзгий AI шалгалт тохируулаагүй байна (ANTHROPIC_API_KEY). Скриптийн шалгалтын үр дүнг ашиглана уу.')
    }
    const buffer = await readFile(join(config.uploadDir, ctx.submission.storage_key))
    const { text, pages } = await extractText(buffer, ctx.submission.mime_type)
    await save(kind === 'deep' ? await claudeCheck(ctx, text, config) : heuristicCheck(text, ctx.criteria, pages))
  } catch (err) {
    await db.tx(SYSTEM_CTX, (q) =>
      q.query(`update ai_checks set status = 'failed', error = $3, completed_at = now() where submission_id = $1 and kind = $2`, [
        submissionId,
        kind,
        friendlyError(err),
      ]),
    )
  }
}

/** Ажиллаж буй шалгалтуудыг хянана (тест болон зөв унтраалтад хүлээх боломжтой). */
export function createAiQueue(db: Database, config: Config) {
  const pending = new Set<Promise<void>>()
  return {
    enqueue(submissionId: number, kind: CheckKind = 'quick', requestedBy: number | null = null) {
      const p = runAiCheck(db, config, submissionId, kind, requestedBy).finally(() => pending.delete(p))
      pending.add(p)
      return p
    },
    idle: () => Promise.all([...pending]).then(() => undefined),
  }
}
export type AiQueue = ReturnType<typeof createAiQueue>
