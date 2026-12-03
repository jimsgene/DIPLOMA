// Microsoft 365 нэвтрэлт, имэйлийн дараалал, файлын сангийн тест. Microsoft-ын серверийг хуурамч клиентээр орлуулна.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { hashPassword } from '../src/auth/tokens.ts'
import type { MicrosoftAuth, MicrosoftIdentity } from '../src/lib/m365.ts'
import { notify } from '../src/lib/access.ts'
import { processOutbox, renderEmail, type Mailer } from '../src/lib/mailer.ts'
import { getStorage } from '../src/lib/storage.ts'

const TENANT = '11111111-2222-3333-4444-555555555555'
const config = loadConfig({
  JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop',
  BCRYPT_COST: '4',
  APP_URL: 'http://app.test',
  MS_CLIENT_ID: 'client',
  MS_CLIENT_SECRET: 'secret',
  MS_TENANT_ID: TENANT,
  MS_ALLOWED_DOMAINS: 'ufe.edu.mn',
})

// Хуурамч Microsoft: code → хэрэглэгчийн мэдээлэл
const identities = new Map<string, MicrosoftIdentity>()
const seenVerifiers: string[] = []
const fakeMs: MicrosoftAuth = {
  async startLogin(state) {
    return { url: `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/authorize?state=${state}`, verifier: `verifier-${state}` }
  },
  async finishLogin(code, verifier) {
    seenVerifiers.push(verifier)
    const id = identities.get(code)
    if (!id) throw new Error('invalid_grant')
    return id
  },
}

// Хуурамч имэйл илгээгч: OTP-г шалгахад
const sentMail: { to: string; subject: string; html: string }[] = []
const fakeMailer: Mailer = {
  async send(to, subject, html) {
    sentMail.push({ to, subject, html })
  },
}

let db: Database
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}

let codeSeq = 0
async function addUser(email: string, role: 'student' | 'advisor', active = true) {
  const hash = await hashPassword('x-unused-123', 4)
  const { rows } = await db.tx(ANONYMOUS, (q) =>
    q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, is_active, student_code) values ($1,$2,$3,$4,$5,$6) returning id`, [
      email,
      hash,
      'Тест',
      role,
      active,
      role === 'student' ? `B23FA${String(++codeSeq).padStart(4, '0')}` : null,
    ]),
  )
  return rows[0].id
}

/** start → callback-ыг хуурамч Microsoft-оор гүйцэтгээд буцах хаягийг өгнө */
async function msLogin(id: MicrosoftIdentity) {
  const start = await request(app).get('/api/auth/microsoft/start')
  assert.equal(start.status, 302)
  const state = new URL(start.headers.location).searchParams.get('state')!
  const code = `code-${Math.random()}`
  identities.set(code, id)
  const cb = await request(app).get(`/api/auth/microsoft/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`)
  assert.equal(cb.status, 302)
  return cb.headers.location as string
}
/** exchange → Outlook руу очсон OTP → verify */
async function msFinish(loc: string) {
  const ex = await request(app).post('/api/auth/microsoft/exchange').send({ code: loc.split('#ms=')[1] })
  assert.equal(ex.status, 200, JSON.stringify(ex.body))
  assert.equal(ex.body.otp_required, true)
  const otp = sentMail.at(-1)!.subject.match(/(\d{6})/)![1]
  const v = await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp })
  assert.equal(v.status, 200, JSON.stringify(v.body))
  return v
}
const ident = (email: string, oid = `oid-${email}`, tenantId = TENANT): MicrosoftIdentity => ({ oid, tenantId, email, name: 'Тест' })

before(async () => {
  db = await createPgliteDatabase()
  await migrate(db)
  ids.stu = await addUser('b23fa0001@ufe.edu.mn', 'student')
  ids.adv = await addUser('teacher@ufe.edu.mn', 'advisor')
  ids.off = await addUser('gone@ufe.edu.mn', 'student', false)
  ids.demo = await addUser('demo@example.com', 'student')
  app = createApp({ db, config, microsoft: fakeMs, mailer: fakeMailer })
})
after(async () => {
  await db.close()
})

describe('Microsoft 365-аар нэвтрэх', () => {
  test('идэвхтэй эсэх', async () => {
    assert.deepEqual((await request(app).get('/api/auth/providers')).body, { microsoft: true, password_reset: false, signup: false, signup_domains: [] })
    // Имэйл илгээгчгүй бол OTP илгээж чадахгүй тул Microsoft нэвтрэлт идэвхгүй
    const noMail = createApp({ db, config, microsoft: fakeMs, mailer: null })
    assert.equal((await request(noMail).get('/api/auth/providers')).body.microsoft, false)
    const off = createApp({ db, config: loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop' }) })
    assert.deepEqual((await request(off).get('/api/auth/providers')).body, { microsoft: false, password_reset: false, signup: false, signup_domains: [] })
    const r = await request(off).get('/api/auth/microsoft/start')
    assert.equal(r.status, 302)
    assert.match(r.headers.location, /#ms_error=disabled$/)
  })

  test('бүртгэлтэй оюутан нэвтэрч, JWT авна; ms_oid холбогдоно; PKCE verifier дамжина', async () => {
    const loc = await msLogin(ident('B23FA0001@ufe.edu.mn'.toLowerCase()))
    assert.match(loc, /^http:\/\/app\.test\/login#ms=/)
    assert.ok(seenVerifiers.at(-1)!.startsWith('verifier-'))
    const code = loc.split('#ms=')[1]
    const ex = await request(app).post('/api/auth/microsoft/exchange').send({ code })
    assert.equal(ex.status, 200, JSON.stringify(ex.body))
    assert.equal(ex.body.token, undefined, 'OTP-гүйгээр токен өгөхгүй')
    assert.equal(ex.body.email, 'b2*******@ufe.edu.mn')
    const mail = sentMail.at(-1)!
    assert.equal(mail.to, 'b23fa0001@ufe.edu.mn')
    const otp = mail.subject.match(/(\d{6})/)![1]
    assert.ok(mail.html.includes(otp))
    // Буруу код → 400, зөв код → JWT
    const wrong = await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp === '000000' ? '111111' : '000000' })
    assert.equal(wrong.status, 400)
    assert.equal(wrong.body.error.fields.code, 'Код буруу байна.')
    const v = await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp })
    assert.equal(v.status, 200, JSON.stringify(v.body))
    assert.equal(v.body.user.id, ids.stu)
    // OTP нэг л удаа
    assert.equal((await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp })).status, 401)
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${v.body.token}`)
    assert.equal(me.status, 200)
    const { rows } = await db.tx(ANONYMOUS, (q) => q.query<{ ms_oid: string }>(`select ms_oid from users where id = $1`, [ids.stu]))
    assert.equal(rows[0].ms_oid, 'oid-b23fa0001@ufe.edu.mn')
    // Нэг удаагийн код дахин ажиллахгүй
    assert.equal((await request(app).post('/api/auth/microsoft/exchange').send({ code })).status, 401)
  })

  test('холбогдсон бүртгэл имэйл өөрчлөгдсөн ч oid-оор олдоно', async () => {
    const loc = await msLogin(ident('renamed@ufe.edu.mn', 'oid-b23fa0001@ufe.edu.mn'))
    assert.match(loc, /#ms=/)
  })

  test('татгалзах тохиолдлууд', async () => {
    assert.match(await msLogin(ident('stranger@ufe.edu.mn')), /#ms_error=not_registered$/)
    assert.match(await msLogin(ident('teacher@gmail.com')), /#ms_error=domain$/)
    assert.match(await msLogin(ident('teacher@ufe.edu.mn', 'x', '99999999-0000-0000-0000-000000000000')), /#ms_error=tenant$/)
    assert.match(await msLogin(ident('gone@ufe.edu.mn')), /#ms_error=inactive$/)
    // Өөр Microsoft бүртгэл аль хэдийн холбогдсон имэйлийг авах гэвэл
    assert.match(await msLogin(ident('b23fa0001@ufe.edu.mn', 'oid-other')), /#ms_error=mismatch$/)
  })

  test('оюутны имэйлээр анх орвол бүртгэл нээлттэй үед оюутнаар бүртгэнэ', async () => {
    // Идэвхтэй жил байхгүй (бүртгэл хаалттай) бол бүртгэхгүй
    assert.match(await msLogin(ident('b23fa0777@ufe.edu.mn')), /#ms_error=not_registered$/)
    await db.tx({ userId: null, role: 'secretary' }, (q) =>
      q.query(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',true)`),
    )
    const loc = await msLogin({ ...ident('b23fa0777@ufe.edu.mn'), name: 'Шинэ Оюутан' })
    assert.match(loc, /#ms=/)
    const ex = await msFinish(loc)
    assert.equal(ex.body.user.role, 'student')
    assert.equal(ex.body.user.student_code, 'B23FA0777')
    assert.equal(ex.body.user.full_name, 'Шинэ Оюутан')
    assert.equal(ex.body.user.needs_self_assessment, true)
    // Кодгүй (багшийн маягийн) имэйлийг оюутнаар бүртгэхгүй
    assert.match(await msLogin(ident('new.teacher@ufe.edu.mn')), /#ms_error=not_registered$/)
  })

  test('state буруу, хэрэглэгч татгалзсан, Microsoft алдаа', async () => {
    let r = await request(app).get('/api/auth/microsoft/callback?code=abc&state=unknown')
    assert.match(r.headers.location, /#ms_error=state$/)
    r = await request(app).get('/api/auth/microsoft/callback?error=access_denied&state=x')
    assert.match(r.headers.location, /#ms_error=denied$/)
    const start = await request(app).get('/api/auth/microsoft/start')
    const state = new URL(start.headers.location).searchParams.get('state')!
    r = await request(app).get(`/api/auth/microsoft/callback?code=unknown-code&state=${state}`)
    assert.match(r.headers.location, /#ms_error=failed$/)
    // state нэг л удаа ашиглагдана
    r = await request(app).get(`/api/auth/microsoft/callback?code=unknown-code&state=${state}`)
    assert.match(r.headers.location, /#ms_error=state$/)
  })

  test('OTP: 5 удаа буруу оруулбал хүчингүй болно; хугацаа дуусна; илгээж чадахгүй бол алдаа', async () => {
    let ex = await request(app).post('/api/auth/microsoft/exchange').send({ code: (await msLogin(ident('teacher@ufe.edu.mn'))).split('#ms=')[1] })
    const otp = sentMail.at(-1)!.subject.match(/(\d{6})/)![1]
    const bad = otp === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) assert.equal((await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: bad })).status, 400)
    assert.equal((await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: bad })).status, 401)
    assert.equal((await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp })).status, 401)

    ex = await request(app).post('/api/auth/microsoft/exchange').send({ code: (await msLogin(ident('teacher@ufe.edu.mn'))).split('#ms=')[1] })
    const otp2 = sentMail.at(-1)!.subject.match(/(\d{6})/)![1]
    await db.tx(ANONYMOUS, (q) => q.query(`update login_otps set created_at = now() - interval '11 minutes'`))
    assert.equal((await request(app).post('/api/auth/microsoft/verify').send({ challenge: ex.body.challenge, code: otp2 })).status, 401)

    const broken = createApp({ db, config, microsoft: fakeMs, mailer: { send: async () => { throw new Error('smtp down') } } })
    const loc = await msLogin(ident('teacher@ufe.edu.mn'))
    const r = await request(broken).post('/api/auth/microsoft/exchange').send({ code: loc.split('#ms=')[1] })
    assert.equal(r.status, 502)
    const left = await db.tx(ANONYMOUS, (q) => q.query(`select count(*)::int as n from login_otps where user_id = $1`, [ids.adv]))
    assert.equal(left.rows[0].n, 0)
  })

  test('хугацаа дууссан код хүлээж авахгүй', async () => {
    const loc = await msLogin(ident('teacher@ufe.edu.mn'))
    const code = loc.split('#ms=')[1]
    await db.tx(ANONYMOUS, (q) => q.query(`update auth_handoffs set created_at = now() - interval '2 minutes'`))
    assert.equal((await request(app).post('/api/auth/microsoft/exchange').send({ code })).status, 401)
  })
})

describe('Имэйлийн дараалал', () => {
  test('чухал мэдэгдэл дараалалд орно, @example.com болон таалагдлаа орохгүй', async () => {
    await db.tx(ANONYMOUS, async (q) => {
      await notify(q, [ids.stu, ids.demo], { kind: 'decision', title: 'Сэдэв батлагдлаа', body: 'Удирдагч: Б.Бат', link: '/projects/1' })
      await notify(q, [ids.stu], { kind: 'like', title: 'Таалагдлаа' })
    })
    const { rows } = await db.tx(ANONYMOUS, (q) => q.query<{ to_email: string; kind: string }>(`select to_email, kind from email_outbox`))
    assert.deepEqual(rows, [{ to_email: 'b23fa0001@ufe.edu.mn', kind: 'decision' }])
  })

  test('илгээх, дахин оролдох, хуучныг алгасах', async () => {
    const sent: { to: string; subject: string; html: string }[] = []
    let failNext = true
    const mailer: Mailer = {
      async send(to, subject, html) {
        if (failNext) {
          failNext = false
          throw new Error('Graph 503')
        }
        sent.push({ to, subject, html })
      },
    }
    let s = await processOutbox(db, mailer, 'http://app.test')
    assert.deepEqual(s, { sent: 0, failed: 1, skipped: 0 })
    s = await processOutbox(db, mailer, 'http://app.test')
    assert.deepEqual(s, { sent: 1, failed: 0, skipped: 0 })
    assert.equal(sent[0].subject, 'Сэдэв батлагдлаа')
    assert.match(sent[0].html, /href="http:\/\/app\.test\/projects\/1"/)
    assert.match(sent[0].html, /Удирдагч: Б\.Бат/)

    await db.tx(ANONYMOUS, (q) =>
      q.query(`insert into email_outbox (to_email, kind, subject, body_html, created_at) values ('a@ufe.edu.mn', 'reminder', 'хуучин', '{}', now() - interval '3 days')`),
    )
    s = await processOutbox(db, mailer, 'http://app.test')
    assert.deepEqual(s, { sent: 0, failed: 0, skipped: 1 })
  })

  test('HTML-д оруулсан тэмдэгтийг escape хийнэ', () => {
    const html = renderEmail('http://app.test', '<script>x</script>', { body: 'a & b', link: null })
    assert.ok(!html.includes('<script>'))
    assert.match(html, /a &amp; b/)
  })
})

describe('Файлын сан (локал)', () => {
  test('хадгалах, унших, устгах', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dtpms-st-'))
    try {
      const st = getStorage(loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', UPLOAD_DIR: dir }))
      await st.put('a/b/c.txt', Buffer.from('сайн уу'))
      assert.equal((await st.get('a/b/c.txt')).toString(), 'сайн уу')
      await st.remove('a/b/c.txt')
      await assert.rejects(st.get('a/b/c.txt'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
