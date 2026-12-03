// Бүртгэл → сэдэв хэлэлцүүлэг → сонголт → батлах → материал илгээх → AI шалгалт → feedback → үнэлгээ → дүнгийн нэгтгэл
// Ажиллуулах: npm run test:api (AI нь локал heuristic горимоор, сүлжээгүй ажиллана)
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import JSZip from 'jszip'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database, type Role } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { createAiQueue, type AiQueue } from '../src/ai/analyze.ts'
import { hashPassword } from '../src/auth/tokens.ts'

const PASS = 'TestPass-2026'
let uploadDir: string
let db: Database
let ai: AiQueue
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}
const tokens: Record<string, string> = {}
let insp1 = 0
let topicId = 0
let projectId = 0
let submissionId = 0
const crit: number[] = []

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

const as = (key: string) => ({ Authorization: `Bearer ${tokens[key]}` })

async function docx(text: string): Promise<Buffer> {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  const paras = text.split('\n').map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join('')
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}</w:body></w:document>`)
  return zip.generateAsync({ type: 'nodebuffer' })
}

const THESIS_TEXT = [
  'Бүлэг 1. Төслийн хамрах хүрээ ба асуудлын шинжилгээ',
  'Судалгааны объект нь их сургуулийн номын сан. Тулгамдсан асуудал нь захиалгын цаасан бүртгэл. Төслийн зорилго, зорилт, хамрах хүрээг доор тодорхойлов.',
  'Асуудлыг 2024 оны тоо мэдээгээр үндэслэв: нийт 1200 захиалгын 18% нь хоцорсон.',
  'Бүлэг 2. Байгууллагын шинжилгээ',
  'Байгууллагын танилцуулга, бүтэц, одоогийн процесс. '.repeat(30),
].join('\n')

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), 'dtpms-up-'))
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', UPLOAD_DIR: uploadDir, AI_ENGINE: 'heuristic' })
  db = await createPgliteDatabase()
  await migrate(db)
  for (const [k, r, c] of [
    ['sec', 'secretary', null], ['head', 'head', null], ['adv', 'advisor', null], ['adv2', 'advisor', null],
    ['stu', 'student', 'B21FA0101'], ['stu2', 'student', 'B21FA0102'],
  ] as [string, Role, string | null][]) await addUser(k, r, c)
  await db.tx({ userId: null, role: 'secretary' }, async (q) => {
    const y = await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2025-2026',1,'2025-09-01','2026-06-30',true) returning id`)
    const m = await q.query<{ id: number }>(`insert into milestones (academic_year_id, code, name, sort_order, max_score, due_date) values ($1,'insp1','I үзлэг',1,10,'2099-01-01') returning id`, [y.rows[0].id])
    insp1 = m.rows[0].id
    for (const [i, [name, desc]] of [
      ['Төслийн хамрах хүрээ ба асуудлын шинжилгээ', 'Судалгааны объект, тулгамдсан асуудал, зорилго, зорилт, хамрах хүрээ'],
      ['Хэрэгжих боломжийн судалгаа', 'Техник эдийн засгийн үндэслэл, зардал үр ашиг, эрсдэл'],
    ].entries()) {
      const c = await q.query<{ id: number }>(`insert into criteria (milestone_id, thesis_type, name, description, max_score, sort_order) values ($1,'development',$2,$3,5,$4) returning id`, [insp1, name, desc, i + 1])
      crit.push(c.rows[0].id)
    }
    await q.query(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [insp1, ids.adv2])
  })
  ai = createAiQueue(db, config)
  app = createApp({ db, config, ai })
  for (const k of Object.keys(ids)) {
    const res = await request(app).post('/api/auth/login').send({ email: `${k}@test.mn`, password: PASS })
    assert.equal(res.status, 200)
    tokens[k] = res.body.token
  }
})
after(async () => {
  await ai.idle()
  await db.close()
  await rm(uploadDir, { recursive: true, force: true })
})

describe('Төгсөгчийн бүртгэл (Forms-ийн оронд)', () => {
  test('оюутан маягт бөглөнө, нарийн бичиг жагсаалтаас харна', async () => {
    const bad = await request(app).put('/api/registrations/me').set(as('stu')).send({ phone: 'abc' })
    assert.equal(bad.status, 400)
    assert.ok(bad.body.error.fields.phone)
    const ok = await request(app).put('/api/registrations/me').set(as('stu')).send({ phone: '99112233', thesis_type: 'development', preferred_advisor_id: ids.adv })
    assert.equal(ok.status, 200, JSON.stringify(ok.body))
    assert.equal(ok.body.registration.status, 'submitted')
    const list = await request(app).get('/api/registrations').set(as('sec'))
    assert.equal(list.body.registrations.length, 1)
    assert.ok(list.body.missing.some((m: { id: number }) => m.id === ids.stu2), 'бөглөөгүй оюутан харагдана')
    const forbidden = await request(app).get('/api/registrations').set(as('stu'))
    assert.equal(forbidden.status, 403)
  })

  test('баталгаажсан бүртгэлийг оюутан засахгүй', async () => {
    const list = await request(app).get('/api/registrations').set(as('sec'))
    const res = await request(app).patch(`/api/registrations/${list.body.registrations[0].id}`).set(as('sec')).send({ status: 'confirmed' })
    assert.equal(res.status, 200)
    const edit = await request(app).put('/api/registrations/me').set(as('stu')).send({ phone: '88112233' })
    assert.equal(edit.status, 409)
  })
})

describe('Сэдвийн хэлэлцүүлэг ба сонголт', () => {
  test('багшийн сэдэв хэлэлцүүлэгт орж, оюутанд харагдахгүй', async () => {
    const res = await request(app).post('/api/topics').set(as('adv')).send({
      thesis_type: 'development', title: 'Номын сангийн захиалгын систем', problem: 'Цаасан бүртгэл', direction: 'Веб',
    })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.topic.status, 'proposed')
    topicId = res.body.topic.id
    const studentList = await request(app).get('/api/topics').set(as('stu'))
    assert.equal(studentList.body.topics.length, 0)
    const studentDenied = await request(app).post('/api/topics').set(as('stu')).send({ thesis_type: 'development', title: 'Өөрийн сэдэв' })
    assert.equal(studentDenied.status, 403)
  })

  test('багш нар сэтгэгдэл үлдээж, эрхлэгч нийтэлнэ', async () => {
    const c = await request(app).post(`/api/topics/${topicId}/comments`).set(as('head')).send({ body: 'Хамрах хүрээг нарийсгая.' })
    assert.equal(c.status, 201)
    const notes = await request(app).get('/api/notifications').set(as('adv'))
    assert.ok(notes.body.unread >= 1, 'сэдэв санал болгогч мэдэгдэл авна')
    const advPublish = await request(app).post(`/api/topics/${topicId}/publish`).set(as('adv')).send({})
    assert.equal(advPublish.status, 403)
    const pub = await request(app).post(`/api/topics/${topicId}/publish`).set(as('head')).send({})
    assert.equal(pub.status, 200)
    assert.equal(pub.body.topic.status, 'open')
    const studentList = await request(app).get('/api/topics').set(as('stu'))
    assert.equal(studentList.body.topics.length, 1)
  })

  test('оюутан сэдэв сонгоно; давхар сонголт хориглогдоно', async () => {
    const res = await request(app).post('/api/projects').set(as('stu')).send({ topic_id: topicId })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.project.status, 'submitted')
    projectId = res.body.project.id
    const taken = await request(app).post('/api/projects').set(as('stu2')).send({ topic_id: topicId })
    assert.equal(taken.status, 409)
    const again = await request(app).post('/api/projects').set(as('stu')).send({ topic_id: topicId })
    assert.equal(again.status, 409)
  })

  test('тэнхим батлахад сэдэв санал болгосон багш удирдагч болно', async () => {
    const noComment = await request(app).post(`/api/projects/${projectId}/decision`).set(as('head')).send({ decision: 'rejected' })
    assert.equal(noComment.status, 400)
    const res = await request(app).post(`/api/projects/${projectId}/decision`).set(as('head')).send({ decision: 'approved' })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.project.status, 'approved')
    assert.equal(res.body.project.advisor_id, ids.adv)
  })
})

describe('Даалгавар: материал илгээх ба AI шалгалт', () => {
  test('өргөтгөлийг хуурамчаар сольсон файл хүлээж авахгүй', async () => {
    const res = await request(app)
      .post(`/api/projects/${projectId}/milestones/${insp1}/submissions`)
      .set(as('stu'))
      .attach('file', Buffer.from('MZ fake exe'), 'thesis.pdf')
    assert.equal(res.status, 400)
  })

  test('гишүүн бус оюутан илгээхгүй', async () => {
    const res = await request(app)
      .post(`/api/projects/${projectId}/milestones/${insp1}/submissions`)
      .set(as('stu2'))
      .attach('file', await docx('Туршилт'), 'x.docx')
    assert.equal(res.status, 403)
  })

  test('оюутан DOCX илгээж, AI шалгуур тус бүрийн хувийг гаргана', async () => {
    const res = await request(app)
      .post(`/api/projects/${projectId}/milestones/${insp1}/submissions`)
      .set(as('stu'))
      .field('note', 'I үзлэгийн материал')
      .attach('file', await docx(THESIS_TEXT), 'Дипломын ажил.docx')
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.submission.version, 1)
    assert.equal(res.body.submission.file_name, 'Дипломын ажил.docx')
    submissionId = res.body.submission.id
    await ai.idle()
    const page = await request(app).get(`/api/projects/${projectId}/milestones/${insp1}`).set(as('stu'))
    assert.equal(page.status, 200)
    const check = page.body.submissions[0].ai
    assert.equal(check.status, 'done', JSON.stringify(check))
    assert.equal(check.engine, 'heuristic')
    assert.equal(check.items.length, 2)
    const [scope, feasibility] = check.items
    assert.ok(scope.percent > feasibility.percent, `хамрах хүрээ (${scope.percent}%) > ТЭЗҮ (${feasibility.percent}%)`)
    assert.ok(check.overall_percent > 0 && check.overall_percent <= 100)
    assert.equal(page.body.permissions.can_submit, true)
    assert.equal(page.body.permissions.can_evaluate, false)
  })

  test('файлыг зөвхөн эрхтэй хүн татна', async () => {
    const ok = await request(app).get(`/api/submissions/${submissionId}/file`).set(as('adv'))
    assert.equal(ok.status, 200)
    assert.match(ok.headers['content-type'], /wordprocessingml/)
    const denied = await request(app).get(`/api/submissions/${submissionId}/file`).set(as('stu2'))
    assert.equal(denied.status, 403)
  })

  test('удирдагч feedback бичихэд оюутан мэдэгдэл авна', async () => {
    const res = await request(app).post(`/api/submissions/${submissionId}/comments`).set(as('adv')).send({ body: 'ТЭЗҮ-ийн бүлгийг нэмнэ үү.', page: 3 })
    assert.equal(res.status, 201)
    const notes = await request(app).get('/api/notifications').set(as('stu'))
    assert.ok(notes.body.notifications.some((n: { kind: string }) => n.kind === 'feedback'))
  })
})

describe('Рубрикаар үнэлэх ба дүнгийн нэгтгэл (Excel-ийн оронд)', () => {
  test('дээд онооноос хэтэрсэн оноо хадгалагдахгүй', async () => {
    const res = await request(app)
      .put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`)
      .set(as('adv'))
      .send({ scores: [{ criterion_id: crit[0], score: 6 }] })
    assert.equal(res.status, 400)
  })

  test('бүх шалгуурт оноо өгөхгүй бол илгээхгүй', async () => {
    const res = await request(app)
      .put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`)
      .set(as('adv'))
      .send({ scores: [{ criterion_id: crit[0], score: 5 }], submit: true })
    assert.equal(res.status, 400)
  })

  test('комисст ороогүй багш үнэлэхгүй', async () => {
    const res = await request(app).put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`).set(as('head')).send({ scores: [] })
    assert.equal(res.status, 403)
  })

  test('удирдагч ба комисс үнэлж, дундаж milestone-ийн оноо болно', async () => {
    const a = await request(app)
      .put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`)
      .set(as('adv'))
      .send({ scores: [{ criterion_id: crit[0], score: 5 }, { criterion_id: crit[1], score: 4 }], feedback: 'Сайн эхлэл.', submit: true })
    assert.equal(a.status, 204, JSON.stringify(a.body))
    const b = await request(app)
      .put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`)
      .set(as('adv2'))
      .send({ scores: [{ criterion_id: crit[0], score: 4 }, { criterion_id: crit[1], score: 3 }], submit: true })
    assert.equal(b.status, 204)
    const locked = await request(app)
      .put(`/api/projects/${projectId}/milestones/${insp1}/evaluation`)
      .set(as('adv'))
      .send({ scores: [{ criterion_id: crit[0], score: 1 }] })
    assert.equal(locked.status, 403)
    const page = await request(app).get(`/api/projects/${projectId}/milestones/${insp1}`).set(as('stu'))
    assert.equal(page.body.evaluations.length, 2)
    // (9/10 + 7/10) / 2 × 10 = 8
    assert.equal(page.body.points.points, 8)
    const gb = await request(app).get('/api/gradebook').set(as('sec'))
    assert.equal(gb.status, 200)
    assert.equal(gb.body.projects[0].scores[String(insp1)].points, 8)
    const history = await request(app).get('/api/gradebook/history').set(as('sec'))
    assert.ok(history.body.rows.some((r: { table_name: string }) => r.table_name === 'evaluation_scores'), 'онооны түүх аудитад хадгалагдана')
    const denied = await request(app).get('/api/gradebook').set(as('stu'))
    assert.equal(denied.status, 403)
  })

  test('багшийн даалгаврын самбар илгээмж, AI хувь, миний үнэлгээг харуулна', async () => {
    const res = await request(app).get(`/api/milestones/${insp1}/board`).set(as('adv2'))
    assert.equal(res.status, 200)
    assert.equal(res.body.rows.length, 1)
    assert.equal(res.body.rows[0].my_evaluation_status, 'submitted')
    assert.ok(res.body.rows[0].ai_percent > 0)
  })
})

describe('Огноо', () => {
  test('date баганыг цагийн бүсээс үл хамааран YYYY-MM-DD хэлбэрээр буцаана', async () => {
    const res = await request(app).get('/api/meta').set(as('stu'))
    assert.equal(res.body.milestones[0].due_date, '2099-01-01')
  })
})

describe('Үндсэн суваг (Teams / Facebook group-ийн оронд)', () => {
  let postId = 0
  test('оюутан пост оруулахгүй', async () => {
    const res = await request(app).post('/api/channel').set(as('stu')).field('title', 'Сайн байна уу')
    assert.equal(res.status, 403)
  })

  test('багш хавсралттай даалгаврын пост оруулж, оюутнууд мэдэгдэл авна', async () => {
    const noMilestone = await request(app).post('/api/channel').set(as('adv')).field('kind', 'assignment').field('title', 'I үзлэг')
    assert.equal(noMilestone.status, 400)
    const res = await request(app)
      .post('/api/channel')
      .set(as('adv'))
      .field('kind', 'assignment')
      .field('title', 'Дипломын I үзлэг')
      .field('body', 'Загварын дагуу бэлтгэнэ үү.')
      .field('milestone_id', String(insp1))
      .attach('files', await docx('Загвар'), 'Загвар.docx')
    assert.equal(res.status, 201, JSON.stringify(res.body))
    postId = res.body.post.id
    const notes = await request(app).get('/api/notifications').set(as('stu2'))
    assert.ok(notes.body.notifications.some((n: { kind: string }) => n.kind === 'post'))
  })

  test('оюутан постон дээр өөрийн илгээмж, AI хувь, оноогоо харна', async () => {
    const res = await request(app).get('/api/channel').set(as('stu'))
    assert.equal(res.status, 200)
    const post = res.body.posts.find((p: { id: number }) => p.id === postId)
    assert.equal(post.attachments.length, 1)
    assert.equal(post.my_submission.ai_status, 'done')
    assert.ok(post.my_submission.ai_percent > 0)
    assert.equal(post.my_submission.points, 8)
    assert.equal(post.stats, null, 'оюутанд нийт статистик харагдахгүй')
  })

  test('багш постон дээр илгээсэн, үнэлсэн тоог харна', async () => {
    const res = await request(app).get('/api/channel').set(as('adv'))
    const post = res.body.posts.find((p: { id: number }) => p.id === postId)
    assert.equal(post.stats.submitted_count, 1)
    assert.equal(post.stats.graded_by_me, 1)
  })

  test('оюутан сэтгэгдэл бичиж, таалагдлаа дарна', async () => {
    const c = await request(app).post(`/api/channel/${postId}/comments`).set(as('stu')).send({ body: 'Ойлголоо, баярлалаа.' })
    assert.equal(c.status, 201)
    const r1 = await request(app).post(`/api/channel/${postId}/react`).set(as('stu'))
    assert.deepEqual(r1.body, { reacted: true, reaction_count: 1 })
    const r2 = await request(app).post(`/api/channel/${postId}/react`).set(as('stu'))
    assert.deepEqual(r2.body, { reacted: false, reaction_count: 0 })
    const list = await request(app).get(`/api/channel/${postId}/comments`).set(as('adv'))
    assert.equal(list.body.comments.length, 1)
  })

  test('өөр багш бусдын постыг устгахгүй, тэнхим устгана', async () => {
    const denied = await request(app).delete(`/api/channel/${postId}`).set(as('adv2'))
    assert.equal(denied.status, 403)
    const ok = await request(app).delete(`/api/channel/${postId}`).set(as('sec'))
    assert.equal(ok.status, 204)
  })
})

describe('Дүнгийн тайлан ба статистик (Excel-ийн оронд)', () => {
  test('шалгуур тус бүрийн хүснэгт үнэлэгч бүрийн оноог харуулна', async () => {
    const res = await request(app).get(`/api/gradebook/criteria?milestone_id=${insp1}`).set(as('sec'))
    assert.equal(res.status, 200)
    assert.equal(res.body.rows.length, 2)
    const adv = res.body.rows.find((r: { evaluator_name: string }) => r.evaluator_name === 'Тест adv')
    assert.equal(adv.scores[String(crit[0])], 5)
    assert.equal(adv.total, 9)
  })

  test('статистик: дундаж оноо, илгээлт, багшийн дундаж хувь', async () => {
    const res = await request(app).get('/api/gradebook/stats').set(as('sec'))
    assert.equal(res.status, 200)
    assert.equal(res.body.milestones[0].avg_points, 8)
    assert.equal(res.body.milestones[0].submitted_count, 1)
    assert.equal(res.body.evaluators.length, 2)
    assert.equal(res.body.ai_vs_teacher.length, 1)
  })

  test('.xlsx файл татагдана, оюутанд хориотой', async () => {
    const res = await request(app).get('/api/gradebook/export.xlsx').set(as('sec')).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []
      r.on('data', (c: Buffer) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    assert.equal(res.status, 200)
    assert.equal((res.body as Buffer).subarray(0, 2).toString(), 'PK')
    const book = await JSZip.loadAsync(res.body as Buffer)
    assert.ok(Object.keys(book.files).some((f) => f.startsWith('xl/worksheets/sheet3')), '3 хуудастай')
    const denied = await request(app).get('/api/gradebook/export.xlsx').set(as('stu'))
    assert.equal(denied.status, 403)
  })
})

describe('Багш нарын лавлах', () => {
  test('оюутан удирдагч сонгохдоо багш нарын судалгааны чиглэлийг харна', async () => {
    await db.tx({ userId: null, role: 'secretary' }, (q) =>
      q.query(`update users set degree = 'Ph.D', research = array['Өгөгдлийн шинжилгээ'], courses = array['Мэдээллийн систем'] where id = $1`, [ids.adv]),
    )
    const res = await request(app).get('/api/teachers').set(as('stu'))
    assert.equal(res.status, 200)
    const t = res.body.teachers.find((x: { id: number }) => x.id === ids.adv)
    assert.deepEqual(t.research, ['Өгөгдлийн шинжилгээ'])
    assert.equal(t.has_photo, false)
    assert.ok(!res.body.teachers.some((x: { role: string }) => x.role === 'student'))
    const photo = await request(app).get(`/api/people/${ids.adv}/photo`).set(as('stu'))
    assert.equal(photo.status, 404)
  })
})

describe('Зөвхөн багш нарт харагдах сэдэв (Excel-ээс оруулсан)', () => {
  let hidden = 0
  before(async () => {
    const { rows } = await db.tx({ userId: null, role: 'secretary' }, (q) =>
      q.query<{ id: number }>(
        `insert into topics (academic_year_id, proposed_by, title, thesis_type, status, staff_only, selected_students)
         values ((select id from academic_years where is_active), $1, 'Нууц сэдвийн жишээ', 'development', 'taken', true, 'О.Оюутан') returning id`,
        [ids.adv],
      ),
    )
    hidden = rows[0].id
  })

  test('оюутан жагсаалтад харахгүй, дэлгэрэнгүйг нээж чадахгүй', async () => {
    const list = await request(app).get('/api/topics').set(as('stu2'))
    assert.ok(!list.body.topics.some((t: { id: number }) => t.id === hidden))
    const one = await request(app).get(`/api/topics/${hidden}`).set(as('stu2'))
    assert.equal(one.status, 403)
  })

  test('багш, эрхлэгч, нарийн бичиг харж, сонгосон оюутны нэрийг үзнэ', async () => {
    for (const k of ['adv2', 'head', 'sec']) {
      const list = await request(app).get('/api/topics').set(as(k))
      const t = list.body.topics.find((x: { id: number }) => x.id === hidden)
      assert.ok(t, `${k} харах ёстой`)
      assert.equal(t.selected_students, 'О.Оюутан')
      assert.equal(t.staff_only, true)
    }
  })
})

describe('Оюутанд бусдын сонголт нууцлагдана', () => {
  test('өөр оюутны сонгосон сэдэв жагсаалтад огт харагдахгүй; зөвхөн сонгох боломжтой сэдэв очно', async () => {
    const other = await request(app).get('/api/topics').set(as('stu2'))
    assert.equal(other.body.topics.find((x: { id: number }) => x.id === topicId), undefined)
    // Өөрийнхөөс бусад бүх сэдэв сонгогдоогүй байна
    for (const x of other.body.topics as { is_mine: boolean; is_taken: boolean }[]) if (!x.is_mine) assert.equal(x.is_taken, false)
    const mine = await request(app).get('/api/topics').set(as('stu'))
    const m = mine.body.topics.find((x: { id: number }) => x.id === topicId)
    assert.equal(m.is_mine, true)
    assert.equal(m.members.length, 1)
  })
})
