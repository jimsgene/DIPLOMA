// UC1 — нэвтрэлт, эрх, хэрэглэгч удирдах API тест. Бодит schema-г санах ойн PGlite дээр ажиллуулна.
// Ажиллуулах: npm run test:api
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database, type Role } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { createLoginLimiter } from '../src/auth/loginLimiter.ts'
import { hashPassword } from '../src/auth/tokens.ts'

const PASS = 'TestPass-2026'
const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4' })
let db: Database
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}

async function addUser(key: string, role: Role, code: string | null = null) {
  const hash = await hashPassword(PASS, 4)
  const { rows } = await db.tx(ANONYMOUS, (q) =>
    q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ($1,$2,$3,$4,$5) returning id`, [
      `${key}@test.mn`,
      hash,
      `Тест ${key}`,
      role,
      code,
    ]),
  )
  ids[key] = rows[0].id
}

async function login(key: string, password = PASS) {
  return request(app).post('/api/auth/login').send({ email: `${key}@test.mn`, password })
}
async function tokenOf(key: string) {
  const res = await login(key)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return res.body.token as string
}

before(async () => {
  db = await createPgliteDatabase()
  assert.equal(await migrate(db), 'applied')
  assert.equal(await migrate(db), 'up-to-date')
  await addUser('sec', 'secretary')
  await addUser('head', 'head')
  await addUser('adv', 'advisor')
  await addUser('stu', 'student', 'B21FA0001')
  await addUser('locky', 'student', 'B21FA0002')
  app = createApp({ db, config, limiter: createLoginLimiter(5, 15 * 60 * 1000) })
})
after(async () => {
  await db.close()
})

describe('UC1 нэвтрэх (FR-01)', () => {
  test('health шалгалт', async () => {
    const res = await request(app).get('/api/health')
    assert.equal(res.status, 200)
  })

  test('зөв нууц үгээр нэвтэрч токен, хэрэглэгч авна; hash буцаахгүй', async () => {
    const res = await login('stu')
    assert.equal(res.status, 200)
    assert.ok(res.body.token)
    assert.equal(res.body.user.role, 'student')
    assert.equal(res.body.user.password_hash, undefined)
  })

  test('имэйлийг том үсгээр бичсэн ч нэвтэрнэ', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'STU@test.mn', password: PASS })
    assert.equal(res.status, 200)
  })

  test('буруу нууц үг ба байхгүй имэйл ижил мессеж буцаана', async () => {
    const a = await login('adv', 'wrong-password')
    const b = await request(app).post('/api/auth/login').send({ email: 'nobody@test.mn', password: 'x' })
    assert.equal(a.status, 401)
    assert.equal(b.status, 401)
    assert.equal(a.body.error.message, 'Имэйл эсвэл нууц үг буруу байна.')
    assert.equal(a.body.error.message, b.body.error.message)
  })

  test('имэйл буруу форматтай бол талбарын алдаа', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'abc', password: 'x' })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.fields.email, 'Имэйл хаяг буруу байна.')
  })

  test('5 удаа буруу оролдвол зөв нууц үгээр ч 15 минут түгжинэ (UC1 2a)', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await login('locky', 'bad')).status, 401)
    const res = await login('locky')
    assert.equal(res.status, 429)
    assert.match(res.body.error.message, /15 минутын дараа/)
  })

  test('токенгүй, хуурамч токентой /me → 401', async () => {
    assert.equal((await request(app).get('/api/auth/me')).status, 401)
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status, 401)
  })

  test('токентой /me өөрийн мэдээллийг буцаана', async () => {
    const t = await tokenOf('adv')
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${t}`)
    assert.equal(res.status, 200)
    assert.equal(res.body.user.id, ids.adv)
  })

  test('өөрийн нэр, утсыг засна; эрхийг /me-ээр өөрчилж чадахгүй', async () => {
    const t = await tokenOf('adv')
    const res = await request(app).patch('/api/auth/me').set('Authorization', `Bearer ${t}`).send({ full_name: 'Д. Болд', phone: '99112233', role: 'head' })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.full_name, 'Д. Болд')
    assert.equal(res.body.user.phone, '99112233')
    assert.equal(res.body.user.role, 'advisor')
  })

  test('нууц үг солих: буруу одоогийн нууц үг → 400; зөв бол шинэ нууц үгээр нэвтэрнэ', async () => {
    const t = await tokenOf('adv')
    const bad = await request(app).post('/api/auth/password').set('Authorization', `Bearer ${t}`).send({ current_password: 'nope', new_password: 'NewPass-2026' })
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error.fields.current_password, 'Одоогийн нууц үг буруу байна.')
    const short = await request(app).post('/api/auth/password').set('Authorization', `Bearer ${t}`).send({ current_password: PASS, new_password: 'short' })
    assert.equal(short.status, 400)
    const ok = await request(app).post('/api/auth/password').set('Authorization', `Bearer ${t}`).send({ current_password: PASS, new_password: 'NewPass-2026' })
    assert.equal(ok.status, 204)
    assert.equal((await login('adv')).status, 401)
    assert.equal((await login('adv', 'NewPass-2026')).status, 200)
  })
})

describe('UC1 эрхийн хяналт ба хэрэглэгч удирдах (FR-02, FR-03)', () => {
  test('оюутан, багш хэрэглэгчийн жагсаалт авч чадахгүй → 403', async () => {
    for (const key of ['stu']) {
      const res = await request(app).get('/api/users').set('Authorization', `Bearer ${await tokenOf(key)}`)
      assert.equal(res.status, 403)
    }
    const adv = await login('adv', 'NewPass-2026')
    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${adv.body.token}`)).status, 403)
  })

  test('нарийн бичиг жагсаалт авна, эрхээр шүүнэ; hash буцаахгүй', async () => {
    const t = await tokenOf('sec')
    const res = await request(app).get('/api/users?role=student').set('Authorization', `Bearer ${t}`)
    assert.equal(res.status, 200)
    assert.ok(res.body.users.length >= 2)
    assert.ok(res.body.users.every((u: { role: string; password_hash?: string }) => u.role === 'student' && u.password_hash === undefined))
  })

  test('оюутныг кодгүй үүсгэхгүй; кодыг том үсэгт хөрвүүлнэ', async () => {
    const t = await tokenOf('sec')
    const noCode = await request(app).post('/api/users').set('Authorization', `Bearer ${t}`).send({ email: 'new1@test.mn', full_name: 'Шинэ Оюутан', role: 'student', password: PASS })
    assert.equal(noCode.status, 400)
    assert.equal(noCode.body.error.fields.student_code, 'Оюутны кодыг заавал оруулна.')
    const ok = await request(app).post('/api/users').set('Authorization', `Bearer ${t}`).send({ email: 'New1@Test.mn', full_name: 'Шинэ Оюутан', role: 'student', student_code: 'b21fa0099', password: PASS })
    assert.equal(ok.status, 201)
    assert.equal(ok.body.user.student_code, 'B21FA0099')
    assert.equal(ok.body.user.email, 'new1@test.mn')
    assert.equal((await login('new1')).status, 200)
  })

  test('давхардсан имэйл (өөр үсгээр) → 409', async () => {
    const t = await tokenOf('sec')
    const res = await request(app).post('/api/users').set('Authorization', `Bearer ${t}`).send({ email: 'SEC@test.mn', full_name: 'Давхар', role: 'advisor', password: PASS })
    assert.equal(res.status, 409)
  })

  test('нарийн бичиг өөрийн эрхийг өөрчилж чадахгүй → 403', async () => {
    const t = await tokenOf('sec')
    const res = await request(app).patch(`/api/users/${ids.sec}`).set('Authorization', `Bearer ${t}`).send({ role: 'head' })
    assert.equal(res.status, 403)
  })

  test('эрх өөрчлөхөд аудитад хэн өөрчилсөн нь бүртгэгдэж, хуучин токен хүчингүй болно', async () => {
    await addUser('rev', 'advisor')
    const revToken = await tokenOf('rev')
    const t = await tokenOf('head')
    const res = await request(app).patch(`/api/users/${ids.rev}`).set('Authorization', `Bearer ${t}`).send({ role: 'reviewer', organization: 'Гадны байгууллага' })
    assert.equal(res.status, 200)
    assert.equal(res.body.user.role, 'reviewer')
    const { rows } = await db.tx(ANONYMOUS, (q) =>
      q.query<{ actor_id: number }>(`select actor_id from audit_log where table_name = 'users' and row_key = $1`, [String(ids.rev)]),
    )
    assert.equal(rows.at(-1)?.actor_id, ids.head)
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${revToken}`)
    assert.equal(me.status, 401)
  })

  test('идэвхгүй болгосон хэрэглэгчийн токен ажиллахгүй, нэвтрэхэд 403', async () => {
    const stuToken = await tokenOf('stu')
    const t = await tokenOf('sec')
    assert.equal((await request(app).patch(`/api/users/${ids.stu}`).set('Authorization', `Bearer ${t}`).send({ is_active: false })).status, 200)
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${stuToken}`)).status, 401)
    assert.equal((await login('stu')).status, 403)
  })

  test('нарийн бичиг нууц үг шинэчилнэ; байхгүй хэрэглэгч → 404', async () => {
    const t = await tokenOf('sec')
    assert.equal((await request(app).post(`/api/users/${ids.locky}/reset-password`).set('Authorization', `Bearer ${t}`).send({ password: 'Reset-Pass-1' })).status, 204)
    assert.equal((await request(app).post(`/api/users/999999/reset-password`).set('Authorization', `Bearer ${t}`).send({ password: 'Reset-Pass-1' })).status, 404)
  })

  test('мэдэгдээгүй хаяг → 404 монгол мессежтэй', async () => {
    const res = await request(app).get('/api/nope')
    assert.equal(res.status, 404)
    assert.equal(res.body.error.message, 'Ийм хаяг алга.')
  })
})
