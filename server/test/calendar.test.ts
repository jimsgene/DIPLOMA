// Хуанли: автомат үйл явдал (үзлэгийн хугацаа, хуваарь, шүүмж, төлөвлөгөө) ба хэрэглэгчийн нэмсэн үйл явдал
// Ажиллуулах: npm run test:api
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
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
let projectId = 0
let otherProjectId = 0
const as = (key: string) => ({ Authorization: `Bearer ${tokens[key]}` })
const sys = { userId: null, role: 'secretary' as const }
const RANGE = '?from=2026-12-01&to=2026-12-31'

interface Ev { id: string; kind: string; category: string; title: string; event_id?: number; can_edit?: boolean; done?: boolean }
async function events(key: string, range = RANGE): Promise<Ev[]> {
  const res = await request(app).get(`/api/calendar${range}`).set(as(key))
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body.events
}

before(async () => {
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', AI_ENGINE: 'heuristic' })
  db = await createPgliteDatabase()
  await migrate(db)
  const hash = await hashPassword(PASS, 4)
  for (const [k, r, c] of [
    ['sec', 'secretary', null], ['adv', 'advisor', null], ['adv2', 'advisor', null], ['comm', 'advisor', null], ['rev', 'reviewer', null],
    ['stu', 'student', 'B23FA0101'], ['stu2', 'student', 'B23FA0102'],
  ] as [string, Role, string | null][]) {
    const { rows } = await db.tx(ANONYMOUS, (q) =>
      q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ($1,$2,$3,$4,$5) returning id`, [`${k}@test.mn`, hash, `Тест ${k}`, r, c]),
    )
    ids[k] = rows[0].id
  }
  await db.tx(sys, async (q) => {
    const year = (await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',true) returning id`)).rows[0].id
    const insp = (await q.query<{ id: number }>(
      `insert into milestones (academic_year_id, code, name, sort_order, max_score, start_date, due_date) values ($1,'insp2','II үзлэг',2,10,'2026-12-01','2026-12-08') returning id`, [year],
    )).rows[0].id
    await q.query(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [insp, ids.comm])
    const mk = async (title: string, student: number, advisor: number) => {
      const t = await q.query<{ id: number }>(`insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values ($1,'development',$2,$3,'open') returning id`, [year, title, advisor])
      const p = (await q.query<{ id: number }>(`insert into projects (topic_id, academic_year_id, status) values ($1,$2,'submitted') returning id`, [t.rows[0].id, year])).rows[0].id
      await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1,$2,$3,true)`, [p, year, student])
      await q.query(`select decide_project($1,'approved',null,$2)`, [p, ids.sec])
      await q.query(`update projects set advisor_id = $2 where id = $1`, [p, advisor])
      return p
    }
    projectId = await mk('Номын сангийн захиалгын систем', ids.stu, ids.adv)
    otherProjectId = await mk('Эмнэлгийн цаг захиалгын систем', ids.stu2, ids.adv2)
    await q.query(`insert into schedule_slots (milestone_id, project_id, starts_at, ends_at, room) values ($1,$2,'2026-12-16T03:00:00Z','2026-12-16T03:20:00Z','A-301')`, [insp, projectId])
    await q.query(`insert into reviews (project_id, reviewer_id, due_date) values ($1,$2,'2026-12-20')`, [projectId, ids.rev])
    await q.query(`insert into project_plans (project_id, items, status) values ($1,$2,'approved')`, [
      projectId, JSON.stringify([{ title: 'Прототип бэлдэх', due: '2026-12-10', done: true }, { title: 'Тест хийх', due: '2027-01-05' }]),
    ])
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

describe('Автомат үйл явдал', () => {
  test('үзлэгийн эхлэх, дуусах огноо бүх хүнд харагдана', async () => {
    for (const k of ['stu', 'adv2', 'rev']) {
      const ev = await events(k)
      assert.ok(ev.some((e) => e.kind === 'milestone_open' && e.title === 'II үзлэг эхэлнэ'), k)
      assert.ok(ev.some((e) => e.kind === 'milestone_due' && e.title === 'II үзлэгийн эцсийн хугацаа'), k)
    }
  })
  test('хуваарь: удирдагч, оюутан, комиссын гишүүн, нарийн бичигт харагдаж, бусад багшид харагдахгүй', async () => {
    for (const k of ['adv', 'stu', 'comm', 'sec']) assert.ok((await events(k)).some((e) => e.kind === 'slot'), k)
    assert.ok(!(await events('adv2')).some((e) => e.kind === 'slot'))
    assert.ok(!(await events('stu2')).some((e) => e.kind === 'slot'))
  })
  test('шүүмжийн хугацаа шүүмжлэгч ба нарийн бичигт, оюутанд биш', async () => {
    assert.ok((await events('rev')).some((e) => e.kind === 'review' && e.title === 'Шүүмж бичих хугацаа'))
    assert.ok((await events('sec')).some((e) => e.kind === 'review'))
    assert.ok(!(await events('stu')).some((e) => e.kind === 'review'))
    assert.ok(!(await events('adv2')).some((e) => e.kind === 'review'))
  })
  test('төлөвлөгөөний ажил оюутан, удирдагчид; хугацааны хүрээгээр шүүгдэнэ', async () => {
    const stu = (await events('stu')).filter((e) => e.kind === 'plan')
    assert.deepEqual(stu.map((e) => [e.title, e.done]), [['Прототип бэлдэх', true]])
    assert.equal((await events('adv')).filter((e) => e.kind === 'plan').length, 1)
    assert.equal((await events('adv2')).filter((e) => e.kind === 'plan').length, 0)
    const jan = (await events('stu', '?from=2027-01-01&to=2027-01-31')).filter((e) => e.kind === 'plan')
    assert.deepEqual(jan.map((e) => e.title), ['Тест хийх'])
  })
  test('хүрээ буруу бол 400', async () => {
    assert.equal((await request(app).get('/api/calendar?from=2026-12-31&to=2026-12-01').set(as('stu'))).status, 400)
    assert.equal((await request(app).get('/api/calendar?from=2026-01-01&to=2026-12-31').set(as('stu'))).status, 400)
    assert.equal((await request(app).get('/api/calendar').set(as('stu'))).status, 400)
  })
})

describe('Хэрэглэгчийн нэмсэн үйл явдал', () => {
  const base = { starts_at: '2026-12-11T06:00:00.000Z', ends_at: '2026-12-11T07:00:00.000Z', all_day: false }

  test('хувийн үйл явдал зөвхөн өөрт харагдана', async () => {
    const res = await request(app).post('/api/calendar/events').set(as('adv2')).send({ ...base, title: 'Лекц бэлдэх', audience: 'personal' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const mine = (await events('adv2')).find((e) => e.event_id === res.body.id)
    assert.equal(mine?.category, 'personal')
    assert.equal(mine?.can_edit, true)
    assert.ok(!(await events('sec')).some((e) => e.event_id === res.body.id), 'нарийн бичигт ч харагдахгүй')
    assert.equal((await request(app).delete(`/api/calendar/events/${res.body.id}`).set(as('sec'))).status, 404)
  })

  test('удирдагч өөрийн төсөлд уулзалт нэмж, оюутанд мэдэгдэл очно', async () => {
    const res = await request(app).post('/api/calendar/events').set(as('adv')).send({ ...base, title: 'Удирдагчтай уулзалт', audience: 'project', project_id: projectId, location: 'A-205' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const stu = (await events('stu')).find((e) => e.event_id === res.body.id)
    assert.equal(stu?.category, 'project')
    assert.equal(stu?.can_edit, false)
    assert.ok(!(await events('stu2')).some((e) => e.event_id === res.body.id))
    const n = await request(app).get('/api/notifications').set(as('stu'))
    assert.ok(JSON.stringify(n.body).includes('Удирдагчтай уулзалт'))
    // Оюутан засахгүй
    assert.equal((await request(app).delete(`/api/calendar/events/${res.body.id}`).set(as('stu'))).status, 403)
  })

  test('өөр багшийн төсөлд нэмэхгүй, оюутан нийтийн үйл явдал нэмэхгүй', async () => {
    const other = await request(app).post('/api/calendar/events').set(as('adv')).send({ ...base, title: 'Уулзалт', audience: 'project', project_id: otherProjectId })
    assert.equal(other.status, 403)
    const stuAll = await request(app).post('/api/calendar/events').set(as('stu')).send({ ...base, title: 'Бүгдэд', audience: 'all' })
    assert.equal(stuAll.status, 403)
    const advStaff = await request(app).post('/api/calendar/events').set(as('adv')).send({ ...base, title: 'Багш нарт', audience: 'staff' })
    assert.equal(advStaff.status, 403)
  })

  test('нарийн бичиг багш нарт зориулсан хурал нэмнэ: оюутанд харагдахгүй', async () => {
    const res = await request(app).post('/api/calendar/events').set(as('sec')).send({ title: 'Тэнхимийн хурал', audience: 'staff', starts_at: '2026-12-18T00:00:00.000Z', all_day: true })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.ok((await events('adv2')).some((e) => e.event_id === res.body.id && e.category === 'department'))
    assert.ok(!(await events('stu')).some((e) => e.event_id === res.body.id))
    assert.ok(!(await events('rev')).some((e) => e.event_id === res.body.id))
  })

  test('засах, устгах; буруу цаг 400', async () => {
    const res = await request(app).post('/api/calendar/events').set(as('stu')).send({ ...base, title: 'Номын сан', audience: 'personal' })
    const put = await request(app).put(`/api/calendar/events/${res.body.id}`).set(as('stu')).send({ ...base, title: 'Номын сан очих', audience: 'personal' })
    assert.equal(put.status, 204)
    assert.ok((await events('stu')).some((e) => e.title === 'Номын сан очих'))
    const bad = await request(app).put(`/api/calendar/events/${res.body.id}`).set(as('stu')).send({ ...base, ends_at: '2026-12-10T00:00:00.000Z', title: 'x y', audience: 'personal' })
    assert.equal(bad.status, 400)
    assert.equal((await request(app).delete(`/api/calendar/events/${res.body.id}`).set(as('stu'))).status, 204)
    assert.ok(!(await events('stu')).some((e) => e.event_id === res.body.id))
  })
})
