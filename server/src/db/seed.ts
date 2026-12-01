// Demo өгөгдөл: хэрэглэгчид (5 эрх), идэвхтэй улирал, үзлэг, шалгуур, комисс, жишээ сэдэв ба төсөл.
// Бүх нэр, сэдэв зохиомол; тэнхимийн бодит файлын хувийн мэдээллийг ашиглахгүй.
// Шалгуурын бүтэц (үзлэг бүр 4 × 2.5 оноо) нь тэнхимийн «Системийн хөгжүүлэлт» төрлийн үнэлгээний хүснэгтээс.
// Ажиллуулах: npm run api:seed (дахин ажиллуулахад давхардуулахгүй)
import { loadConfig } from '../config.ts'
import { hashPassword } from '../auth/tokens.ts'
import { connect, migrate } from './connect.ts'
import type { Queryable, Role } from './index.ts'

const password = process.env.SEED_DEMO_PASSWORD ?? ''
if (password.length < 8) {
  console.error('SEED_DEMO_PASSWORD орчны хувьсагчийг (8+ тэмдэгт) .env файлд тохируулна уу.')
  process.exit(1)
}

const config = loadConfig()
const db = await connect(config)
await migrate(db)
const hash = await hashPassword(password, config.bcryptCost)

const users: { email: string; name: string; role: Role; code?: string; position?: string }[] = [
  { email: 'secretary@example.com', name: 'Б. Энхтуяа', role: 'secretary', position: 'Дипломын нарийн бичиг' },
  { email: 'head@example.com', name: 'Н. Сарангэрэл', role: 'head', position: 'Тэнхимийн эрхлэгч' },
  { email: 'advisor1@example.com', name: 'Д. Болдбаатар', role: 'advisor', position: 'Дэд профессор' },
  { email: 'advisor2@example.com', name: 'Г. Сарантуяа', role: 'advisor', position: 'Ахлах багш' },
  { email: 'advisor3@example.com', name: 'Л. Ганзориг', role: 'advisor', position: 'Багш' },
  { email: 'reviewer@example.com', name: 'Ц. Мөнхжаргал', role: 'reviewer', position: 'МТ-ийн мэргэжилтэн' },
  { email: 'student1@example.com', name: 'Т. Ану', role: 'student', code: 'B21FA9001' },
  { email: 'student2@example.com', name: 'Э. Тэмүүлэн', role: 'student', code: 'B21FA9002' },
  { email: 'student3@example.com', name: 'О. Номин', role: 'student', code: 'B21FA9003' },
]

type MilestoneSeed = { code: string; name: string; order: number; max: number; start: string; due: string; instructions: string }
const MILESTONES: MilestoneSeed[] = [
  {
    code: 'insp1', name: 'I үзлэг', order: 1, max: 10, start: '2026-10-20', due: '2026-11-07',
    instructions:
      'Судалгааны объектыг тодорхойлж, системийн урьдчилсан судалгаа, ТЭЗҮ-ийн үндэслэл, байгууллагын шинжилгээ хийсэн бүлгүүдээ нэг файлаар (PDF эсвэл DOCX) илгээнэ. Илтгэлийн слайдыг тусад нь хавсаргаж болно.',
  },
  {
    code: 'insp2', name: 'II үзлэг', order: 2, max: 10, start: '2026-11-10', due: '2026-11-28',
    instructions:
      'Мэдээллийн системийн шинжилгээ, Use Case ба Context диаграм, функциональ болон функциональ бус шаардлагыг багтаасан баримт бичгээ илгээнэ.',
  },
  {
    code: 'insp3', name: 'III үзлэг', order: 3, max: 10, start: '2026-12-01', due: '2026-12-08',
    instructions:
      'Өгөгдлийн сангийн загвар, UX/UI ба heuristic үнэлгээ, үндсэн үйл ажиллагаа нь ажилладаг прототип, системийн зохиомжийн шинжилгээгээ илгээнэ.',
  },
  {
    code: 'pre_defense', name: 'Урьдчилсан хамгаалалт', order: 4, max: 20, start: '2026-12-15', due: '2026-12-26',
    instructions: 'Дипломын ажлын бүрэн эх болон илтгэлийн слайдаа илгээнэ. Комисс урьдчилсан хамгаалалтаар үнэлнэ.',
  },
  { code: 'review', name: 'Шүүмж', order: 5, max: 10, start: '2026-12-27', due: '2027-01-02', instructions: 'Шүүмжлэгч дипломын ажлыг уншиж, шүүмж бичнэ.' },
  {
    code: 'final_defense', name: 'Жинхэнэ хамгаалалт', order: 6, max: 40, start: '2027-01-03', due: '2027-01-05',
    instructions: 'Шүүмжийн дагуу засварласан эцсийн хувилбар болон илтгэлийн слайдаа илгээнэ.',
  },
]

// [milestone, name, max, description] — description нь AI шалгалтын шаардлага болно
const CRITERIA: [string, string, number, string][] = [
  ['insp1', 'Төслийн хамрах хүрээ ба асуудлын шинжилгээ', 2.5,
    'Судалгааны объект, тулгамдсан асуудал, төслийн зорилго, зорилт, хамрах хүрээг тодорхойлсон; асуудлыг баримт, тоо мэдээгээр үндэслэсэн.'],
  ['insp1', 'Байгууллагын шинжилгээ', 2.5,
    'Байгууллагын танилцуулга, бүтэц, одоогийн бизнес процесс (As-Is), SWOT шинжилгээ, мэдээллийн урсгалыг тодорхойлсон.'],
  ['insp1', 'Хэрэгжих боломжийн судалгаа', 2.5,
    'Техник, эдийн засаг, үйл ажиллагаа, хугацааны хэрэгжих боломжийн судалгаа (ТЭЗҮ), зардал ба үр ашгийн тооцоо, эрсдэлийг үнэлсэн.'],
  ['insp1', 'Ижил төстэй системийн судалгаа', 2.5,
    'Ижил төстэй хоёроос доошгүй систем, шийдлийг харьцуулж, давуу ба сул тал, өөрийн шийдлийн ялгаатай талыг тодорхойлсон.'],
  ['insp2', 'Системийн шинжилгээ', 2.5,
    'Одоогийн ба шинэ системийн бизнес процессыг (BPMN эсвэл үйл ажиллагааны диаграм) загварчилж, оролцогч талууд, хэрэглэгчийн эрхийг тодорхойлсон.'],
  ['insp2', 'Use Case, Context диаграм ба функциональ шаардлага', 2.5,
    'Context диаграм, Use Case диаграм, use case-ийн тодорхойлолт, дугаарласан функциональ шаардлагуудыг гаргасан.'],
  ['insp2', 'Функциональ бус шаардлага', 2.5,
    'Гүйцэтгэл, аюулгүй байдал, ашиглахад хялбар байдал, найдвартай байдлын хэмжигдэхүйц функциональ бус шаардлагыг тодорхойлсон.'],
  ['insp2', 'Бичиг баримт боловсруулалт', 2.5,
    'Эрдмийн ажлын бичилтийн стандартын дагуу бүтэц, зураг хүснэгтийн дугаарлалт, эх сурвалжийн ишлэл, ном зүй, хэл найруулга.'],
  ['insp3', 'Өгөгдлийн сангийн загвар', 2.5,
    'ER диаграм, хүснэгтийн бүтэц, анхдагч ба гадаад түлхүүр, хамаарал, өгөгдлийн толь, нормчлолыг гаргасан.'],
  ['insp3', 'UX/UI ба heuristic үнэлгээ', 2.5,
    'Дэлгэцийн загвар (wireframe, mockup), хэрэглэгчийн урсгал, Nielsen-ий heuristic үнэлгээ ба илэрсэн асуудлын засварыг хийсэн.'],
  ['insp3', 'Прототип (үндсэн үйл ажиллагаа бүрэн ажиллагаатай)', 2.5,
    'Үндсэн үйл ажиллагаа ажилладаг прототип, дэлгэцийн зураг, туршилтын үр дүнг харуулсан.'],
  ['insp3', 'Системийн зохиомжийн шинжилгээ', 2.5,
    'Системийн архитектур, компонент, класс, дарааллын диаграм, технологийн сонголтын үндэслэлийг тайлбарласан.'],
  // Хамгаалалтын шалгуур: анхны тохиргоо, тэнхим «Үзлэгийн тохиргоо» хэсгээс өөрчилнө
  ['pre_defense', 'Дипломын ажлын бүрэн байдал', 5, 'Оршил, онол, шинжилгээ, зохиомж, хэрэгжүүлэлт, дүгнэлтийн бүлгүүд бүрэн бичигдсэн.'],
  ['pre_defense', 'Хэрэгжүүлэлт ба туршилт', 5, 'Систем хэрэгжсэн байдал, туршилтын төлөвлөгөө ба үр дүн.'],
  ['pre_defense', 'Илтгэл, танилцуулга', 5, 'Илтгэлийн бүтэц, слайдын чанар, цаг баримталсан байдал.'],
  ['pre_defense', 'Асуултад хариулсан байдал', 5, 'Комиссын асуултад үндэслэлтэй, бүрэн хариулсан.'],
  ['final_defense', 'Дипломын ажлын агуулга ба чанар', 10, 'Судалгааны гүнзгий байдал, шинжилгээ, зохиомжийн чанар, стандартын дагуу бичигдсэн байдал.'],
  ['final_defense', 'Програм хангамжийн гүйцэтгэл', 10, 'Системийн ажиллагаа, демо, шаардлагыг хангасан байдал.'],
  ['final_defense', 'Илтгэл ба танилцуулга', 10, 'Илтгэлийн логик, ойлгомжтой байдал, слайдын чанар.'],
  ['final_defense', 'Асуултад хариулсан байдал', 10, 'Комисс, шүүмжлэгчийн асуулт, заалтад хариулсан байдал.'],
]

const TOPICS: { by: string; type: string; status: 'proposed' | 'open'; title: string; problem: string; objective: string; result: string; direction: string }[] = [
  {
    by: 'advisor1@example.com', type: 'development', status: 'open',
    title: 'Их сургуулийн номын сангийн захиалга, уншлагын бүртгэлийн систем',
    problem: 'Номын сангийн захиалга, буцаалтыг цаасан бүртгэлээр хөтөлдөг тул хоцролт, давхардал үүсдэг.',
    objective: 'Захиалга, буцаалт, торгуулийг автоматжуулсан веб систем хөгжүүлэх.',
    result: 'Ажиллагаатай веб систем, хэрэглэгчийн гарын авлага.',
    direction: 'Веб хөгжүүлэлт, өгөгдлийн сан',
  },
  {
    by: 'advisor2@example.com', type: 'development', status: 'open',
    title: 'Жижиг бизнесийн бараа материалын бүртгэлийн веб систем',
    problem: 'Жижиг дэлгүүрүүд бараа материалаа Excel-д бүртгэдэг тул үлдэгдэл зөрөх, тайлан гаргахад удаан байна.',
    objective: 'Орлого, зарлага, үлдэгдлийн бүртгэл, тайланг нэг системд нэгтгэх.',
    result: 'Бараа материалын бүртгэлийн веб систем, тайлангийн модуль.',
    direction: 'ERP, бизнесийн процесс',
  },
  {
    by: 'advisor1@example.com', type: 'research', status: 'open',
    title: 'Монголын банкуудын цахим үйлчилгээний хэрэглээний судалгаа',
    problem: 'Цахим банкны үйлчилгээг хэрэглэгчид хэрхэн хүлээн авч буйг тогтоосон судалгаа хомс.',
    objective: 'Технологи хүлээн авах загвараар (TAM) хэрэглээнд нөлөөлөх хүчин зүйлсийг тодорхойлох.',
    result: 'Судалгааны тайлан, санал зөвлөмж.',
    direction: 'Судалгаа, статистик шинжилгээ',
  },
  {
    by: 'advisor3@example.com', type: 'development', status: 'proposed',
    title: 'Эмнэлгийн цаг захиалгын мобайл аппликейшн',
    problem: 'Эмнэлгийн цаг захиалга утсаар явагддаг тул дараалал үүсч, цаг алдагддаг.',
    objective: 'Эмч, цагийн хуваарь, захиалгыг нэг аппликейшнд нэгтгэх.',
    result: 'Мобайл аппликейшн, админ хэсэг.',
    direction: 'Мобайл хөгжүүлэлт',
  },
]

async function id(q: Queryable, email: string) {
  return (await q.query<{ id: number }>(`select id from users where lower(email) = $1`, [email])).rows[0].id
}

await db.tx({ userId: null, role: 'secretary' }, async (q) => {
  for (const u of users) {
    await q.query(
      `insert into users (email, password_hash, full_name, role, student_code, position)
       values ($1, $2, $3, $4, $5, $6) on conflict do nothing`,
      [u.email, hash, u.name, u.role, u.code ?? null, u.position ?? null],
    )
  }
  const year = await q.query<{ id: number }>(
    `insert into academic_years (name, semester, start_date, end_date, is_active)
     values ('2026-2027', 1, '2026-09-01', '2027-01-31', true)
     on conflict (name, semester) do update set is_active = true returning id`,
  )
  const yearId = year.rows[0].id
  const msId: Record<string, number> = {}
  for (const m of MILESTONES) {
    const { rows } = await q.query<{ id: number }>(
      `insert into milestones (academic_year_id, code, name, sort_order, max_score, start_date, due_date, instructions)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (academic_year_id, code) do update
         set instructions = case when milestones.instructions = '' then excluded.instructions else milestones.instructions end,
             start_date = coalesce(milestones.start_date, excluded.start_date)
       returning id`,
      [yearId, m.code, m.name, m.order, m.max, m.start, m.due, m.instructions],
    )
    msId[m.code] = rows[0].id
  }
  for (const [code, name, max, description] of CRITERIA) {
    const exists = await q.query(`select 1 from criteria where milestone_id = $1 and thesis_type = 'development' and name = $2`, [msId[code], name])
    if (exists.rows.length) continue
    await q.query(
      `insert into criteria (milestone_id, thesis_type, name, description, max_score, sort_order)
       values ($1, 'development', $2, $3, $4, (select coalesce(max(sort_order), 0) + 1 from criteria where milestone_id = $1 and thesis_type = 'development'))`,
      [msId[code], name, description, max],
    )
  }
  const committee = ['head@example.com', 'advisor1@example.com', 'advisor2@example.com', 'advisor3@example.com']
  for (const code of ['insp1', 'insp2', 'insp3', 'pre_defense', 'final_defense']) {
    for (const [i, email] of committee.entries()) {
      await q.query(`insert into committee_members (milestone_id, user_id, role) values ($1, $2, $3) on conflict do nothing`, [
        msId[code],
        await id(q, email),
        i === 0 ? 'chair' : 'member',
      ])
    }
  }
  for (const t of TOPICS) {
    const exists = await q.query(`select 1 from topics where academic_year_id = $1 and title = $2`, [yearId, t.title])
    if (exists.rows.length) continue
    await q.query(
      `insert into topics (academic_year_id, thesis_type, title, problem, objective, expected_result, direction, proposed_by, status, published_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::topic_status, case when $9::text = 'open' then now() end)`,
      [yearId, t.type, t.title, t.problem, t.objective, t.result, t.direction, await id(q, t.by), t.status],
    )
  }
  // Хэлэлцүүлгийн жишээ сэтгэгдэл
  const draft = await q.query<{ id: number }>(`select id from topics where title = $1`, [TOPICS[3].title])
  const hasComment = await q.query(`select 1 from topic_comments where topic_id = $1`, [draft.rows[0].id])
  if (!hasComment.rows.length) {
    await q.query(`insert into topic_comments (topic_id, author_id, body) values ($1, $2, $3)`, [
      draft.rows[0].id,
      await id(q, 'head@example.com'),
      'Хамрах хүрээг нэг эмнэлгээр хязгаарлаж, төлбөрийн модулийг дараагийн шатанд үлдээвэл нэг оюутан хийх боломжтой болно.',
    ])
  }
  // student1: батлагдсан төсөл (номын сангийн систем), удирдагч advisor1
  const s1 = await id(q, 'student1@example.com')
  const hasProject = await q.query(`select 1 from project_members where student_id = $1 and academic_year_id = $2`, [s1, yearId])
  if (!hasProject.rows.length) {
    const topic = await q.query<{ id: number }>(`select id from topics where title = $1`, [TOPICS[0].title])
    const p = await q.query<{ id: number }>(`insert into projects (topic_id, academic_year_id, status) values ($1, $2, 'submitted') returning id`, [
      topic.rows[0].id,
      yearId,
    ])
    await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1, $2, $3, true)`, [p.rows[0].id, yearId, s1])
    const head = await id(q, 'head@example.com')
    await q.query(`select decide_project($1, 'approved', null, $2)`, [p.rows[0].id, head])
    await q.query(`update projects set advisor_id = $2 where id = $1`, [p.rows[0].id, await id(q, 'advisor1@example.com')])
  }
  for (const email of ['student1@example.com', 'student2@example.com']) {
    await q.query(
      `insert into registrations (academic_year_id, student_id, phone, thesis_type, interests, skills)
       values ($1, $2, '99000000', 'development', 'Веб хөгжүүлэлт', 'React, PostgreSQL') on conflict do nothing`,
      [yearId, await id(q, email)],
    )
  }
})

console.log(`Demo өгөгдөл бэлэн: ${users.length} хэрэглэгч, ${MILESTONES.length} үзлэг, ${CRITERIA.length} шалгуур, ${TOPICS.length} сэдэв. Нууц үг: SEED_DEMO_PASSWORD.`)
await db.close()
