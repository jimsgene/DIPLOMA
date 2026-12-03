// Оюутны өөрийн бүртгэл ба анхны нэвтрэлтийн өөрийн үнэлгээ
// Ажиллуулах: npm run test:api
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { hashPassword } from '../src/auth/tokens.ts'

const PASS = 'TestPass-2026'
let db: Database
let app: ReturnType<typeof createApp>
let secToken = ''
let advToken = ''
let yearId = 0
const as = (t: string) => ({ Authorization: `Bearer ${t}` })

const good = {
  gpa: 3.1,
  credits: 120,
  exam_score: null,
  courses_taken: [] as string[],
}

before(async () => {
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', AI_ENGINE: 'heuristic', SIGNUP_DOMAINS: 'ufenu.edu.mn' })
  db = await createPgliteDatabase()
  await migrate(db)
  const hash = await hashPassword(PASS, 4)
  await db.tx(ANONYMOUS, async (q) => {
    await q.query(`insert into users (email, password_hash, full_name, role) values ('sec@test.mn',$1,'Тест нарийн бичиг','secretary'), ('adv@test.mn',$1,'Тест багш','advisor')`, [hash])
  })
  await db.tx({ userId: null, role: 'secretary' }, async (q) => {
    yearId = (await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',true) returning id`)).rows[0].id
  })
  app = createApp({ db, config })
  secToken = (await request(app).post('/api/auth/login').send({ email: 'sec@test.mn', password: PASS })).body.token
  advToken = (await request(app).post('/api/auth/login').send({ email: 'adv@test.mn', password: PASS })).body.token
})
after(async () => {
  await db.close()
})

describe('Оюутны өөрийн бүртгэл', () => {
  test('providers бүртгэл нээлттэйг мэдэгдэнэ', async () => {
    const res = await request(app).get('/api/auth/providers')
    assert.equal(res.body.signup, true)
    assert.deepEqual(res.body.signup_domains, ['ufenu.edu.mn'])
  })

  test('сургуулийн имэйлээр бүртгүүлж, кодыг имэйлээс авна; шууд нэвтэрнэ', async () => {
    const res = await request(app).post('/api/auth/signup').send({ full_name: 'Бат Болд', email: 'B23FA0101@ufenu.edu.mn', password: 'Strong-pass-1' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.user.role, 'student')
    assert.equal(res.body.user.student_code, 'B23FA0101')
    assert.equal(res.body.user.email, 'b23fa0101@ufenu.edu.mn')
    assert.equal(res.body.user.needs_self_assessment, true)
    const me = await request(app).get('/api/auth/me').set(as(res.body.token))
    assert.equal(me.status, 200)
    // Нарийн бичигт мэдэгдэл очно
    const n = await request(app).get('/api/notifications').set(as(secToken))
    assert.ok(JSON.stringify(n.body).includes('B23FA0101'))
  })

  test('гадны домэйн, кодгүй имэйл, давхар бүртгэлийг хүлээж авахгүй', async () => {
    const gmail = await request(app).post('/api/auth/signup').send({ full_name: 'Гадны хүн', email: 'b23fa0199@gmail.com', password: 'Strong-pass-1' })
    assert.equal(gmail.status, 400)
    assert.ok(gmail.body.error.fields.email)
    const noCode = await request(app).post('/api/auth/signup').send({ full_name: 'Нэр Нэр', email: 'bat.bold@ufenu.edu.mn', password: 'Strong-pass-1' })
    assert.equal(noCode.status, 400)
    const dup = await request(app).post('/api/auth/signup').send({ full_name: 'Бат Болд', email: 'b23fa0101@ufenu.edu.mn', password: 'Strong-pass-1' })
    assert.equal(dup.status, 409)
    const weak = await request(app).post('/api/auth/signup').send({ full_name: 'Бат Болд', email: 'b23fa0102@ufenu.edu.mn', password: 'short' })
    assert.equal(weak.status, 400)
  })

  test('бүртгэл хаалттай бол 403', async () => {
    await db.tx({ userId: null, role: 'secretary' }, (q) => q.query(`update academic_years set registration_open = false where id = $1`, [yearId]))
    const res = await request(app).post('/api/auth/signup').send({ full_name: 'Хожуу Оюутан', email: 'b23fa0150@ufenu.edu.mn', password: 'Strong-pass-1' })
    assert.equal(res.status, 403)
    assert.equal((await request(app).get('/api/auth/providers')).body.signup, false)
    await db.tx({ userId: null, role: 'secretary' }, (q) => q.query(`update academic_years set registration_open = true where id = $1`, [yearId]))
  })
})

describe('Өөрийн үнэлгээ', () => {
  let token = ''
  before(async () => {
    token = (await request(app).post('/api/auth/login').send({ email: 'b23fa0101@ufenu.edu.mn', password: 'Strong-pass-1' })).body.token
  })

  test('асуулга: холбоос хичээл, босго', async () => {
    const res = await request(app).get('/api/self-assessment/me').set(as(token))
    assert.equal(res.status, 200)
    assert.equal(res.body.assessment, null)
    assert.ok(res.body.courses.includes('ISA331 Системийн шинжилгээ ба зохиомж'))
    assert.deepEqual(res.body.thresholds, { gpa: 2, credits: 116, exam: 75 })
  })

  test('шаардлага хангасан хариулт: тэмдэглэгээгүй, needs_self_assessment арилна', async () => {
    const courses = (await request(app).get('/api/self-assessment/me').set(as(token))).body.courses as string[]
    const res = await request(app).put('/api/self-assessment/me').set(as(token)).send({ ...good, courses_taken: courses })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(res.body.assessment.flags, [])
    assert.equal(res.body.assessment.gpa, 3.1)
    const me = await request(app).get('/api/auth/me').set(as(token))
    assert.equal(me.body.user.needs_self_assessment, false)
  })

  test('голч 2-оос бага, хичээл дутуу бол тэмдэглэж, нарийн бичигт мэдэгдэнэ', async () => {
    const courses = (await request(app).get('/api/self-assessment/me').set(as(token))).body.courses as string[]
    const res = await request(app)
      .put('/api/self-assessment/me')
      .set(as(token))
      .send({ ...good, gpa: 1.8, credits: 100, exam_score: 60, courses_taken: [courses[0], 'Байхгүй хичээл'] })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(res.body.assessment.flags, ['gpa', 'credits', 'exam', 'courses'])
    assert.deepEqual(res.body.assessment.courses_taken, [courses[0]], 'жагсаалтад байхгүй хичээлийг хадгалахгүй')
    assert.equal(res.body.assessment.courses_missing.length, courses.length - 1)
    const n = await request(app).get('/api/notifications').set(as(secToken))
    assert.ok(JSON.stringify(n.body).includes('өөрийн үнэлгээнд анхаарах зүйл байна'))
  })

  test('буруу утга 400', async () => {
    assert.equal((await request(app).put('/api/self-assessment/me').set(as(token)).send({ ...good, gpa: 4.5 })).status, 400)
    assert.equal((await request(app).put('/api/self-assessment/me').set(as(token)).send({ ...good, credits: -5 })).status, 400)
    assert.equal((await request(app).put('/api/self-assessment/me').set(as(token)).send({ ...good, exam_score: 120 })).status, 400)
  })

  test('нарийн бичиг жагсаалт харна, удирдагч харахгүй; хичээлийн жагсаалтыг засна', async () => {
    const list = await request(app).get('/api/self-assessments').set(as(secToken))
    assert.equal(list.status, 200)
    assert.equal(list.body.assessments.length, 1)
    assert.equal(list.body.assessments[0].student_code, 'B23FA0101')
    assert.equal(list.body.assessments[0].self_registered, true)
    assert.equal((await request(app).get('/api/self-assessments').set(as(advToken))).status, 403)
    assert.equal((await request(app).get('/api/self-assessment/me').set(as(secToken))).status, 403)

    const put = await request(app).put('/api/self-assessment/courses').set(as(secToken)).send({ courses: ['Өгөгдлийн сан', 'Вэб програмчлал'] })
    assert.equal(put.status, 204)
    assert.deepEqual((await request(app).get('/api/self-assessment/me').set(as(token))).body.courses, ['Өгөгдлийн сан', 'Вэб програмчлал'])
    assert.equal((await request(app).put('/api/self-assessment/courses').set(as(secToken)).send({ courses: ['Өгөгдлийн сан', 'өгөгдлийн сан'] })).status, 400)
    assert.equal((await request(app).put('/api/self-assessment/courses').set(as(advToken)).send({ courses: [] })).status, 403)
  })

  test('багш, нарийн бичигт асуулга шаардахгүй', async () => {
    const me = await request(app).get('/api/auth/me').set(as(secToken))
    assert.equal(me.body.user.needs_self_assessment, false)
  })
})
