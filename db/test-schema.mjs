// db/schema.sql-ийг локал PGlite (PostgreSQL WASM) дээр ажиллуулж бизнес дүрэм, онооны тооцоог шалгана.
// Ажиллуулах: npm run test:schema
// Онооны жишээ тоонууд нь тэнхимийн 2025-2026 I улирлын Excel-ийн нэргүй (хувийн мэдээлэлгүй) тоо.
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const db = new PGlite()
let passed = 0
let failed = 0
const out = []
const ok = (n) => (passed++, out.push(`  ✓ ${n}`))
const bad = (n, d) => (failed++, out.push(`  ✗ ${n}\n      ${d}`))
const q = (sql, p) => db.query(sql, p)
const one = async (sql, p) => (await q(sql, p)).rows[0]

async function as(userId, role, fn) {
  await db.exec(`select set_config('app.user_id', '${userId ?? ''}', false), set_config('app.role', '${role ?? ''}', false)`)
  try {
    return await fn()
  } finally {
    await db.exec(`select set_config('app.user_id', '', false), set_config('app.role', '', false)`)
  }
}
async function expectOk(name, fn) {
  try {
    const r = await fn()
    ok(name)
    return r
  } catch (e) {
    bad(name, `алдаа гарах ёсгүй: ${e.message}`)
  }
}
async function expectErr(name, fn, re) {
  try {
    await fn()
    bad(name, 'алдаа гарах ёстой байсан')
  } catch (e) {
    if (re && !re.test(e.message)) bad(name, `өөр алдаа: ${e.message}`)
    else ok(name)
  }
}
const eq = (name, a, b) => (JSON.stringify(a) === JSON.stringify(b) ? ok(name) : bad(name, `хүлээсэн ${JSON.stringify(b)}, бодит ${JSON.stringify(a)}`))

// ------------------------------------------------------------------ schema
try {
  await db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'))
  ok('schema.sql алдаагүй үүслээ')
  for (const f of readdirSync(join(here, 'migrations')).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort()) {
    await db.exec(`begin;
${readFileSync(join(here, 'migrations', f), 'utf8')}
commit;`)
    ok(`migration ${f} алдаагүй хэрэгжлээ`)
  }
} catch (e) {
  bad('schema.sql', e.message)
  console.log(out.join('\n'))
  process.exit(1)
}
const tables = await one(`select count(*)::int n from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`)
eq('38 хүснэгт үүссэн (schema 18 + 002: 5 + 003: 4 + 006: 2 + 008: 1 + 009: 3 + 010: 3 + 011: 1 + 012: 1)', tables.n, 38)

// ------------------------------------------------------------------ seed
const user = async (email, role, name, code = null) =>
  (await one(`insert into users (email, password_hash, full_name, role, student_code) values ($1,'x',$2,$3,$4) returning id`, [email, name, role, code])).id
const SEC = await user('sec@test.mn', 'secretary', 'Нарийн бичиг')
const HEAD = await user('head@test.mn', 'head', 'Эрхлэгч')
const T1 = await user('t1@test.mn', 'advisor', 'Удирдагч')
const T2 = await user('t2@test.mn', 'advisor', 'Комисс 2')
const T3 = await user('t3@test.mn', 'advisor', 'Комисс 3')
const T4 = await user('t4@test.mn', 'advisor', 'Комисс 4')
const REV = await user('rev@test.mn', 'reviewer', 'Шүүмжлэгч')
const S1 = await user('s1@test.mn', 'student', 'Оюутан 1', 'B21FA0001')
const S2 = await user('s2@test.mn', 'student', 'Оюутан 2', 'B21FA0002')

await expectErr('имэйл том/жижиг үсгээр давхардахгүй', () => user('SEC@test.mn', 'secretary', 'Давхар'), /duplicate|users_email_uk/)
await expectErr('оюутны код жижиг үсгээр давхардахгүй (A2)', () => user('x@test.mn', 'student', 'Давхар', 'b21fa0001'), /duplicate|student_code/)
await expectErr('оюутан кодгүй бүртгэгдэхгүй', () => user('y@test.mn', 'student', 'Кодгүй'), /student_code_chk/)

const YEAR = (await one(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2025-2026',1,'2025-09-01','2026-01-31',true) returning id`)).id
await expectErr('нэг л идэвхтэй улирал байна', () =>
  q(`insert into academic_years (name, semester, start_date, end_date, is_active) values ('2025-2026',2,'2026-02-01','2026-06-30',true)`), /one_active|duplicate/)

const ms = {}
for (const [code, name, order, max] of [
  ['insp1', 'I үзлэг', 1, 10], ['insp2', 'II үзлэг', 2, 10], ['insp3', 'III үзлэг', 3, 10],
  ['pre_defense', 'Урьдчилсан хамгаалалт', 4, 20], ['review', 'Шүүмж', 5, 10], ['final_defense', 'Жинхэнэ хамгаалалт', 6, 40],
]) {
  ms[code] = (await one(`insert into milestones (academic_year_id, code, name, sort_order, max_score) values ($1,$2,$3,$4,$5) returning id`, [YEAR, code, name, order, max])).id
}
eq('онооны бүтэц нийт 100 (v_year_score_structure)', Number((await one(`select total_max from v_year_score_structure where academic_year_id=$1`, [YEAR])).total_max), 100)

const crit = {}
for (const code of ['insp1', 'final_defense']) {
  crit[code] = []
  for (let i = 1; i <= 6; i++) {
    crit[code].push((await one(`insert into criteria (milestone_id, thesis_type, name, max_score, sort_order) values ($1,'analysis_design',$2,10,$3) returning id`, [ms[code], `Ш${i}`, i])).id)
  }
}
const devCrit = (await one(`insert into criteria (milestone_id, thesis_type, name, max_score, sort_order) values ($1,'development','Хөгжүүлэлтийн шалгуур',10,1) returning id`, [ms.insp1])).id
await q(`insert into rubric_levels (criterion_id, label, min_score, max_score) values ($1,'Маш сайн',9,10),($1,'Сайн',7,8),($1,'Дунд',5,6),($1,'Хангалтгүй',0,4)`, [crit.insp1[0]])
ok('рубрикийн 4 түвшин хадгалагдлаа')

// ------------------------------------------------------------------ topic → project
const TOPIC = (await one(`insert into topics (academic_year_id, thesis_type, title, proposed_by) values ($1,'analysis_design','Тэнхимийн дипломын явцын систем',$2) returning id`, [YEAR, T1])).id
const P = (await one(`insert into projects (topic_id, academic_year_id, status) values ($1,$2,'submitted') returning id, submitted_at`, [TOPIC, YEAR]))
eq('илгээсэн огноо автоматаар бөглөгдөнө', P.submitted_at != null, true)
await expectOk('оюутан төсөлд гишүүнээр нэмэгдэнэ', () => q(`insert into project_members (project_id, academic_year_id, student_id, is_leader) values ($1,$2,$3,true)`, [P.id, YEAR, S1]))
await expectErr('Шинжилгээ-зохиомж төрөлд 2 дахь гишүүн нэмэгдэхгүй (max 1)', () =>
  q(`insert into project_members (project_id, academic_year_id, student_id) values ($1,$2,$3)`, [P.id, YEAR, S2]), /хамгийн ихдээ 1/)
await expectErr('багшийг төслийн гишүүн болгохгүй', () =>
  q(`insert into project_members (project_id, academic_year_id, student_id) values ($1,$2,$3)`, [P.id, YEAR, T2]), /оюутан/)
const TOPIC2 = (await one(`insert into topics (academic_year_id, thesis_type, title, proposed_by) values ($1,'development','Хоёр дахь сэдэв туршилт',$2) returning id`, [YEAR, T2])).id
const P2 = (await one(`insert into projects (topic_id, academic_year_id) values ($1,$2) returning id`, [TOPIC2, YEAR])).id
await expectErr('нэг оюутан нэг улиралд 2 төсөлд орохгүй', () =>
  q(`insert into project_members (project_id, academic_year_id, student_id) values ($1,$2,$3)`, [P2, YEAR, S1]), /one_per_year|duplicate/)
await expectErr('сэдвийн жил ба төслийн жил зөрөхгүй (composite FK)', async () => {
  const Y2 = (await one(`insert into academic_years (name, semester, start_date, end_date) values ('2026-2027',1,'2026-09-01','2027-01-31') returning id`)).id
  const T = (await one(`insert into topics (academic_year_id, thesis_type, title, proposed_by) values ($1,'research','Өөр жилийн сэдэв',$2) returning id`, [YEAR, T3])).id
  await q(`insert into projects (topic_id, academic_year_id) values ($1,$2)`, [T, Y2])
}, /projects_topic_fk|foreign key/)

await expectErr('батлагдаагүй төсөлд удирдагч оноохгүй', () => q(`update projects set advisor_id=$1 where id=$2`, [T1, P.id]), /advisor_chk/)
await expectErr('тайлбаргүй татгалзах боломжгүй', () => q(`select decide_project($1,'rejected','',$2)`, [P.id, HEAD]), /comment_chk/)
await as(HEAD, 'head', () => expectOk('эрхлэгч сэдэв батална', () => q(`select decide_project($1,'approved',null,$2)`, [P.id, HEAD])))
eq('батлахад сэдэв «taken» болно', (await one(`select status from topics where id=$1`, [TOPIC])).status, 'taken')
await expectErr('батлагдсан төсөлд дахин шийдвэр гаргахгүй', () => q(`select decide_project($1,'rejected','x',$2)`, [P.id, HEAD]), /илгээсэн/)
await expectErr('оюутныг удирдагчаар оноохгүй', () => q(`update projects set advisor_id=$1 where id=$2`, [S2, P.id]), /багш/)
await as(HEAD, 'head', () => expectOk('удирдагч оноов', () => q(`update projects set advisor_id=$1 where id=$2`, [T1, P.id])))
const audit = await one(`select count(*)::int n, max(actor_id) actor from audit_log where table_name='projects' and row_key=$1`, [String(P.id)])
eq('төслийн өөрчлөлт аудитад үнэлэгчтэйгээ бүртгэгдэнэ (NFR-12)', [audit.n >= 2, Number(audit.actor)], [true, HEAD])

// ------------------------------------------------------------------ submissions
await expectErr('21 MB файл хадгалагдахгүй', () =>
  q(`insert into submissions (project_id, milestone_id, uploaded_by, file_name, storage_key, mime_type, size_bytes) values ($1,$2,$3,'a.pdf','k1','application/pdf',22020096)`, [P.id, ms.insp1, S1]), /size_chk/)
await expectErr('.exe файл хадгалагдахгүй', () =>
  q(`insert into submissions (project_id, milestone_id, uploaded_by, file_name, storage_key, mime_type, size_bytes) values ($1,$2,$3,'a.exe','k2','application/x-msdownload',100)`, [P.id, ms.insp1, S1]), /mime_chk/)
await expectErr('гишүүн бус хүн материал оруулахгүй', () =>
  q(`insert into submissions (project_id, milestone_id, uploaded_by, file_name, storage_key, mime_type, size_bytes) values ($1,$2,$3,'a.pdf','k3','application/pdf',100)`, [P.id, ms.insp1, S2]), /гишүүн/)
await expectOk('оюутан PDF материал оруулна', () =>
  q(`insert into submissions (project_id, milestone_id, uploaded_by, file_name, storage_key, mime_type, size_bytes) values ($1,$2,$3,'insp1.pdf','k4','application/pdf',1048576)`, [P.id, ms.insp1, S1]))

// ------------------------------------------------------------------ evaluations (I үзлэг: 3 багш)
for (const t of [T2, T3]) await q(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [ms.insp1, t])
await expectErr('комисст ороогүй багш үнэлэхгүй', () =>
  q(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3)`, [P.id, ms.insp1, T4]), /комисст/)

async function evaluate(evaluator, milestone, scores) {
  const e = (await one(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3) returning id`, [P.id, ms[milestone], evaluator])).id
  for (let i = 0; i < scores.length; i++) {
    await q(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,$3)`, [e, crit[milestone][i], scores[i]])
  }
  return e
}
const E1 = (await one(`insert into evaluations (project_id, milestone_id, evaluator_id) values ($1,$2,$3) returning id`, [P.id, ms.insp1, T1])).id
await expectErr('шалгуурын дээд онооноос (10) хэтрэхгүй', () => q(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,11)`, [E1, crit.insp1[0]]), /хэтэрсэн/)
await expectErr('өөр төрлийн шалгуураар үнэлэхгүй', () => q(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,5)`, [E1, devCrit]), /хамаарахгүй/)
await q(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,10)`, [E1, crit.insp1[0]])
await expectErr('бүх шалгуурт оноо өгөөгүй бол илгээхгүй', () => q(`update evaluations set status='submitted' where id=$1`, [E1]), /5 дутуу/)
for (let i = 1; i < 6; i++) await q(`insert into evaluation_scores (evaluation_id, criterion_id, score) values ($1,$2,$3)`, [E1, crit.insp1[i], i === 5 ? 9 : 10])
await expectOk('удирдагч (T1) 59/60 илгээнэ', () => q(`update evaluations set status='submitted' where id=$1`, [E1]))
const E2 = await evaluate(T2, 'insp1', [10, 10, 10, 10, 10, 10])
await q(`update evaluations set status='submitted' where id=$1`, [E2])
const E3 = await evaluate(T3, 'insp1', [10, 10, 10, 10, 9, 9])
eq('ноорог үнэлгээ онооны тооцоонд орохгүй', Number((await one(`select points from v_milestone_scores where project_id=$1 and code='insp1'`, [P.id])).points), 9.92)
await q(`update evaluations set status='submitted' where id=$1`, [E3])
const i1 = await one(`select points, evaluator_count from v_milestone_scores where project_id=$1 and code='insp1'`, [P.id])
eq('I үзлэг: 59+60+58 / 180 × 10 = 9.83 (тэнхимийн Excel-тэй ижил)', [Number(i1.points), i1.evaluator_count], [9.83, 3])

await expectErr('илгээсэн үнэлгээг багш ноорог болгохгүй', () => as(T3, 'advisor', () => q(`update evaluations set status='draft' where id=$1`, [E3])), /эрхгүй/)
await q(`update milestones set is_open=false where id=$1`, [ms.insp1])
await expectErr('хаагдсан үзлэгийн оноог багш өөрчлөхгүй', () => as(T3, 'advisor', () => q(`update evaluation_scores set score=8 where evaluation_id=$1 and criterion_id=$2`, [E3, crit.insp1[0]])), /хаагдсан/)
await expectOk('хаагдсан үзлэгийг нарийн бичиг засна', () => as(SEC, 'secretary', () => q(`update evaluation_scores set score=9 where evaluation_id=$1 and criterion_id=$2`, [E3, crit.insp1[5]])))
const sa = await one(`select count(*)::int n from audit_log where table_name='evaluation_scores' and actor_id=$1`, [SEC])
eq('онооны засвар нарийн бичгийн нэрээр аудитад бүртгэгдэнэ', sa.n >= 1, true)

// ------------------------------------------------------------------ final defense (4 гишүүн, 40 оноо)
for (const t of [T2, T3, T4, HEAD]) await q(`insert into committee_members (milestone_id, user_id) values ($1,$2)`, [ms.final_defense, t])
for (const [t, s] of [[T2, [9, 9, 9, 9, 9, 9]], [T3, [10, 9, 9, 9, 9, 9]], [T4, [9, 9, 9, 9, 9, 9]], [HEAD, [10, 9, 9, 9, 9, 9]]]) {
  const e = await evaluate(t, 'final_defense', s)
  await q(`update evaluations set status='submitted' where id=$1`, [e])
}
eq('Жинхэнэ хамгаалалт: 218 / 240 × 40 = 36.33 (тэнхимийн Excel-тэй ижил)',
  Number((await one(`select points from v_milestone_scores where project_id=$1 and code='final_defense'`, [P.id])).points), 36.33)

// ------------------------------------------------------------------ review
await expectErr('удирдагч өөрийн оюутны шүүмжлэгч болохгүй', () => q(`insert into reviews (project_id, reviewer_id) values ($1,$2)`, [P.id, T1]), /Удирдагч/)
await expectErr('оюутан шүүмжлэгч болохгүй', () => q(`insert into reviews (project_id, reviewer_id) values ($1,$2)`, [P.id, S2]), /шүүмжлэгч эрхтэй/)
const R = (await one(`insert into reviews (project_id, reviewer_id, assigned_by) values ($1,$2,$3) returning id`, [P.id, REV, HEAD])).id
await expectErr('дүгнэлтгүй шүүмж илгээхгүй', () => q(`update reviews set status='submitted', score_percent=93 where id=$1`, [R]), /submit_chk/)
await expectErr('101% оноо хадгалагдахгүй', () => q(`update reviews set score_percent=101 where id=$1`, [R]), /percent_chk/)
await q(`update reviews set status='submitted', score_percent=93, conclusion='Хамгаалалтад оруулахыг зөвлөж байна' where id=$1`, [R])
eq('Шүүмж: 93% × 10 = 9.30 (тэнхимийн Excel-тэй ижил)', Number((await one(`select points from v_milestone_scores where project_id=$1 and code='review'`, [P.id])).points), 9.3)
await expectErr('илгээсэн шүүмжийг шүүмжлэгч засахгүй', () => as(REV, 'reviewer', () => q(`update reviews set score_percent=99 where id=$1`, [R])), /засах боломжгүй/)

// ------------------------------------------------------------------ totals
const tot = await one(`select total_points, max_points, missing_count from v_project_totals where project_id=$1`, [P.id])
eq('нийт = 9.83 + 36.33 + 9.30 = 55.46 / 100, дутуу 3 milestone', [Number(tot.total_points), Number(tot.max_points), tot.missing_count], [55.46, 100, 3])
const auditHash = await one(`select count(*)::int n from audit_log where coalesce(old_data,new_data) ? 'password_hash'`)
eq('аудитад нууц үгийн hash хадгалагдахгүй', auditHash.n, 0)

// ------------------------------------------------------------------ migration 002
const S3 = await user('s3@test.mn', 'student', 'Оюутан 3', 'B21FA0003')
await expectErr('багш бүртгэлийн маягт бөглөхгүй', () => q(`insert into registrations (academic_year_id, student_id, phone) values ($1,$2,'99112233')`, [YEAR, T1]), /Зөвхөн оюутан/)
await expectErr('оюутныг удирдагчаар сонгохгүй', () => q(`insert into registrations (academic_year_id, student_id, phone, preferred_advisor_id) values ($1,$2,'99112233',$3)`, [YEAR, S3, S2]), /удирдагч багш/)
await expectOk('оюутан төгсөгчийн бүртгэл бөглөнө', () => q(`insert into registrations (academic_year_id, student_id, phone, preferred_advisor_id) values ($1,$2,'99112233',$3)`, [YEAR, S3, T1]))
await expectErr('нэг улиралд нэг л бүртгэл', () => q(`insert into registrations (academic_year_id, student_id, phone) values ($1,$2,'99112233')`, [YEAR, S3]), /registrations_uk|duplicate/)
eq('багшийн шинэ сэдэв «proposed» төлөвтэй үүснэ',
  (await one(`insert into topics (academic_year_id, thesis_type, title, proposed_by, status) values ($1,'development','Хэлэлцүүлэгт буй сэдэв',$2,'proposed') returning status`, [YEAR, T1])).status, 'proposed')
const canView = async (u, r) => (await one(`select can_view_project($1,$2,$3) v`, [P.id, u, r])).v
eq('төслийг гишүүн, удирдагч, эрхлэгч харна', [await canView(S1, 'student'), await canView(T1, 'advisor'), await canView(HEAD, 'head')], [true, true, true])
eq('өөр оюутан төслийг харахгүй', await canView(S3, 'student'), false)
await expectErr('хоосон feedback хадгалагдахгүй', () => q(`insert into submission_comments (submission_id, author_id, body) values ((select min(id) from submissions),$1,'  ')`, [T1]), /body_chk/)
await expectErr('AI шалгалтын хувь 100-аас хэтрэхгүй', () => q(`insert into ai_checks (submission_id, engine, overall_percent) values ((select min(id) from submissions),'heuristic',120)`), /percent_chk/)

console.log(out.join('\n'))
console.log(`\nНийт: ${passed} амжилттай, ${failed} амжилтгүй`)
process.exit(failed ? 1 : 0)
