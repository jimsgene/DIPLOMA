// Өгөгдлийн сангийн schema, trigger, RLS-ийг локал PGlite (WASM Postgres) дээр шалгах тест.
// Supabase-ийн auth schema-г энгийн stub-аар орлуулна. Ажиллуулах: npm run test:db
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const migrationsDir = join(root, 'supabase', 'migrations')

const db = new PGlite()

const AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_app_meta_data jsonb default '{}'::jsonb,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`

let passed = 0
let failed = 0
const results = []

function ok(name) {
  passed++
  results.push(`  ✓ ${name}`)
}
function fail(name, detail) {
  failed++
  results.push(`  ✗ ${name}\n      ${detail}`)
}

async function asUser(uid, fn) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`)
  await db.exec(uid ? 'set role authenticated;' : 'set role anon;')
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
  }
}

async function expectOk(name, fn) {
  try {
    const r = await fn()
    ok(name)
    return r
  } catch (e) {
    fail(name, `Алдаа гарах ёсгүй байсан: ${e.message}`)
  }
}

async function expectError(name, fn, pattern) {
  try {
    await fn()
    fail(name, 'Алдаа гарах ёстой байсан ч амжилттай болсон')
  } catch (e) {
    if (pattern && !pattern.test(e.message)) fail(name, `Өөр алдаа: ${e.message}`)
    else ok(name)
  }
}

function expectEq(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) ok(name)
  else fail(name, `Хүлээсэн: ${JSON.stringify(expected)}, Бодит: ${JSON.stringify(actual)}`)
}

const q = (sql, params) => db.query(sql, params)

// ---------------------------------------------------------------- setup
await db.exec(AUTH_STUB)
for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
  try {
    await db.exec(readFileSync(join(migrationsDir, f), 'utf8'))
    ok(`migration ${f} амжилттай`)
  } catch (e) {
    fail(`migration ${f}`, e.message)
    console.log(results.join('\n'))
    process.exit(1)
  }
}

const U = {
  admin: '00000000-0000-0000-0000-000000000001',
  t1: '00000000-0000-0000-0000-000000000011',
  t2: '00000000-0000-0000-0000-000000000012',
  rev: '00000000-0000-0000-0000-000000000021',
  s1: '00000000-0000-0000-0000-000000000031',
  s2: '00000000-0000-0000-0000-000000000032',
}
const mkUser = (id, email, role, name) =>
  q(`insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values ($1, $2, $3, $4)`, [
    id,
    email,
    role ? { role } : {},
    { full_name: name, role: 'admin' /* хэрэглэгчийн metadata-аар role авахгүй байх ёстой */ },
  ])
await mkUser(U.admin, 'admin@test.mn', 'admin', 'Админ')
await mkUser(U.t1, 't1@test.mn', 'teacher', 'Багш Нэг')
await mkUser(U.t2, 't2@test.mn', 'teacher', 'Багш Хоёр')
await mkUser(U.rev, 'rev@test.mn', 'reviewer', 'Шүүмжлэгч')
await mkUser(U.s1, 's1@test.mn', null, 'Оюутан Нэг')
await mkUser(U.s2, 's2@test.mn', null, 'Оюутан Хоёр')

const roles = await q(`select email, role from public.profiles order by email`)
expectEq(
  'auth хэрэглэгч үүсэхэд profile автоматаар үүсч, role app_metadata-аас авна (user_metadata үл хамаарна)',
  roles.rows.map((r) => `${r.email}:${r.role}`),
  ['admin@test.mn:admin', 'rev@test.mn:reviewer', 's1@test.mn:student', 's2@test.mn:student', 't1@test.mn:teacher', 't2@test.mn:teacher'],
)

// ---------------------------------------------------------------- anon
await asUser(null, async () => {
  await expectError('нэвтрээгүй хэрэглэгч profiles унших боломжгүй', () => q('select * from public.profiles'))
})

// ---------------------------------------------------------------- student
const thesisFields = `title, description, problem_statement, objectives, methodology, expected_results`
let p1
await asUser(U.s1, async () => {
  await expectError('оюутан өөрийн role-ийг admin болгох боломжгүй', () =>
    q(`update public.profiles set role = 'admin' where id = $1`, [U.s1]),
  /эрхийн түвшинг/)
  await expectOk('оюутан өөрийн нэр, утсыг засах боломжтой', () =>
    q(`update public.profiles set phone = '99112233' where id = $1`, [U.s1]))
  await expectError('оюутан бусдын нэр дээр сэдэв үүсгэх боломжгүй', () =>
    q(`insert into public.thesis_projects (student_id, ${thesisFields}, status) values ($1, 'Бусдын сэдэв', '', '', '', '', '', 'submitted')`, [U.s2]))
  await expectError('оюутан шууд approved төлөвтэй сэдэв үүсгэх боломжгүй', () =>
    q(`insert into public.thesis_projects (student_id, ${thesisFields}, status) values ($1, 'Шууд батлах сэдэв', '', '', '', '', '', 'approved')`, [U.s1]))
  const r = await expectOk('оюутан сэдэв санал болгож илгээнэ', () =>
    q(`insert into public.thesis_projects (student_id, ${thesisFields}, status, supervisor_id)
       values ($1, 'Тэнхимийн дипломын явцын систем', 'Тайлбар', 'Асуудал', 'Зорилго', 'Арга зүй', 'Үр дүн', 'submitted', $2) returning id, supervisor_id, submitted_at`, [U.s1, U.t1]))
  p1 = r?.rows[0]?.id
  expectEq('оюутан өөрөө удирдагч оноох оролдлого үл тоомсорлогдоно', r?.rows[0]?.supervisor_id, null)
  expectEq('илгээсэн огноо автоматаар бөглөгдөнө', r?.rows[0]?.submitted_at != null, true)
  await expectError('оюутан хоёр дахь сэдэв үүсгэх боломжгүй (1 оюутан = 1 диплом)', () =>
    q(`insert into public.thesis_projects (student_id, ${thesisFields}, status) values ($1, 'Хоёр дахь сэдэв', '', '', '', '', '', 'draft')`, [U.s1]))
  const upd = await q(`update public.thesis_projects set title = 'Засварласан гарчиг' where id = $1`, [p1])
  expectEq('илгээсэн (хянагдаж буй) сэдвийг оюутан засах боломжгүй', upd.affectedRows, 0)
})

let p2
await asUser(U.s2, async () => {
  const r = await q(`select * from public.thesis_projects`)
  expectEq('оюутан бусдын дипломыг харахгүй', r.rows.length, 0)
  const prof = await q(`select id from public.profiles`)
  expectEq('оюутан зөвхөн өөрийн profile-ийг харна', prof.rows.map((x) => x.id), [U.s2])
  const ins = await q(`insert into public.thesis_projects (student_id, ${thesisFields}, status)
       values ($1, 'Хоёр дахь оюутны сэдэв', '', '', '', '', '', 'submitted') returning id`, [U.s2])
  p2 = ins.rows[0].id
})

// ---------------------------------------------------------------- topic decision
await asUser(U.t1, async () => {
  await expectError('багш сэдэв батлах эрхгүй', () => q(`select public.decide_topic($1, 'approved', null)`, [p1]), /администратор/)
})
await asUser(U.admin, async () => {
  await expectError('татгалзах үед тайлбар заавал', () => q(`select public.decide_topic($1, 'rejected', '')`, [p2]), /тайлбар/)
  await expectOk('админ засвар хүсэх шийдвэр гаргана', () => q(`select public.decide_topic($1, 'revision_requested', 'Зорилгоо тодруулна уу')`, [p2]))
  await expectOk('админ сэдэв батална', () => q(`select public.decide_topic($1, 'approved', null)`, [p1]))
  await expectError('аль хэдийн батлагдсан сэдэвт дахин шийдвэр гаргахгүй', () => q(`select public.decide_topic($1, 'rejected', 'x')`, [p1]))
  await expectError('удирдагчаар оюутныг оноох боломжгүй', () =>
    q(`update public.thesis_projects set supervisor_id = $1 where id = $2`, [U.s2, p1]), /багш/)
  await expectError('батлагдаагүй сэдэвт удирдагч оноох боломжгүй', () =>
    q(`update public.thesis_projects set supervisor_id = $1 where id = $2`, [U.t1, p2]))
  await expectOk('админ удирдагч багш онооно', () =>
    q(`update public.thesis_projects set supervisor_id = $1 where id = $2`, [U.t1, p1]))
  await expectError('удирдагч өөрийн оюутны шүүмжлэгч болохгүй', () =>
    q(`insert into public.reviewer_assignments (project_id, reviewer_id) values ($1, $2)`, [p1, U.t1]), /Удирдагч/)
  await expectError('оюутныг шүүмжлэгчээр оноох боломжгүй', () =>
    q(`insert into public.reviewer_assignments (project_id, reviewer_id) values ($1, $2)`, [p1, U.s2]))
  await expectOk('админ шүүмжлэгч онооно', () =>
    q(`insert into public.reviewer_assignments (project_id, reviewer_id, assigned_by) values ($1, $2, $3)`, [p1, U.rev, U.admin]))
  const hist = await q(`select decision from public.topic_decisions order by created_at`)
  expectEq('сэдвийн шийдвэрийн түүх хадгалагдана', hist.rows.length, 2)
})

await asUser(U.s2, async () => {
  const r = await q(`select status, admin_comment from public.thesis_projects where id = $1`, [p2])
  expectEq('оюутан засвар хүссэн төлөв, тайлбарыг харна', [r.rows[0].status, r.rows[0].admin_comment], ['revision_requested', 'Зорилгоо тодруулна уу'])
  const u = await q(`update public.thesis_projects set objectives = 'Шинэ зорилго', status = 'submitted' where id = $1`, [p2])
  expectEq('засвар хүссэн сэдвийг оюутан засаж дахин илгээнэ', u.affectedRows, 1)
  await expectError('оюутан admin_comment өөрчлөх боломжгүй', async () => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`)
    await q(`update public.thesis_projects set status = 'revision_requested' where id = $1`, [p2])
    await db.exec(`select set_config('request.jwt.claim.sub', '${U.s2}', false); set role authenticated;`)
    await q(`update public.thesis_projects set admin_comment = 'хакердах', status = 'draft' where id = $1`, [p2])
  }, /өөрчлөх эрхгүй/)
})

// ---------------------------------------------------------------- inspections
const insp = (await q(`select i.id, i.sort_order, json_agg(json_build_object('id', c.id, 'max', c.max_score) order by c.sort_order) as crit
  from public.inspections i join public.inspection_criteria c on c.inspection_id = i.id group by i.id order by i.sort_order`)).rows
expectEq('анхны тохиргоо: 3 үзлэг, тус бүр 4 шалгуур', insp.map((i) => i.crit.length), [4, 4, 4])
const i1 = insp[0]
const items = (scores) => JSON.stringify(i1.crit.map((c, k) => ({ criterion_id: c.id, score: scores[k], comment: '' })))

await asUser(U.t2, async () => {
  await expectError('хуваарилагдаагүй багш үнэлгээ оруулах боломжгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'submitted', $3::jsonb)`, [p1, i1.id, items([1, 1, 1, 1])]), /удирдагч/)
  const r = await q(`select * from public.thesis_projects`)
  expectEq('хуваарилагдаагүй багш дипломыг харахгүй', r.rows.length, 0)
})

await asUser(U.t1, async () => {
  const r = await q(`select count(*)::int n from public.thesis_projects`)
  expectEq('удирдагч багш зөвхөн өөрийн оюутны дипломыг харна', r.rows[0].n, 1)
  await expectError('шалгуурын дээд онооноос хэтэрсэн оноо хадгалагдахгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'draft', $3::jsonb)`, [p1, i1.id, items([3, 1, 1, 1])]), /хэтэрсэн/)
  await expectError('сөрөг оноо хадгалагдахгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'draft', $3::jsonb)`, [p1, i1.id, items([-1, 1, 1, 1])]))
  await expectError('бүх шалгуурт оноо өгөөгүй бол илгээх боломжгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'submitted', $3::jsonb)`, [p1, i1.id, JSON.stringify([{ criterion_id: i1.crit[0].id, score: 2 }])]), /дутуу/)
  await expectOk('удирдагч ноорог үнэлгээ хадгална', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'Ноорог', 'draft', $3::jsonb)`, [p1, i1.id, items([2, 2, 1.5, 2])]))
})
await asUser(U.s1, async () => {
  const r = await q(`select * from public.inspection_evaluations`)
  expectEq('оюутан ноорог үнэлгээг харахгүй', r.rows.length, 0)
})
await asUser(U.t1, async () => {
  const r = await expectOk('удирдагч үнэлгээг илгээнэ', () =>
    q(`select (public.save_inspection_evaluation($1, $2, 'Сайн ажилласан', 'submitted', $3::jsonb)).*`, [p1, i1.id, items([2.5, 2, 1.5, 2])]))
  expectEq('шалгуурын оноо автоматаар нэгтгэгдэнэ (8.00)', Number(r?.rows[0]?.total_score), 8)
  expectEq('үнэлэгч ба огноо автоматаар бөглөгдөнө', [r?.rows[0]?.evaluator_id, r?.rows[0]?.evaluated_at != null], [U.t1, true])
})
await asUser(U.s1, async () => {
  const r = await q(`select total_score, feedback from public.inspection_evaluations`)
  expectEq('оюутан илгээсэн үнэлгээ, тайлбараа харна', [Number(r.rows[0]?.total_score), r.rows[0]?.feedback], [8, 'Сайн ажилласан'])
  const it = await q(`select count(*)::int n from public.inspection_evaluation_items`)
  expectEq('оюутан шалгуур тус бүрийн оноог харна', it.rows[0].n, 4)
  await expectError('оюутан өөртөө оноо өгөх боломжгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'submitted', $3::jsonb)`, [p1, i1.id, items([2.5, 2.5, 2.5, 2.5])]))
  const u = await q(`update public.inspection_evaluation_items set score = 2.5`)
  expectEq('оюутан шалгуурын оноог шууд өөрчлөх боломжгүй', u.affectedRows, 0)
})
await asUser(U.admin, async () => {
  await expectOk('админ үзлэгийг хаана', () => q(`update public.inspections set is_open = false where id = $1`, [i1.id]))
})
await asUser(U.t1, async () => {
  await expectError('хаагдсан үзлэгийн үнэлгээг багш засах боломжгүй', () =>
    q(`select public.save_inspection_evaluation($1, $2, 'x', 'submitted', $3::jsonb)`, [p1, i1.id, items([1, 1, 1, 1])]), /хаагдсан/)
  const u = await q(`update public.inspection_evaluation_items set score = 0`)
  expectEq('хаагдсан үзлэгийн шалгуурын оноог шууд өөрчлөх боломжгүй', u.affectedRows, 0)
})

// ---------------------------------------------------------------- reviewer
await asUser(U.rev, async () => {
  const r = await q(`select id from public.thesis_projects`)
  expectEq('шүүмжлэгч зөвхөн хуваарилагдсан дипломыг харна', r.rows.map((x) => x.id), [p1])
  const a = (await q(`select id from public.reviewer_assignments`)).rows[0]
  await expectError('шүүмжийн оноо дээд онооноос (10) хэтрэхгүй', () =>
    q(`insert into public.reviewer_reviews (assignment_id, conclusion, score, status) values ($1, 'Дүгнэлт', 11, 'draft')`, [a.id]), /хэтэрсэн/)
  await expectOk('шүүмжлэгч ноорог хадгална', () =>
    q(`insert into public.reviewer_reviews (assignment_id, significance, score, status) values ($1, 'Ач холбогдолтой', 9, 'draft')`, [a.id]))
  await expectError('дүгнэлтгүй шүүмж илгээх боломжгүй', () =>
    q(`update public.reviewer_reviews set status = 'submitted' where assignment_id = $1`, [a.id]), /дүгнэлт/)
  await expectOk('шүүмжлэгч шүүмж илгээнэ', () =>
    q(`update public.reviewer_reviews set conclusion = 'Хамгаалалтад оруулахыг зөвлөж байна', status = 'submitted' where assignment_id = $1`, [a.id]))
  await expectError('илгээсэн шүүмжийг засах боломжгүй', () =>
    q(`update public.reviewer_reviews set score = 10 where assignment_id = $1`, [a.id]), /засах боломжгүй/)
  const ev = await q(`select count(*)::int n from public.inspection_evaluations`)
  expectEq('шүүмжлэгч илгээсэн үзлэгийн үнэлгээг харна', ev.rows[0].n, 1)
})
await asUser(U.t2, async () => {
  const r = await q(`select count(*)::int n from public.reviewer_reviews`)
  expectEq('хамааралгүй багш шүүмжийг харахгүй', r.rows[0].n, 0)
})

// ---------------------------------------------------------------- manual components & summary
await asUser(U.admin, async () => {
  const comp = (await q(`select id, source from public.score_components order by sort_order`)).rows
  await expectError('гараар оруулах оноо дээд онооноос хэтрэхгүй', () =>
    q(`insert into public.component_scores (project_id, component_id, score) values ($1, $2, 31)`, [p1, comp[0].id]), /хэтэрсэн/)
  await expectError('шүүмжийн бүрэлдэхүүнд гараар оноо оруулахгүй', () =>
    q(`insert into public.component_scores (project_id, component_id, score) values ($1, $2, 5)`, [p1, comp[2].id]))
  await expectOk('админ урьдчилсан хамгаалалтын оноо оруулна', () =>
    q(`insert into public.component_scores (project_id, component_id, score) values ($1, $2, 25)`, [p1, comp[0].id]))
})
await asUser(U.s1, async () => {
  const s = (await q(`select * from public.thesis_score_summary`)).rows
  expectEq('оюутан зөвхөн өөрийн онооны нэгтгэлийг харна', s.length, 1)
  expectEq(
    'нийт оноо = үзлэг 8 + шүүмж 9 + хамгаалалт 25 = 42 / 100',
    [Number(s[0].inspection_score), Number(s[0].review_score), Number(s[0].component_score), Number(s[0].total_score), Number(s[0].total_max)],
    [8, 9, 25, 42, 100],
  )
  await expectError('оюутан гараар оруулах оноо өөрчлөх боломжгүй', async () => {
    const r = await q(`update public.component_scores set score = 30`)
    if (r.affectedRows === 0) throw new Error('хориглогдсон')
  })
})
await asUser(U.admin, async () => {
  const s = (await q(`select count(*)::int n from public.thesis_score_summary`)).rows
  expectEq('админ бүх дипломын онооны нэгтгэлийг харна', s[0].n, 2)
  await expectOk('админ хэрэглэгчийн role өөрчилнө', () => q(`update public.profiles set role = 'teacher' where id = $1`, [U.rev]))
})

console.log(results.join('\n'))
console.log(`\nНийт: ${passed} амжилттай, ${failed} амжилтгүй`)
process.exit(failed ? 1 : 0)
