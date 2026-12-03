// Профайл зураг: оруулах, солих (хуучныг устгана), устгах, төрөл ба хэмжээний шалгалт.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { hashPassword, signToken } from '../src/auth/tokens.ts'
import { imageExt } from '../src/routes/auth.ts'

let db: Database
let app: ReturnType<typeof createApp>
let dir: string
let token = ''
let other = ''
let userId = 0
const config = () => loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', UPLOAD_DIR: dir })

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)])

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dtpms-photo-'))
  db = await createPgliteDatabase()
  await migrate(db)
  const hash = await hashPassword('x-unused-123', 4)
  const ids = await db.tx(ANONYMOUS, async (q) => {
    const a = await q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ('p1@ufe.edu.mn',$1,'Тест Нэг','student','B23FA7001') returning id`, [hash])
    const b = await q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role) values ('p2@ufe.edu.mn',$1,'Тест Хоёр','advisor') returning id`, [hash])
    return [a.rows[0].id, b.rows[0].id]
  })
  userId = ids[0]
  const c = config()
  token = signToken(c.jwtSecret, '1h', ids[0], 'student')
  other = signToken(c.jwtSecret, '1h', ids[1], 'advisor')
  app = createApp({ db, config: c, microsoft: null, mailer: null })
})
after(async () => {
  await db.close()
  await rm(dir, { recursive: true, force: true })
})

const files = async () => (await readdir(join(dir, 'photos')).catch(() => [])).length

test('зургийн төрлийг байтаар таньна', () => {
  assert.equal(imageExt(PNG), 'png')
  assert.equal(imageExt(JPG), 'jpg')
  assert.equal(imageExt(Buffer.from('<svg></svg>')), null)
})

test('өөрийн зургийг оруулж, сольж, устгана; бусад нь харж чадна', async () => {
  const up = await request(app).post('/api/auth/me/photo').set('Authorization', `Bearer ${token}`).attach('photo', PNG, 'me.png')
  assert.equal(up.status, 200, JSON.stringify(up.body))
  assert.equal(up.body.user.has_photo, true)
  assert.equal(await files(), 1)

  const seen = await request(app).get(`/api/people/${userId}/photo`).set('Authorization', `Bearer ${other}`)
  assert.equal(seen.status, 200)
  assert.equal(seen.headers['content-type'], 'image/png')

  // Солиход хуучин файл устна
  const again = await request(app).post('/api/auth/me/photo').set('Authorization', `Bearer ${token}`).attach('photo', JPG, 'me.jpg')
  assert.equal(again.status, 200)
  assert.equal(await files(), 1)
  assert.equal((await request(app).get(`/api/people/${userId}/photo`).set('Authorization', `Bearer ${other}`)).headers['content-type'], 'image/jpeg')

  const del = await request(app).delete('/api/auth/me/photo').set('Authorization', `Bearer ${token}`)
  assert.equal(del.status, 200)
  assert.equal(del.body.user.has_photo, false)
  assert.equal(await files(), 0)
  assert.equal((await request(app).get(`/api/people/${userId}/photo`).set('Authorization', `Bearer ${other}`)).status, 404)
})

test('буруу төрөл, том файл, нэвтрээгүй хүсэлтийг татгалзана', async () => {
  const svg = await request(app).post('/api/auth/me/photo').set('Authorization', `Bearer ${token}`).attach('photo', Buffer.from('<svg onload="x()"></svg>'), 'x.png')
  assert.equal(svg.status, 400)
  const big = await request(app).post('/api/auth/me/photo').set('Authorization', `Bearer ${token}`).attach('photo', Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]), 'big.png')
  assert.equal(big.status, 413)
  assert.equal((await request(app).post('/api/auth/me/photo').attach('photo', PNG, 'me.png')).status, 401)
  assert.equal(await files(), 0)
})
