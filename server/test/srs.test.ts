// Системийн шаардлага v2 (SRS 2.0) — регрессийн тест RT-01…RT-14 ба гол хүлээн авах нөхцөл (migration 010)
// Ажиллуулах: npm run test:api
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { ANONYMOUS, createPgliteDatabase, type Database, type Queryable, type Role } from '../src/db/index.ts'
import { migrate } from '../src/db/connect.ts'
import { createAiQueue, type AiQueue } from '../src/ai/analyze.ts'
import { hashPassword } from '../src/auth/tokens.ts'
import { createDbLoginLimiter } from '../src/auth/loginLimiter.ts'
import { preDefenseSuggestion, reviewerSuggestions } from '../src/routes/process.ts'

const PASS = 'TestPass-2026'
let uploadDir: string
let db: Database
let ai: AiQueue
let app: ReturnType<typeof createApp>
const ids: Record<string, number> = {}
const tokens: Record<string, string> = {}
const ms: Record<string, number> = {}
const crit: Record<string, number[]> = {}
const P: Record<string, number> = {}
let yearId = 0
const sys = { userId: null, role: 'secretary' as const }
const as = (key: string) => ({ Authorization: `Bearer ${tokens[key]}` })

async function addUser(key: string, role: Role, code: string | null = null) {
  const hash = await hashPassword(PASS, 4)
  const { rows } = await db.tx(ANONYMOUS, (q) =>
    q.query<{ id: number }>(`insert into users (email, password_hash, full_name, role, student_code) values ($1,$2,$3,$4,$5) returning id`, [
      `${key}@srs.test.mn`,
      hash,
      `Тест ${key}`,
      role,
      code,
    ]),
  )
  ids[key] = rows[0].id
}

async function login(key: string, password = PASS) {
  return request(app).post('/api/auth/login').send({ email: `${key}@srs.test.mn`, password })
}

/** Үнэлгээчийн нийт оноо (60-аас) — хоёр шалгуурт тэнцүү хуваана, 0.5-ын алхамтай */
async function evaluate(q: Queryable, project: string, milestone: string, evaluator: string, total: number) {
  const e = await q.query<{ id: number }>(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3) returning id`, [
    P[project],
    ms[milestone],
    ids[evaluator],
  ])
  const first = Math.round(total) / 2 // бүхэл тоог хоёр 0.5-ын алхамтай хэсэгт
  await q.query(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,$3),($1,$4,$5)`, [
    e.rows[0].id,
    crit[milestone][0],
    first,
    crit[milestone][1],
    total - first,
  ])
  await q.query(`update evaluations set status = 'submitted' where id = $1`, [e.rows[0].id])
}

async function points(project: string, milestone: string) {
  const { rows } = await db.tx(sys, (q) =>
    q.query<{ points: string | null; status: string; quorum: number; evaluator_count: number }>(
      `select points, status, quorum, evaluator_count from v_milestone_scores where project_id = $1 and milestone_id = $2`,
      [P[project], ms[milestone]],
    ),
  )
  return rows[0]
}

async function sqlError(fn: (q: Queryable) => Promise<unknown>): Promise<{ code?: string; message: string } | null> {
  try {
    await db.tx(sys, fn)
    return null
  } catch (e) {
    return e as { code?: string; message: string }
  }
}

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), 'dtpms-srs-'))
  const config = loadConfig({ JWT_SECRET: 'test-secret-0123456789-abcdefghijklmnop', BCRYPT_COST: '4', UPLOAD_DIR: uploadDir, AI_ENGINE: 'heuristic' })
  db = await createPgliteDatabase()
  await migrate(db)
  for (const [k, r, c] of [
    ['sec', 'secretary', null],
    ['head', 'head', null],
    ['adv', 'advisor', null],
    ['t1', 'advisor', null],
    ['t2', 'advisor', null],
    ['t3', 'advisor', null],
    ['t4', 'advisor', null],
    ['s1', 'student', 'B23FA1001'],
    ['s2', 'student', 'B23FA1002'],
    ['s3', 'student', 'B23FA1003'],
    ['s4', 'student', 'B23FA1004'],
    ['s5', 'student', 'B23FA1005'],
  ] as [string, Role, string | null][])
    await addUser(k, r, c)

  await db.tx(sys, async (q) => {
    // Идэвхгүй үүсгээд жингийн нийлбэр 100 болсны дараа идэвхжүүлнэ (FR-TOH-02)
    yearId = (await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2026-2027',1,'2026-09-01','2027-01-31',false) returning id`)).rows[0].id
    for (const [code, name, order, max] of [
      ['insp1', 'I үзлэг', 1, 10],
      ['insp2', 'II үзлэг', 2, 10],
      ['insp3', 'III үзлэг', 3, 10],
      ['pre_defense', 'Урьдчилсан хамгаалалт', 4, 10],
      ['review', 'Шүүмж', 5, 20],
      ['final_defense', 'Жинхэнэ хамгаалалт', 6, 40],
    ] as [string, string, number, number][]) {
      ms[code] = (
        await q.query<{ id: number }>(`insert into milestones (academic_year_id, code, name, sort_order, max_score, is_open) values ($1,$2,$3,$4,$5,true) returning id`, [
          yearId,
          code,
          name,
          order,
          max,
        ])
      ).rows[0].id
      crit[code] = []
      if (code === 'review') continue
      for (let i = 1; i <= 2; i++) {
        crit[code].push(
          (await q.query<{ id: number }>(`insert into criteria (milestone_id, thesis_type, name, max_score, sort_order) values ($1,'development',$2,30,$3) returning id`, [ms[code], `Шалгуур ${i}`, i]))
            .rows[0].id,
        )
      }
      for (const t of ['t1', 't2', 't3', 't4']) await q.query(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [ms[code], ids[t]])
    }
    await q.query(`update academic_years set is_active = true where id = $1`, [yearId])

    const mk = async (key: string, title: string, advisor: string, students: string[]) => {
      const t = await q.query<{ id: number }>(`insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values ($1,'development',$2,$3,'open') returning id`, [
        yearId,
        title,
        ids[advisor],
      ])
      P[key] = (await q.query<{ id: number }>(`insert into projects (topic_id, academic_year_id, status) values ($1,$2,'submitted') returning id`, [t.rows[0].id, yearId])).rows[0].id
      for (const [i, s] of students.entries()) {
        await q.query(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1,$2,$3,$4)`, [P[key], yearId, ids[s], i === 0])
      }
      await q.query(`select decide_project($1,'approved',null,$2)`, [P[key], ids.head])
      await q.query(`update projects set advisor_id = $2 where id = $1`, [P[key], ids[advisor]])
    }
    await mk('p1', 'Сургалтын хуваарийн систем', 'adv', ['s1'])
    await mk('p2', 'Агуулахын бүртгэлийн систем', 'adv', ['s2'])
    await mk('p3', 'Номын сангийн систем', 'adv', ['s3', 's4'])
    await mk('p4', 'Эмнэлгийн цаг захиалга', 't1', ['s5'])
  })
  ai = createAiQueue(db, config)
  app = createApp({ db, config, ai })
  for (const k of ['sec', 'head', 'adv', 's1']) {
    const res = await login(k)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    tokens[k] = res.body.token
  }
})

after(async () => {
  await ai.idle()
  await db.close()
  await rm(uploadDir, { recursive: true, force: true })
})

describe('A-1: үе шатны оноо, квор', () => {
  test('RT-01: 33, —, 43, 35 (/60), W=10 → 6.17', async () => {
    await db.tx(sys, async (q) => {
      await evaluate(q, 'p1', 'insp1', 't1', 33)
      await q.query(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3)`, [P.p1, ms.insp1, ids.t2]) // ноорог = «—»
      await evaluate(q, 'p1', 'insp1', 't3', 43)
      await evaluate(q, 'p1', 'insp1', 't4', 35)
    })
    const r = await points('p1', 'insp1')
    assert.equal(Number(r.points), 6.17)
    assert.equal(r.evaluator_count, 3, 'ноорог үнэлгээ тоологдохгүй (NULL ≠ 0)')
    assert.equal(r.status, 'ok')
  })
  test('RT-03: —, 37, 42, — → 6.58', async () => {
    await db.tx(sys, async (q) => {
      await evaluate(q, 'p1', 'insp2', 't2', 37)
      await evaluate(q, 'p1', 'insp2', 't3', 42)
    })
    assert.equal(Number((await points('p1', 'insp2')).points), 6.58)
  })
  test('1 үнэлгээ, q=2 → үнэлсэн багшийн дундаж шууд нийт дүнд орно (квор хүлээхгүй)', async () => {
    await db.tx(sys, (q) => evaluate(q, 'p1', 'insp3', 't1', 50))
    const r = await points('p1', 'insp3')
    assert.equal(r.status, 'ok')
    assert.equal(r.quorum, 2)
    assert.equal(r.evaluator_count, 1)
    const t = await db.tx(sys, (q) => q.query<{ total_points: string }>(`select total_points from v_project_totals where project_id = $1`, [P.p1]))
    assert.equal(Number(t.rows[0].total_points), Number((12.75 + Number(r.points)).toFixed(2)), 'I, II (6.17 + 6.58) + III үзлэгийн дундаж')
  })
  test('квор тохируулбал (q=1) тэр үе шат нийт дүнд орно', async () => {
    await db.tx(sys, (q) => q.query(`update milestones set quorum = 1 where id = $1`, [ms.insp3]))
    assert.equal((await points('p1', 'insp3')).status, 'ok')
    await db.tx(sys, (q) => q.query(`update milestones set quorum = null where id = $1`, [ms.insp3]))
  })
  test('RT-05: 54, 55, 54, 55 (/60), W=40 → 36.33', async () => {
    await db.tx(sys, async (q) => {
      for (const [t, v] of [['t1', 54], ['t2', 55], ['t3', 54], ['t4', 55]] as const) await evaluate(q, 'p1', 'final_defense', t, v)
    })
    const r = await points('p1', 'final_defense')
    assert.equal(Number(r.points), 36.33)
    assert.equal(r.quorum, 3, 'эцсийн хамгаалалтын анхдагч квор 3')
  })
  test('RT-10: нэг үнэлэгч нэг үе шатанд давхар үнэлгээ өгөхгүй', async () => {
    const err = await sqlError((q) => q.query(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3)`, [P.p1, ms.insp1, ids.t1]))
    assert.equal(err?.code, '23505')
  })
})

describe('A-2: шүүмж = хувь × W', () => {
  test('RT-08: 54/60 = 90%, W=20 → 18.00', async () => {
    await db.tx(sys, (q) =>
      q.query(`insert into reviews (project_id, reviewer_id, score_percent, conclusion, status) values ($1,$2,90,'Хамгаалуулах боломжтой.','submitted')`, [P.p1, ids.t4]),
    )
    assert.equal(Number((await points('p1', 'review')).points), 18)
  })
  test('RT-06: 93%, W=10 → 9.30', async () => {
    await db.tx(sys, (q) =>
      q.query(`insert into reviews (project_id, reviewer_id, score_percent, conclusion, status) values ($1,$2,93,'Хамгаалуулах боломжтой.','submitted')`, [P.p3, ids.t4]),
    )
    // Жинг түр 10 болгоод буцаана (транзакц rollback)
    let got: number | null = null
    await db
      .tx(sys, async (q) => {
        await q.query(`update milestones set max_score = 10 where id = $1`, [ms.review])
        got = Number((await q.query<{ points: string }>(`select points from v_milestone_scores where project_id = $1 and milestone_id = $2`, [P.p3, ms.review])).rows[0].points)
        throw new Error('rollback')
      })
      .catch(() => undefined)
    assert.equal(got, 9.3)
  })
  test('RT-14: шүүмжлэгч = удирдагч бол «удирдагч бичнэ» горимгүйгээр татгалзана', async () => {
    const err = await sqlError((q) => q.query(`insert into reviews (project_id, reviewer_id) values ($1,$2)`, [P.p4, ids.t1]))
    assert.match(err?.message ?? '', /удирдагч бичнэ/)
  })
})

describe('A-3: эцсийн дүн, үсэг', () => {
  const scale = `(select letter_scale from academic_years where is_active)`
  test('RT-07: T = 89.83 → G = 90, L = A−', async () => {
    const r = await db.tx(sys, (q) => q.query<{ g: number; l: string }>(`select round(89.83::numeric)::int as g, letter_for(round(89.83::numeric), ${scale}) as l`))
    assert.deepEqual(r.rows[0], { g: 90, l: 'A-' })
  })
  test('RT-11: тоймлолт round-half-up ба шатлалын хил', async () => {
    const r = await db.tx(sys, (q) =>
      q.query<{ x: string; g: number; l: string }>(
        `select x::text, round(x)::int as g, letter_for(round(x), ${scale}) as l from unnest(array[94.5, 89.49, 59.5]::numeric[]) x`,
      ),
    )
    assert.deepEqual(
      r.rows.map((x) => [x.g, x.l]),
      [
        [95, 'A'],
        [89, 'B+'],
        [60, 'D-'],
      ],
    )
  })
  test('бүх үе шат бүрэн бол оюутан бүрт G, L гарна; дутуу бол гарахгүй', async () => {
    await db.tx(sys, async (q) => {
      for (const m of ['insp1', 'insp2', 'insp3', 'pre_defense']) {
        await evaluate(q, 'p2', m, 't1', 54)
        await evaluate(q, 'p2', m, 't2', 51)
      }
      for (const t of ['t1', 't2', 't3'] as const) await evaluate(q, 'p2', 'final_defense', t, 57)
      await q.query(`insert into reviews (project_id, reviewer_id, score_percent, conclusion, status) values ($1,$2,95,'Хамгаалуулах боломжтой.','submitted')`, [P.p2, ids.t4])
    })
    const g = await db.tx(sys, (q) =>
      q.query<{ student_id: number; total_points: string; final_score: number | null; letter: string | null }>(
        `select student_id, total_points, final_score, letter from v_student_grades where project_id = any($1::bigint[]) order by project_id`,
        [[P.p1, P.p2]],
      ),
    )
    const p1 = g.rows.find((r) => r.student_id === ids.s1)!
    const p2 = g.rows.find((r) => r.student_id === ids.s2)!
    assert.equal(p1.final_score, null, 'p1-д урьдчилсан хамгаалалт, III үзлэг дутуу')
    // (54+51)/2/60 × 10 = 8.75 × 4 = 35; 57/60 × 40 = 38; 95% × 20 = 19 → T = 92
    assert.equal(Number(p2.total_points), 92)
    assert.equal(p2.final_score, 92)
    assert.equal(p2.letter, 'A-')
  })
  test('FR-DUN-03: тохируулга Δ — Δmax = 0 бол идэвхгүй, хязгаартай, шалтгаантай', async () => {
    const off = await request(app).put('/api/gradebook/adjustments').set(as('head')).send({ project_id: P.p2, student_id: ids.s2, delta: 1, reason: 'Комиссын шийдвэр' })
    assert.equal(off.status, 400)
    assert.match(off.body.error.message, /идэвхгүй/)
    const set = await request(app).patch('/api/years/active').set(as('head')).send({ adjust_max: 2 })
    assert.equal(set.status, 204, JSON.stringify(set.body))
    const tooBig = await request(app).put('/api/gradebook/adjustments').set(as('head')).send({ project_id: P.p2, student_id: ids.s2, delta: 2.5, reason: 'Комиссын шийдвэр' })
    assert.equal(tooBig.status, 400)
    const noReason = await request(app).put('/api/gradebook/adjustments').set(as('head')).send({ project_id: P.p2, student_id: ids.s2, delta: 1 })
    assert.equal(noReason.status, 400)
    const bySec = await request(app).put('/api/gradebook/adjustments').set(as('sec')).send({ project_id: P.p2, student_id: ids.s2, delta: -2, reason: 'Комиссын шийдвэр' })
    assert.equal(bySec.status, 403, 'зөвхөн эрхлэгч')
    const ok = await request(app).put('/api/gradebook/adjustments').set(as('head')).send({ project_id: P.p2, student_id: ids.s2, delta: -2, reason: 'Комиссын шийдвэр' })
    assert.equal(ok.status, 204, JSON.stringify(ok.body))
    const g = await db.tx(sys, (q) => q.query<{ final_score: number; letter: string }>(`select final_score, letter from v_student_grades where student_id = $1`, [ids.s2]))
    assert.deepEqual(g.rows[0], { final_score: 90, letter: 'A-' })
    const audit = await db.tx(sys, (q) => q.query<{ n: number }>(`select count(*)::int n from audit_log where table_name = 'grade_adjustments'`))
    assert.ok(audit.rows[0].n >= 1, 'тохируулга аудитад бүртгэгдэнэ')
  })
})

describe('Оноо оруулах дүрэм', () => {
  test('RT-12: 7.3 (алхам биш), 30.5 (дээд 30-аас их), −1 бүгд татгалзана', async () => {
    const e = await db.tx(sys, (q) =>
      q.query<{ id: number }>(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3) returning id`, [P.p3, ms.insp1, ids.t1]),
    )
    for (const v of [7.3, 30.5, -1]) {
      const err = await sqlError((q) => q.query(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,$3)`, [e.rows[0].id, crit.insp1[0], v]))
      assert.ok(err, `${v} оноо татгалзах ёстой`)
    }
    const ok = await sqlError((q) => q.query(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,7.5)`, [e.rows[0].id, crit.insp1[0]]))
    assert.equal(ok, null)
  })
  test('RT-09: жингийн нийлбэр 105 бол улирлыг идэвхжүүлэхгүй', async () => {
    const err = await sqlError(async (q) => {
      const y = await q.query<{ id: number }>(`insert into academic_years (name, semester, start_date, end_date) values ('2027-2028',1,'2027-09-01','2028-01-31') returning id`)
      await q.query(`insert into milestones (academic_year_id, code, name, sort_order, max_score) values ($1,'insp1','I',1,65),($1,'final_defense','Х',2,40)`, [y.rows[0].id])
      await q.query(`update academic_years set is_active = false where id = $1`, [yearId])
      await q.query(`update academic_years set is_active = true where id = $1`, [y.rows[0].id])
    })
    assert.match(err?.message ?? '', /Жингийн нийлбэр 100 байх ёстой \(одоо 105\)/)
  })
})

describe('A-4, A-6: урьдчилсан хамгаалалтын санал, шүүмжлэгчийн хуваарилалт', () => {
  test('p = U / ΣW (I–III + урьдчилсан) ≥ θ', async () => {
    const s = await db.tx(sys, (q) => preDefenseSuggestion(q, P.p2))
    assert.ok(s)
    assert.equal(s.w, 40)
    assert.equal(s.u, 35)
    assert.equal(s.p, 0.875)
    assert.equal(s.complete, true)
    assert.equal(s.suggestion, 'passed')
  })
  test('AC-14: бүрэн мэдээлэлтэй саналаас өөр шийдвэрт тайлбар заавал', async () => {
    const res = await request(app).post(`/api/projects/${P.p2}/pre-defense`).set(as('sec')).send({ result: 'failed' })
    assert.equal(res.status, 400)
    const ok = await request(app).post(`/api/projects/${P.p2}/pre-defense`).set(as('sec')).send({ result: 'passed' })
    assert.equal(ok.status, 204, JSON.stringify(ok.body))
    const row = await db.tx(sys, (q) => q.query<{ pre_defense_suggestion: string }>(`select pre_defense_suggestion from projects where id = $1`, [P.p2]))
    assert.equal(row.rows[0].pre_defense_suggestion, 'passed', 'санал шийдвэртэй хамт хадгалагдана')
  })
  test('A-6: удирдагчийг хасаж, ачаалал багатай багшид санал болгоно', async () => {
    await db.tx(sys, (q) => q.query(`update projects set pre_defense_result = 'passed' where id = $1`, [P.p4]))
    const rows = await db.tx(sys, (q) => reviewerSuggestions(q, yearId))
    const s = rows.find((r) => r.project_id === P.p4)
    assert.ok(s)
    assert.notEqual(s.reviewer_id, ids.t1, 'удирдагч өөрөө шүүмжлэгч болохгүй')
    assert.notEqual(s.reviewer_id, ids.t4, '3 шүүмжтэй багшийг сонгохгүй')
  })
})

describe('A-8: цагийн тооцоо', () => {
  test('RT-13: 3 шүүмж → 0.6; удирдагч 4 оюутан → 4.0', async () => {
    await db.tx(sys, (q) =>
      q.query(`update reviews set status = 'submitted', score_percent = coalesce(score_percent, 90), conclusion = 'Хамгаалуулна.' where project_id = $1`, [P.p1]),
    )
    const res = await request(app).get('/api/gradebook/workload').set(as('head'))
    assert.equal(res.status, 200, JSON.stringify(res.body))
    const t4 = res.body.teachers.find((t: { teacher_id: number }) => t.teacher_id === ids.t4)
    const adv = res.body.teachers.find((t: { teacher_id: number }) => t.teacher_id === ids.adv)
    assert.deepEqual(t4.credits.review, { count: 3, credit: 0.6 })
    assert.deepEqual(adv.credits.advisor, { count: 4, credit: 4 })
  })
})

describe('Нэвтрэлт: түгжээ (FR-USR-02), нууц үг сэргээх (FR-USR-03)', () => {
  test('15 минутад 5 буруу оролдлого → түгжинэ (өгөгдлийн санд)', async () => {
    const limiter = createDbLoginLimiter(db)
    const key = 'lock@srs.test.mn'
    for (let i = 0; i < 4; i++) await limiter.fail(key)
    assert.equal(await limiter.isLocked(key), 0)
    await limiter.fail(key)
    const left = await limiter.isLocked(key)
    assert.ok(left > 14 * 60 && left <= 15 * 60, `үлдсэн ${left} сек`)
    await limiter.reset(key)
    assert.equal(await limiter.isLocked(key), 0)
  })
  test('API: 5 буруу нууц үгийн дараа зөв нууц үгээр ч 429', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await login('s5', 'wrong-password')).status, 401)
    assert.equal((await login('s5')).status, 429)
  })
  test('сэргээх холбоос 30 минут, нэг удаа; бүртгэлгүй имэйлд ижил хариу', async () => {
    const unknown = await request(app).post('/api/auth/forgot').send({ email: 'nobody@srs.test.mn' })
    assert.equal(unknown.status, 204)
    const res = await request(app).post('/api/auth/forgot').send({ email: 's5@srs.test.mn' })
    assert.equal(res.status, 204)
    const mail = await db.tx(sys, (q) => q.query<{ body_html: string }>(`select body_html from email_outbox where kind = 'password_reset' order by id desc limit 1`))
    const link = JSON.parse(mail.rows[0].body_html).link as string
    const token = link.split('#token=')[1]
    const stored = await db.tx(sys, (q) => q.query<{ n: number; ttl: number }>(`select count(*)::int n, max(extract(epoch from expires_at - created_at))::int ttl from password_resets where token_hash = $1`, [token]))
    assert.equal(stored.rows[0].n, 0, 'токен өөрөө биш, зөвхөн хэш хадгалагдана')
    const ok = await request(app).post('/api/auth/reset').send({ token, new_password: 'NewPass-2026' })
    assert.equal(ok.status, 204, JSON.stringify(ok.body))
    assert.equal((await login('s5', 'NewPass-2026')).status, 200, 'шинэ нууц үгээр нэвтэрч, түгжээ арилна')
    const again = await request(app).post('/api/auth/reset').send({ token, new_password: 'Another-2026' })
    assert.equal(again.status, 400)
    const ttl = await db.tx(sys, (q) => q.query<{ ttl: number }>(`select max(extract(epoch from expires_at - created_at))::int ttl from password_resets`))
    assert.equal(ttl.rows[0].ttl, 30 * 60)
  })
})

describe('Дүн батлах, түгжих, сургалтын албаны файл', () => {
  test('батлахаас өмнө сургалтын албаны CSV гаргахгүй', async () => {
    const res = await request(app).get('/api/gradebook/registrar.csv').set(as('head'))
    assert.equal(res.status, 409)
  })
  test('AC-20: батлагдсан дүнд хамаарах оноо, шүүмж, тохируулга засагдахгүй', async () => {
    assert.equal((await request(app).post('/api/gradebook/check').set(as('sec'))).status, 204)
    const ap = await request(app).post('/api/gradebook/approve').set(as('head'))
    assert.equal(ap.status, 204, JSON.stringify(ap.body))
    const err = await sqlError((q) => q.query(`update evaluation_scores set score = 20 where criterion_id = $1`, [crit.insp1[0]]))
    assert.equal(err?.code, '42501')
    const adj = await request(app).put('/api/gradebook/adjustments').set(as('head')).send({ project_id: P.p2, student_id: ids.s2, delta: 1, reason: 'Дахин засах' })
    assert.equal(adj.status, 403)
    const settings = await request(app).patch('/api/years/active').set(as('head')).send({ adjust_max: 5 })
    assert.equal(settings.status, 409, 'батлагдсан үед дүнгийн тохиргоо түгжээтэй')
  })
  test('сургалтын албаны CSV: BOM, зөвхөн эцсийн дүнтэй оюутан', async () => {
    const res = await request(app).get('/api/gradebook/registrar.csv').set(as('head')).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []
      r.on('data', (c: Buffer) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    assert.equal(res.status, 200)
    const buf = res.body as Buffer
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf])
    const text = buf.toString('utf8')
    assert.match(text, /B23FA1002/)
    assert.match(text, /A-/)
    assert.doesNotMatch(text, /B23FA1001/, 'дутуу үе шаттай оюутан орохгүй')
  })
  test('дахин нээхэд шалтгаан заавал, аудитад бүртгэгдэнэ', async () => {
    assert.equal((await request(app).post('/api/gradebook/reopen').set(as('head')).send({})).status, 400)
    const ok = await request(app).post('/api/gradebook/reopen').set(as('head')).send({ reason: 'III үзлэгийн оноо буруу орсон' })
    assert.equal(ok.status, 204, JSON.stringify(ok.body))
    const err = await sqlError((q) => q.query(`update evaluation_scores set score = 20 where criterion_id = $1`, [crit.insp1[0]]))
    assert.equal(err, null, 'нээсний дараа засна')
  })
})

describe('Нарийн бичгийн самбар, бэлтгэл (FR-HYN-03, FR-BEL)', () => {
  test('20 ажлын төлөв өгөгдлөөс', async () => {
    const res = await request(app).get('/api/secretary/board').set(as('sec'))
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.tasks.length, 20)
    const t11 = res.body.tasks.find((t: { no: number }) => t.no === 11)
    assert.match(t11.detail, /томилогдсон/)
    assert.equal((await request(app).get('/api/secretary/board').set(as('adv'))).status, 403)
  })
  test('Turnitin бүртгэхэд бэлтгэлийн нөхцөл биелнэ; оюутан өөрийнхөө жагсаалтыг харна', async () => {
    const bad = await request(app).post(`/api/projects/${P.p2}/plagiarism`).set(as('sec')).send({ similarity_pct: 120 })
    assert.equal(bad.status, 400)
    const ok = await request(app).post(`/api/projects/${P.p2}/plagiarism`).set(as('sec')).send({ similarity_pct: 12.5 })
    assert.equal(ok.status, 204)
    const r = await request(app).get('/api/secretary/readiness').set(as('sec'))
    const row = r.body.rows.find((x: { project_id: number }) => x.project_id === P.p2)
    assert.equal(row.plagiarism_checked, true)
    assert.equal(row.similarity_pct, 12.5)
    assert.equal(row.ready, false, 'эцсийн материал, тодорхойлолт дутуу')
    const own = await request(app).get(`/api/projects/${P.p1}/readiness`).set(as('s1'))
    assert.equal(own.status, 200)
    const other = await request(app).get(`/api/projects/${P.p2}/readiness`).set(as('s1'))
    assert.equal(other.status, 403)
  })
})

describe('Логикийн засвар (2026-12-03)', () => {
  test('огноон харьцуулалт Улаанбаатарын цагаар (TimeZone)', async () => {
    const { rows } = await db.tx(sys, (q) => q.query<{ tz: string }>(`select current_setting('TimeZone') as tz`))
    assert.equal(rows[0].tz, 'Asia/Ulaanbaatar')
  })

  test('оноогүй шүүмжийг илгээхэд талбарын алдаа буцаана', async () => {
    await db.tx(sys, async (q) => {
      await q.query(`delete from reviews where project_id = $1`, [P.p4])
      await q.query(`insert into reviews (project_id, reviewer_id, status) values ($1, $2, 'draft')`, [P.p4, ids.t2])
    })
    const noScore = await request(app).put(`/api/projects/${P.p4}/review`).set(as('sec')).send({ conclusion: 'Хамгаалуулна.', submit: true })
    assert.equal(noScore.status, 400)
    assert.ok(noScore.body.error.fields.score_percent)
    await db.tx(sys, (q) => q.query(`delete from reviews where project_id = $1`, [P.p4]))
  })

  test('тулгасны дараа оноо өөрчлөгдвөл тулгалт хүчингүй; үе шатны жинг тулгасан үед өөрчлөхгүй', async () => {
    assert.equal((await request(app).post('/api/gradebook/check').set(as('sec'))).status, 204)
    const w = await request(app).patch(`/api/milestones/${ms.insp1}`).set(as('head')).send({ max_score: 15 })
    assert.equal(w.status, 409)
    await db.tx(sys, (q) => q.query(`update evaluation_scores set score = 19 where criterion_id = $1`, [crit.insp1[0]]))
    const { rows } = await db.tx(sys, (q) => q.query<{ grades_status: string }>(`select grades_status from academic_years where is_active`))
    assert.equal(rows[0].grades_status, 'open', 'тулгасан тоо өөрчлөгдсөн тул дахин тулгана')
    assert.equal((await request(app).post('/api/gradebook/approve').set(as('head'))).status, 409, 'тулгаагүй дүнг батлахгүй')
  })

  test('Excel-ээр оюутан сонгосон сэдвийг өөр оюутан API-аар сонгохгүй', async () => {
    await addUser('s6', 'student', 'B23FA1006')
    const token = (await login('s6')).body.token as string
    const t = await db.tx(sys, (q) =>
      q.query<{ id: number }>(
        `insert into topics (academic_year_id, thesis_type, title, proposed_by, status, selected_students) values ($1, 'development', 'Excel-ээр сонгогдсон сэдэв', $2, 'open', 'Б.Бат') returning id`,
        [yearId, ids.t1],
      ),
    )
    const res = await request(app).post('/api/projects').set({ Authorization: `Bearer ${token}` }).send({ topic_id: t.rows[0].id })
    assert.equal(res.status, 409)
  })
})
