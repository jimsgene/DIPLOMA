// Тэнхимийн бодит процесс (As-Is BPMN, нарийн бичгийн даргын ажлын дараалал): migration 006–007
// Ажиллуулах: npm run test:api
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
import { runReminders } from '../src/lib/reminders.ts'
import { titleSimilarity } from '../src/lib/similarity.ts'

const PASS = 'TestPass-2026'
let uploadDir: string
let db: Database
let ai: AiQueue
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}
const tokens: Record<string, string> = {}
const ms: Record<string, number> = {}
const crit: Record<string, number[]> = {}
let projectId = 0
let yearId = 0

async function addUser(key: string, role: Role, code: string | null = null) {
  const hash = await hashPassword(PASS, 4)
  const { rows } = await db.tx(ANONYMOUS, (q) =>
    q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ($1,$2,$3,$4,$5) returning id`, [
      `${key}@test.mn`, hash, `Тест ${key}`, role, code,
    ]),
  )
  ids[key] = rows[0].id
}
async function login(key: string) {
  const res = await request(app).post('/api/auth/login').send({ email: `${key}@test.mn`, password: PASS })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  tokens[key] = res.body.token
  return res.body
}
const as = (key: string) => ({ Authorization: `Bearer ${tokens[key]}` })
const sys = { userId: null, role: 'secretary' as const }

async function docx(text: string) {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`)
  return zip.generateAsync({ type: 'nodebuffer' })
}

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), 'dtpms-proc-'))
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', UPLOAD_DIR: uploadDir, AI_ENGINE: 'heuristic' })
  db = await createPgliteDatabase()
  await migrate(db)
  for (const [k, r, c] of [
    ['admin', 'secretary', null], ['head', 'head', null], ['adv', 'advisor', null], ['gund', 'advisor', null], ['adv3', 'advisor', null],
    ['stu', 'student', 'B23FA0001'], ['stu2', 'student', 'B23FA0002'],
  ] as [string, Role, string | null][]) await addUser(k, r, c)
  const today = new Date()
  const inDays = (d: number) => new Date(today.getTime() + d * 86400000).toISOString().slice(0, 10)
  await db.tx(sys, async (q) => {
    yearId = (await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',true) returning id`)).rows[0].id
    for (const [code, name, order, max, due] of [
      ['insp1', 'I үзлэг', 1, 10, inDays(2)], ['pre_defense', 'Урьдчилсан хамгаалалт', 4, 20, inDays(10)],
      ['review', 'Шүүмж', 5, 10, inDays(20)], ['final_defense', 'Жинхэнэ хамгаалалт', 6, 40, inDays(25)],
    ] as [string, string, number, number, string][]) {
      ms[code] = (await q.query<{ id: number }>(`insert into milestones (academic_year_id, code, name, sort_order, max_score, due_date) values ($1,$2,$3,$4,$5,$6) returning id`, [yearId, code, name, order, max, due])).rows[0].id
      crit[code] = []
      if (code === 'review') continue
      for (let i = 1; i <= 2; i++) {
        crit[code].push((await q.query<{ id: number }>(`insert into criteria (milestone_id, thesis_type, name, max_score, sort_order) values ($1,'development',$2,5,$3) returning id`, [ms[code], `Шалгуур ${i}`, i])).rows[0].id)
      }
    }
    const t = await q.query<{ id: number }>(`insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values ($1,'development','Номын сангийн захиалгын систем',$2,'open') returning id`, [yearId, ids.adv])
    projectId = (await q.query<{ id: number }>(`insert into projects (topic_id, academic_year_id, status) values ($1,$2,'submitted') returning id`, [t.rows[0].id, yearId])).rows[0].id
    await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1,$2,$3,true)`, [projectId, yearId, ids.stu])
    await q.query(`select decide_project($1,'approved',null,$2)`, [projectId, ids.head])
    await q.query(`update projects set advisor_id = $2 where id = $1`, [projectId, ids.adv])
    for (const code of ['insp1', 'pre_defense', 'final_defense']) await q.query(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [ms[code], ids.adv3])
  })
  ai = createAiQueue(db, config)
  app = createApp({ db, config, ai })
  for (const k of Object.keys(ids)) await login(k)
})
after(async () => {
  await ai.idle()
  await db.close()
  await rm(uploadDir, { recursive: true, force: true })
})

describe('Төгсөлтийн нарийн бичиг (эрхлэгч томилно)', () => {
  test('энгийн багш нарийн бичиг томилохгүй', async () => {
    const res = await request(app).patch('/api/years/active').set(as('adv')).send({ secretary_id: ids.gund })
    assert.equal(res.status, 403)
  })
  test('эрхлэгч томилоход тэр багш нарийн бичгийн эрхээр ажиллана', async () => {
    const res = await request(app).patch('/api/years/active').set(as('head')).send({ secretary_id: ids.gund })
    assert.equal(res.status, 204, JSON.stringify(res.body))
    const me = await request(app).get('/api/auth/me').set(as('gund'))
    assert.equal(me.body.user.role, 'advisor')
    assert.equal(me.body.user.acting_role, 'secretary')
    const users = await request(app).get('/api/users').set(as('gund'))
    assert.equal(users.status, 200, 'нарийн бичгийн эрхтэй хуудас нээгдэнэ')
    const meta = await request(app).get('/api/meta').set(as('stu'))
    assert.equal(meta.body.year.secretary_name, 'Тест gund')
  })
  test('томилогдсон нарийн бичиг өөрийгөө солихгүй', async () => {
    const res = await request(app).patch('/api/years/active').set(as('gund')).send({ secretary_id: ids.adv3 })
    assert.equal(res.status, 403)
  })
})

describe('Ажлын төлөвлөгөө (оюутан → удирдагч батална)', () => {
  test('оюутан илгээж, удирдагч батална', async () => {
    const put = await request(app).put(`/api/projects/${projectId}/plan`).set(as('stu')).send({ items: [{ title: 'Байгууллагын шинжилгээ', due: '2026-10-20' }], submit: true })
    assert.equal(put.status, 200, JSON.stringify(put.body))
    assert.equal(put.body.plan.status, 'submitted')
    const other = await request(app).post(`/api/projects/${projectId}/plan/decision`).set(as('adv3')).send({ decision: 'approved' })
    assert.equal(other.status, 403, 'өөр багш батлахгүй')
    const ok = await request(app).post(`/api/projects/${projectId}/plan/decision`).set(as('adv')).send({ decision: 'approved' })
    assert.equal(ok.status, 204)
    const plan = await request(app).get(`/api/projects/${projectId}/plan`).set(as('stu'))
    assert.equal(plan.body.plan.status, 'approved')
  })
})

describe('Хуваарь ба протокол', () => {
  test('нэг өрөөнд давхцсан цаг хадгалагдахгүй', async () => {
    const res = await request(app).put(`/api/milestones/${ms.insp1}/schedule`).set(as('gund')).send({
      slots: [
        { project_id: projectId, starts_at: '2026-12-04T09:00:00+08:00', ends_at: '2026-12-04T09:20:00+08:00', room: 'C-205' },
        { project_id: projectId + 999, starts_at: '2026-12-04T09:10:00+08:00', ends_at: '2026-12-04T09:30:00+08:00', room: 'C-205' },
      ],
    })
    assert.equal(res.status, 409)
  })
  test('нарийн бичиг хуваарь гаргаж, оюутан өөрийн цагаа харна', async () => {
    const res = await request(app).put(`/api/milestones/${ms.insp1}/schedule`).set(as('gund')).send({
      slots: [{ project_id: projectId, starts_at: '2026-12-04T09:00:00+08:00', ends_at: '2026-12-04T09:20:00+08:00', room: 'C-205' }],
      notify: true,
    })
    assert.equal(res.status, 204, JSON.stringify(res.body))
    const mine = await request(app).get(`/api/milestones/${ms.insp1}/schedule`).set(as('stu'))
    assert.equal(mine.body.rows.length, 1)
    assert.equal(mine.body.rows[0].room, 'C-205')
    const other = await request(app).get(`/api/milestones/${ms.insp1}/schedule`).set(as('stu2'))
    assert.equal(other.body.rows.length, 0, 'өөр оюутны цагийг харахгүй')
    const notes = await request(app).get('/api/notifications').set(as('stu'))
    assert.ok(notes.body.notifications.some((n: { kind: string }) => n.kind === 'schedule'))
  })
  test('протоколыг комисс бичиж, оюутан харахгүй', async () => {
    const w = await request(app).post(`/api/projects/${projectId}/milestones/${ms.insp1}/protocol`).set(as('adv3')).send({ note: 'ER диаграмыг нормчлох зөвлөмж өгөв.' })
    assert.equal(w.status, 201)
    const s = await request(app).get(`/api/projects/${projectId}/milestones/${ms.insp1}/protocol`).set(as('stu'))
    assert.equal(s.status, 403)
    const t = await request(app).get(`/api/projects/${projectId}/milestones/${ms.insp1}/protocol`).set(as('head'))
    assert.equal(t.body.notes.length, 1)
  })
})

describe('Гадны гишүүний оноо ба урьдчилсан хамгаалалт', () => {
  test('гадны гишүүний оноог зөвхөн нарийн бичиг оруулна', async () => {
    const body = { external_evaluator: 'Б. Гадны мэргэжилтэн', scores: crit.pre_defense.map((c) => ({ criterion_id: c, score: 4 })), submit: true }
    const denied = await request(app).put(`/api/projects/${projectId}/milestones/${ms.pre_defense}/external`).set(as('adv')).send(body)
    assert.equal(denied.status, 403)
    const ok = await request(app).put(`/api/projects/${projectId}/milestones/${ms.pre_defense}/external`).set(as('gund')).send(body)
    assert.equal(ok.status, 204, JSON.stringify(ok.body))
    const page = await request(app).get(`/api/projects/${projectId}/milestones/${ms.pre_defense}`).set(as('stu'))
    assert.equal(page.body.points.points, 16, '8/10 × 20 = 16')
  })
  test('тэнцээгүй бол жинхэнэ хамгаалалтад материал, үнэлгээ авахгүй', async () => {
    const noNote = await request(app).post(`/api/projects/${projectId}/pre-defense`).set(as('gund')).send({ result: 'failed' })
    assert.equal(noNote.status, 400)
    const fail = await request(app).post(`/api/projects/${projectId}/pre-defense`).set(as('gund')).send({ result: 'failed', note: 'Програм хангамж ажиллагаагүй.' })
    assert.equal(fail.status, 204)
    const up = await request(app).post(`/api/projects/${projectId}/milestones/${ms.final_defense}/submissions`).set(as('stu')).attach('file', await docx('Эцсийн хувилбар'), 'final.docx')
    assert.equal(up.status, 400)
    assert.match(up.body.error.message, /хойшилсон/)
    const ev = await request(app).put(`/api/projects/${projectId}/milestones/${ms.final_defense}/evaluation`).set(as('adv3')).send({ scores: [] })
    assert.equal(ev.status, 400)
    const pass = await request(app).post(`/api/projects/${projectId}/pre-defense`).set(as('gund')).send({ result: 'passed' })
    assert.equal(pass.status, 204)
  })
})

describe('Шүүмж: тэнхим удирдагч эсвэл шүүмжлэгчийг сонгоно', () => {
  test('удирдагч бичихээр сонговол хугацаа нь хамгаалалтаас 3 хоногийн өмнө', async () => {
    const res = await request(app).put(`/api/projects/${projectId}/reviewer`).set(as('gund')).send({ mode: 'advisor' })
    assert.equal(res.status, 204, JSON.stringify(res.body))
    const p = await request(app).get(`/api/projects/${projectId}`).set(as('gund'))
    assert.equal(p.body.project.reviewer_id, ids.adv)
    assert.equal(p.body.project.review_by_advisor, true)
    const due = await db.tx(sys, (q) => q.query<{ ok: boolean }>(`select r.due_date = m.due_date - 3 as ok from reviews r, milestones m where r.project_id = $1 and m.id = $2`, [projectId, ms.final_defense]))
    assert.equal(due.rows[0].ok, true)
  })
  test('шүүмжлэгч горимд удирдагчийг сонгохгүй', async () => {
    const res = await request(app).put(`/api/projects/${projectId}/reviewer`).set(as('gund')).send({ mode: 'reviewer', reviewer_id: ids.adv })
    assert.equal(res.status, 400)
    const ok = await request(app).put(`/api/projects/${projectId}/reviewer`).set(as('gund')).send({ mode: 'reviewer', reviewer_id: ids.adv3 })
    assert.equal(ok.status, 204)
  })
})

describe('AI: скрипт ба гүнзгий шалгалт', () => {
  test('файл илгээхэд скриптийн шалгалт автоматаар, гүнзгий шалгалт түлхүүргүй бол ойлгомжтой алдаатай', async () => {
    const up = await request(app).post(`/api/projects/${projectId}/milestones/${ms.insp1}/submissions`).set(as('stu')).attach('file', await docx('Шалгуур 1 тайлбар '.repeat(100)), 'insp1.docx')
    assert.equal(up.status, 201, JSON.stringify(up.body))
    await ai.idle()
    const deep = await request(app).post(`/api/submissions/${up.body.submission.id}/ai-check`).set(as('stu')).send({ kind: 'deep' })
    assert.equal(deep.status, 200)
    await ai.idle()
    const page = await request(app).get(`/api/projects/${projectId}/milestones/${ms.insp1}`).set(as('stu'))
    const s = page.body.submissions[0]
    assert.equal(s.ai.status, 'done')
    assert.equal(s.ai.engine, 'heuristic')
    assert.equal(s.ai_deep.status, 'failed')
    assert.match(s.ai_deep.error, /ANTHROPIC_API_KEY/)
    // Тохиргоо дутуугаас унасан шалгалт хязгаарт тоологдохгүй
    const retry = await request(app).post(`/api/submissions/${up.body.submission.id}/ai-check`).set(as('stu')).send({ kind: 'deep' })
    assert.equal(retry.status, 200)
    await ai.idle()
  })

  test('ижил файлыг дахин шалгахгүй (кэш), оюутны гүнзгий шалгалт хязгаартай', async () => {
    const file = await docx('Ижил файл '.repeat(100))
    const a = await request(app).post(`/api/projects/${projectId}/milestones/${ms.insp1}/submissions`).set(as('stu')).attach('file', file, 'a.docx')
    await ai.idle()
    // Багш өмнө нь Claude-аар шалгасан гэж үзье
    await db.tx(sys, (q) =>
      q.query(
        `insert into ai_checks (submission_id, kind, status, engine, model, summary, items, overall_percent, completed_at)
         values ($1, 'deep', 'done', 'claude', 'claude-opus-5-5', 'Өмнөх дүгнэлт', '[]', 70, now())`,
        [a.body.submission.id],
      ),
    )
    const b = await request(app).post(`/api/projects/${projectId}/milestones/${ms.insp1}/submissions`).set(as('stu')).attach('file', file, 'b.docx')
    await ai.idle()
    for (let i = 0; i < 2; i++) {
      const r = await request(app).post(`/api/submissions/${b.body.submission.id}/ai-check`).set(as('stu')).send({ kind: 'deep' })
      assert.equal(r.status, 200)
      await ai.idle()
    }
    const page = await request(app).get(`/api/projects/${projectId}/milestones/${ms.insp1}`).set(as('stu'))
    const sb = page.body.submissions.find((s: { id: number }) => s.id === b.body.submission.id)
    assert.equal(sb.ai_deep.status, 'done', 'кэшээс авсан')
    assert.equal(sb.ai_deep.summary, 'Өмнөх дүгнэлт')
    const over = await request(app).post(`/api/submissions/${b.body.submission.id}/ai-check`).set(as('stu')).send({ kind: 'deep' })
    assert.equal(over.status, 429, 'оюутны гүнзгий шалгалтын хязгаар')
    const teacher = await request(app).post(`/api/submissions/${b.body.submission.id}/ai-check`).set(as('adv')).send({ kind: 'deep' })
    assert.equal(teacher.status, 200, 'багшид хязгааргүй')
    await ai.idle()
  })
})

describe('Сануулга ба сэдвийн давхцал', () => {
  test('хугацаа дөхсөн, илгээгээгүй оюутанд нэг л удаа сануулна', async () => {
    await db.tx(sys, (q) => q.query(`delete from submissions where project_id = $1 and milestone_id = $2`, [projectId, ms.insp1]))
    const first = await runReminders(db)
    assert.equal(first, 1)
    const again = await runReminders(db)
    assert.equal(again, 0)
  })
  test('төстэй сэдвийг илрүүлнэ', () => {
    assert.ok(titleSimilarity('Номын сангийн захиалгын систем', 'Их сургуулийн номын сангийн захиалга, бүртгэлийн систем') >= 0.5)
    assert.ok(titleSimilarity('Номын сангийн захиалгын систем', 'Эмнэлгийн цаг захиалгын систем') < 0.5)
  })
})

describe('Дүн тулгах, батлах, сургалтын албаны тайлан', () => {
  test('нарийн бичиг тулгаж, зөвхөн эрхлэгч батална', async () => {
    const early = await request(app).post('/api/gradebook/approve').set(as('head'))
    assert.equal(early.status, 409, 'тулгаагүй бол батлахгүй')
    const check = await request(app).post('/api/gradebook/check').set(as('gund'))
    assert.equal(check.status, 204)
    const byGund = await request(app).post('/api/gradebook/approve').set(as('gund'))
    assert.equal(byGund.status, 403)
    const ok = await request(app).post('/api/gradebook/approve').set(as('head'))
    assert.equal(ok.status, 204)
    const notes = await request(app).get('/api/notifications').set(as('stu'))
    assert.ok(notes.body.notifications.some((n: { kind: string; title: string }) => n.kind === 'grades' && /батлагдлаа/.test(n.title)))
  })
  test('сургалтын албаны .xlsx ба багш нарын ачаалал', async () => {
    const x = await request(app).get('/api/gradebook/registrar.xlsx').set(as('gund')).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []
      r.on('data', (c: Buffer) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    assert.equal(x.status, 200)
    assert.equal((x.body as Buffer).subarray(0, 2).toString(), 'PK')
    const wl = await request(app).get('/api/gradebook/workload').set(as('head'))
    assert.equal(wl.status, 200)
    assert.ok(wl.body.teachers.some((t: { teacher_id: number; advised: number }) => t.teacher_id === ids.adv && t.advised === 1))
    const denied = await request(app).get('/api/gradebook/workload').set(as('adv'))
    assert.equal(denied.status, 403)
  })
})
