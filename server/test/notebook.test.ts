// Үнэлгээний тэмдэглэлийн дэвтэр ба тэнхимийн загварын Excel тайлан
// Ажиллуулах: npm run test:api
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import ExcelJS from 'exceljs'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database, type Role } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { hashPassword } from '../src/auth/tokens.ts'

const PASS = 'TestPass-2026'
let db: Database
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}
const tokens: Record<string, string> = {}
const P: Record<string, number> = {}
let insp = 0
let crit: number[] = []
const as = (key: string) => ({ Authorization: `Bearer ${tokens[key]}` })
const sys = { userId: null, role: 'secretary' as const }

before(async () => {
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', AI_ENGINE: 'heuristic' })
  db = await createPgliteDatabase()
  await migrate(db)
  const hash = await hashPassword(PASS, 4)
  for (const [k, r, c, name] of [
    ['sec', 'secretary', null, 'Б.Нарийн'],
    ['adv', 'advisor', null, 'Д.Хулан'],
    ['comm', 'advisor', null, 'Н.Саранчимэг'],
    ['stu', 'student', 'B23FA0101', 'Г.Анар'],
    ['stu2', 'student', 'B23FA0102', 'Б.Сувд'],
  ] as [string, Role, string | null, string][]) {
    const { rows } = await db.tx(ANONYMOUS, (q) =>
      q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ($1,$2,$3,$4,$5) returning id`, [`${k}@test.mn`, hash, name, r, c]),
    )
    ids[k] = rows[0].id
  }
  await db.tx(sys, async (q) => {
    const year = (await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',true) returning id`)).rows[0].id
    insp = (await q.query<{ id: number }>(
      `insert into milestones (academic_year_id, code, name, sort_order, max_score, start_date, due_date) values ($1,'final_defense','Эцсийн хамгаалалт',5,40,'2027-01-01','2027-01-10') returning id`,
      [year],
    )).rows[0].id
    await q.query(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [insp, ids.comm])
    for (const [i, name] of ['Шаардлагын шинжилгээ', 'Илтгэл'].entries()) {
      const c = (await q.query<{ id: number }>(`insert into criteria (milestone_id, thesis_type, name, max_score, sort_order) values ($1,'development',$2,10,$3) returning id`, [insp, name, i + 1])).rows[0].id
      crit.push(c)
      for (const [label, lo, hi] of [['Маш сайн', 9, 10], ['Сайн', 7, 8], ['Дунд', 5, 6], ['Хангалтгүй', 0, 4]] as const)
        await q.query(`insert into rubric_levels (criterion_id, label, min_score, max_score, description) values ($1,$2,$3,$4,$5)`, [c, label, lo, hi, `${name}: ${label}`])
    }
    const mk = async (title: string, student: number) => {
      const t = await q.query<{ id: number }>(`insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values ($1,'development',$2,$3,'open') returning id`, [year, title, ids.adv])
      const p = (await q.query<{ id: number }>(`insert into projects (topic_id, academic_year_id, status) values ($1,$2,'submitted') returning id`, [t.rows[0].id, year])).rows[0].id
      await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1,$2,$3,true)`, [p, year, student])
      await q.query(`select decide_project($1,'approved',null,$2)`, [p, ids.sec])
      return p
    }
    P.a = await mk('Номын сангийн систем', ids.stu)
    P.b = await mk('Эмнэлгийн цаг захиалга', ids.stu2)
    await q.query(`update projects set advisor_id = $1 where id = $2`, [ids.adv, P.a])
    // 11:00–11:15, дараа нь 13:00–13:15 (Улаанбаатарын цагаар) — дунд нь завсарлага
    await q.query(`insert into schedule_slots (milestone_id, project_id, starts_at, ends_at) values ($1,$2,'2027-01-05T03:00:00Z','2027-01-05T03:15:00Z')`, [insp, P.a])
    await q.query(`insert into schedule_slots (milestone_id, project_id, starts_at, ends_at) values ($1,$2,'2027-01-05T05:00:00Z','2027-01-05T05:15:00Z')`, [insp, P.b])
  })
  app = createApp({ db, config })
  for (const k of Object.keys(ids)) {
    const res = await request(app).post('/api/auth/login').send({ email: `${k}@test.mn`, password: PASS })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    tokens[k] = res.body.token
  }
})
after(async () => {
  await db.close()
})

const evaluate = (who: string, project: number, scores: number[], feedback: string, submit = true, comment = '') =>
  request(app)
    .put(`/api/projects/${project}/milestones/${insp}/evaluation`)
    .set(as(who))
    .send({ feedback, submit, scores: scores.map((score, i) => ({ criterion_id: crit[i], score, comment: i === 0 ? comment : '' })) })

test('дэвтэр: багш зөвхөн өөрийн үнэлэх төслүүдийг хуваарийн дарааллаар харна', async () => {
  const adv = await request(app).get(`/api/milestones/${insp}/notebook`).set(as('adv')).expect(200)
  assert.deepEqual(adv.body.projects.map((p: { project_id: number }) => p.project_id), [P.a])
  assert.equal(adv.body.can_report, false)
  const comm = await request(app).get(`/api/milestones/${insp}/notebook`).set(as('comm')).expect(200)
  assert.deepEqual(comm.body.projects.map((p: { time: string }) => p.time), ['11:00-11:15', '13:00-13:15'])
  assert.equal(comm.body.can_report, true)
  assert.equal(comm.body.criteria.length, 2)
  assert.equal(comm.body.criteria[0].levels.length, 4)
  await request(app).get(`/api/milestones/${insp}/notebook`).set(as('stu')).expect(403)
})

test('дэвтэр: ноорог хадгалагдаж, дараа нь буцаж ачаална', async () => {
  await evaluate('comm', P.a, [8], 'Шаардлага сайн', false, 'Use case дутуу').expect(204)
  const r = await request(app).get(`/api/milestones/${insp}/notebook`).set(as('comm')).expect(200)
  const e = r.body.projects[0].evaluation
  assert.equal(e.status, 'draft')
  assert.equal(e.feedback, 'Шаардлага сайн')
  assert.deepEqual(e.scores, [{ criterion_id: crit[0], score: 8, comment: 'Use case дутуу' }])
})

test('тайлан: эрхгүй багшид 403, нарийн бичигт тэнхимийн загвараар', async () => {
  await evaluate('comm', P.a, [8, 9], 'Шаардлага сайн', true, 'Use case дутуу').expect(204)
  await evaluate('comm', P.b, [6, 7], 'Илтгэл сул').expect(204)
  await evaluate('adv', P.a, [10, 10], 'Маш сайн').expect(204)
  await request(app).get(`/api/milestones/${insp}/report.xlsx`).set(as('adv')).expect(403)

  const res = await request(app).get(`/api/milestones/${insp}/report.xlsx`).set(as('sec')).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = []
    r.on('data', (c: Buffer) => chunks.push(c))
    r.on('end', () => cb(null, Buffer.concat(chunks)))
  })
  assert.equal(res.status, 200)
  assert.match(res.headers['content-disposition'], /filename\*=UTF-8''/)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(res.body)
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Хулан', 'Саранчимэг', 'Санал зөвлөмж', 'Нэгтгэсэн дүн'])

  // Багшийн рубрик хуудас: оюутан бүр багана, «Нийт дүн» томьёо
  const sar = wb.getWorksheet('Саранчимэг')!
  assert.ok(String(sar.getCell('B1').value).length > 3)
  assert.equal(sar.getCell('G3').value, 'B23FA0101 Г.Анар')
  assert.equal(sar.getCell('G4').value, 8)
  assert.equal(sar.getCell('G4').note, 'Use case дутуу')
  assert.equal(sar.getCell('A6').value, 'Нийт дүн')
  assert.equal((sar.getCell('G6').value as ExcelJS.CellFormulaValue).result, 17)

  // Нэгтгэсэн дүн: завсарлага мөр, багш бүрийн нийт, оноогоор = 40 × дундаж / 20
  const sum = wb.getWorksheet('Нэгтгэсэн дүн')!
  const rows = [3, 4, 5].map((n) => sum.getRow(n).values as unknown[])
  assert.equal(rows[0][7], '11:00-11:15')
  assert.equal(rows[1][1], 'Завсарлага')
  assert.equal(rows[1][7], '11:15-13:00')
  const total = (v: unknown) => (v as ExcelJS.CellFormulaValue).result
  assert.equal(total(rows[0][8]), 20) // Хулан
  assert.equal(total(rows[0][9]), 17) // Саранчимэг
  assert.equal(total(rows[0][10]), 37)
  assert.equal(total(rows[0][11]), 37) // 40 × 18.5 / 20
  assert.notEqual(typeof total(rows[2][8]), 'number') // Хулан Б төслийг үнэлээгүй: хоосон
  assert.equal(total(rows[2][11]), 26) // 40 × 13 / 20
  assert.match(String((sum.getCell('K3').value as ExcelJS.CellFormulaValue).formula), /AVERAGE\(H3:I3\)/)

  // Санал зөвлөмж: дүгнэлт ба шалгуурын тайлбар
  const fb = wb.getWorksheet('Санал зөвлөмж')!
  assert.equal(fb.getCell('H2').value, 'Шаардлага сайн\n• Шаардлагын шинжилгээ: Use case дутуу')
})

test('тайлангийн дүн системийн үе шатны онооотой таарна', async () => {
  const { rows } = await db.tx(ANONYMOUS, (q) => q.query<{ project_id: number; points: string }>(`select project_id, points from v_milestone_scores where milestone_id = $1 order by project_id`, [insp]))
  assert.deepEqual(rows.map((r) => Number(r.points)), [37, 26])
})
