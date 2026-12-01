// Багш нарын сэдвийн Excel-ийг (тэнхимийн «diplom.xlsx» маягт) идэвхтэй улиралд оруулна.
// Ажиллуулах: npm run api:import:topics -- "C:\path\diplom.xlsx"
//
// * Бүх сэдэв «зөвхөн багш нарт» (staff_only) — оюутан, шүүмжлэгч харахгүй.
// * Сонгосон оюутантай мөр → 'taken', оюутангүй → 'proposed' (тэнхим нийтэлбэл оюутанд нээгдэнэ).
// * Багшийг нэрээр (зай, том жижиг үсэг үл хамааран) тулгана; олдоогүй мөрийг алгасаж мэдээлнэ.
// * Нүдний текст дараагийн мөрөнд үргэлжилсэн бол (№ болон сэдэв хоосон) өмнөх сэдэвт нэгтгэнэ.
// * Дахин ажиллуулахад (улирал, багш, сэдвийн нэрээр) шинэчилнэ, давхардуулахгүй.
// * Хувийн мэдээллийг repo-д хадгалахгүй — файлыг ажиллах үед л уншина.
import { existsSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { loadConfig } from '../config.ts'
import { connect, migrate } from './connect.ts'

const file = process.argv[2]
if (!file || !existsSync(file)) {
  console.error('Хэрэглээ: npm run api:import:topics -- <diplom.xlsx>')
  process.exit(1)
}

const COLUMNS = {
  no: /^№$/,
  teacher: /багшийн нэр/i,
  type: /төслийн төрөл/i,
  title: /^дипломын сэдэв$/i,
  students: /сонгосон оюутан/i,
  note: /^тайлбар$/i,
  problem: /асуудал/i,
  objective: /зорилго/i,
  result: /хүлээгдэж буй үр дүн/i,
  direction: /чиглэл/i,
} as const
type Key = keyof typeof COLUMNS

const TYPES: Record<string, string> = {
  'бүтээгдэхүүн хөгжүүлэлт': 'development',
  'системийн шинжилгээ ба зохиомж': 'analysis_design',
  'судалгааны ажил': 'research',
  'инновацийн судалгаа': 'innovation',
}

const clean = (v: unknown): string => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object' && 'richText' in (v as object)) return (v as { richText: { text: string }[] }).richText.map((r) => r.text).join('').trim()
  if (typeof v === 'object' && 'text' in (v as object)) return String((v as { text: string }).text).trim()
  return String(v).replace(/\s+\n/g, '\n').trim()
}
// Утга агуулаагүй тэмдэгт (жишээ нь «`») — хоосон гэж үзнэ
const meaningful = (s: string) => (/[\p{L}\p{N}]/u.test(s) ? s : '')
const normName = (s: string) => s.replace(/\s+/g, '').toLowerCase()

const wb = new ExcelJS.Workbook()
await wb.xlsx.readFile(file)
const ws = wb.worksheets[0]
const header = ws.getRow(1)
const col: Partial<Record<Key, number>> = {}
header.eachCell((cell, n) => {
  const h = clean(cell.value)
  for (const [k, re] of Object.entries(COLUMNS) as [Key, RegExp][]) if (!col[k] && re.test(h)) col[k] = n
})
for (const k of ['teacher', 'type', 'title'] as Key[]) {
  if (!col[k]) {
    console.error(`«${k}» багана олдсонгүй. Толгой мөрийг шалгана уу.`)
    process.exit(1)
  }
}

interface Row {
  line: number
  teacher: string
  type: string
  title: string
  students: string
  note: string
  problem: string
  objective: string
  result: string
  direction: string
}
const rows: Row[] = []
ws.eachRow((r, line) => {
  if (line === 1) return
  const get = (k: Key) => (col[k] ? meaningful(clean(r.getCell(col[k]!).value)) : '')
  const rec: Row = {
    line,
    teacher: get('teacher'),
    type: get('type'),
    title: get('title'),
    students: get('students'),
    note: get('note'),
    problem: get('problem'),
    objective: get('objective'),
    result: get('result'),
    direction: get('direction'),
  }
  const prev = rows[rows.length - 1]
  // Өмнөх мөрийн нүдний үргэлжлэл: сэдэв, багш хоосон, эсвэл нэгтгэсэн (merged) нүднээс ижил утга давтагдсан
  const continuation = prev && ((!rec.title && !rec.teacher) || (rec.title === prev.title && rec.teacher === prev.teacher))
  if (continuation) {
    for (const k of ['students', 'note', 'problem', 'objective', 'result', 'direction'] as const) {
      if (rec[k] && !prev[k].split('\n').includes(rec[k])) prev[k] = prev[k] ? `${prev[k]}\n${rec[k]}` : rec[k]
    }
    return
  }
  if (rec.title) rows.push(rec)
})

const config = loadConfig()
const db = await connect(config)
await migrate(db)

const report = await db.tx({ userId: null, role: 'secretary' }, async (q) => {
  const year = (await q.query<{ id: number; name: string }>(`select id, name from academic_years where is_active limit 1`)).rows[0]
  if (!year) throw new Error('Идэвхтэй хичээлийн жил алга.')
  const teachers = (await q.query<{ id: number; full_name: string }>(`select id, full_name from users where role in ('advisor', 'head') and is_active`)).rows
  const byName = new Map(teachers.map((t) => [normName(t.full_name), t.id]))
  let created = 0
  let updated = 0
  const skipped: string[] = []
  for (const r of rows) {
    const teacherId = byName.get(normName(r.teacher))
    const type = TYPES[r.type.trim().toLowerCase().replace(/\s+/g, ' ')]
    if (!teacherId) {
      skipped.push(`${r.line}-р мөр: «${r.teacher}» багш системд олдсонгүй`)
      continue
    }
    if (!type) {
      skipped.push(`${r.line}-р мөр: «${r.type}» төрөл танигдсангүй`)
      continue
    }
    const students = r.students
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ')
    const status = students ? 'taken' : 'proposed'
    const existing = await q.query<{ id: number }>(`select id from topics where academic_year_id = $1 and proposed_by = $2 and title = $3`, [year.id, teacherId, r.title])
    const values = [type, r.problem, r.objective, r.result, r.direction, students, r.note, status]
    if (existing.rows[0]) {
      await q.query(
        `update topics set thesis_type = $2, problem = $3, objective = $4, expected_result = $5, direction = $6,
                selected_students = $7, note = $8, status = $9::topic_status, staff_only = true
          where id = $1 and not exists (select 1 from projects p where p.topic_id = topics.id)`,
        [existing.rows[0].id, ...values],
      )
      updated++
    } else {
      await q.query(
        `insert into topics (academic_year_id, proposed_by, title, thesis_type, problem, objective, expected_result, direction,
                             selected_students, note, status, staff_only)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::topic_status, true)`,
        [year.id, teacherId, r.title, ...values],
      )
      created++
    }
  }
  return { year: year.name, created, updated, skipped, taken: rows.filter((r) => r.students).length }
})

console.log(`${report.year}: ${report.created} сэдэв нэмэгдэж, ${report.updated} шинэчлэгдлээ (оюутан сонгосон: ${report.taken}). Бүгд зөвхөн багш нарт харагдана.`)
for (const s of report.skipped) console.log(`  ! ${s}`)
await db.close()
