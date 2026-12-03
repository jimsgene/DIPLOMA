// Байгууллагад илгээх сэдвийн сангийн холбоос: үүсгэх, нийтийн харах, санал болгох, хүчингүй болгох
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { hashPassword, signToken } from '../src/auth/tokens.ts'

let db: Database
let app: ReturnType<typeof createApp>
let head = ''
let advisor = ''
let link = ''

before(async () => {
  db = await createPgliteDatabase()
  await migrate(db)
  const hash = await hashPassword('x-unused-123', 4)
  const ids = await db.tx(ANONYMOUS, async (q) => {
    await q.query(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-06-30',true)`)
    const h = await q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role) values ('h@ufe.edu.mn',$1,'Эрхлэгч','head') returning id`, [hash])
    const a = await q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role) values ('a@ufe.edu.mn',$1,'Багш','advisor') returning id`, [hash])
    await q.query(
      `insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values
        ((select id from academic_years where is_active), 'development', 'Нээлттэй сэдэв нэг', $1, 'open'),
        ((select id from academic_years where is_active), 'development', 'Хэлэлцүүлэгт байгаа сэдэв', $1, 'proposed')`,
      [a.rows[0].id],
    )
    await q.query(
      `insert into topics (academic_year_id, thesis_type, title, proposed_by, status, staff_only) values ((select id from academic_years where is_active), 'development', 'Багш нарт зориулсан', $1, 'open', true)`,
      [a.rows[0].id],
    )
    return [h.rows[0].id, a.rows[0].id]
  })
  const c = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4' })
  head = signToken(c.jwtSecret, '1h', ids[0], 'head')
  advisor = signToken(c.jwtSecret, '1h', ids[1], 'advisor')
  app = createApp({ db, config: c, microsoft: null, mailer: null })
})
after(() => db.close())

test('зөвхөн эрхлэгч/нарийн бичиг холбоос үүсгэнэ', async () => {
  await request(app).post('/api/topics-org-link').set('Authorization', `Bearer ${advisor}`).expect(403)
  const r = await request(app).post('/api/topics-org-link').set('Authorization', `Bearer ${head}`).expect(201)
  link = r.body.token
  assert.ok(link.length >= 20)
  const g = await request(app).get('/api/topics-org-link').set('Authorization', `Bearer ${head}`).expect(200)
  assert.equal(g.body.token, link)
})

test('байгууллага нэвтрэлтгүй зөвхөн нээлттэй, нийтийн сэдвийг харна', async () => {
  const r = await request(app).get(`/api/public/org/${link}`).expect(200)
  assert.deepEqual(r.body.topics.map((t: { title: string }) => t.title), ['Нээлттэй сэдэв нэг'])
  assert.ok(r.body.thesis_types.length > 0)
  assert.equal(r.body.topics[0].proposed_by, undefined)
})

test('санал «Хэлэлцүүлэгт» орж, холбоо барих мэдээлэл зөвхөн багш нарт', async () => {
  await request(app).post(`/api/public/org/${link}/topics`).send({ organization: 'Х', title: 'abc' }).expect(400)
  await request(app)
    .post(`/api/public/org/${link}/topics`)
    .send({ organization: 'Голомт банк', contact_name: 'Б.Болд', contact_email: 'bold@example.mn', thesis_type: 'development', title: 'Зээлийн эрсдэлийн дашборд' })
    .expect(201)
  const t = await request(app).get('/api/topics').set('Authorization', `Bearer ${advisor}`).expect(200)
  const p = t.body.topics.find((x: { title: string }) => x.title === 'Зээлийн эрсдэлийн дашборд')
  assert.equal(p.status, 'proposed')
  assert.equal(p.organization, 'Голомт банк')
  assert.match(p.org_contact, /bold@example\.mn/)
})

test('шинэ холбоос үүсгэхэд хуучин нь хүчингүй; устгаж болно', async () => {
  const r = await request(app).post('/api/topics-org-link').set('Authorization', `Bearer ${head}`).expect(201)
  await request(app).get(`/api/public/org/${link}`).expect(404)
  await request(app).get(`/api/public/org/${r.body.token}`).expect(200)
  await request(app).delete('/api/topics-org-link').set('Authorization', `Bearer ${head}`).expect(204)
  await request(app).get(`/api/public/org/${r.body.token}`).expect(404)
})
