// Demo өгөгдөл үүсгэх скрипт. Supabase-ийн service role түлхүүрээр ажиллана.
// Ажиллуулах: .env файлд VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_DEMO_PASSWORD тохируулаад
//   npm run seed
// Дахин ажиллуулахад аюулгүй: байгаа хэрэглэгч, сэдвийг давхардуулахгүй.
import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const password = process.env.SEED_DEMO_PASSWORD

if (!url || !serviceKey || !password) {
  console.error('VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_DEMO_PASSWORD орчны хувьсагчийг .env файлд тохируулна уу.')
  process.exit(1)
}
if (password.length < 8) {
  console.error('SEED_DEMO_PASSWORD хамгийн багадаа 8 тэмдэгт байна.')
  process.exit(1)
}

const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`)
  return res.data
}

const USERS = [
  { key: 'admin', email: 'admin@example.com', role: 'admin', full_name: 'Б. Энхтуяа', position: 'Тэнхимийн арга зүйч' },
  { key: 't1', email: 'bold.teacher@example.com', role: 'teacher', full_name: 'Д. Болдбаатар', position: 'Дэд профессор, Ph.D' },
  { key: 't2', email: 'saraa.teacher@example.com', role: 'teacher', full_name: 'Г. Сарантуяа', position: 'Ахлах багш, MSc' },
  { key: 't3', email: 'ganaa.teacher@example.com', role: 'teacher', full_name: 'Л. Ганзориг', position: 'Багш, MSc' },
  { key: 'r1', email: 'reviewer@example.com', role: 'reviewer', full_name: 'Ц. Мөнхжаргал', position: 'МТ-ийн албаны ахлах мэргэжилтэн' },
  { key: 's1', email: 'anu.student@example.com', role: 'student', full_name: 'Т. Ану', student_code: 'B21FA1001' },
  { key: 's2', email: 'temuulen.student@example.com', role: 'student', full_name: 'Э. Тэмүүлэн', student_code: 'B21FA1002' },
  { key: 's3', email: 'nomin.student@example.com', role: 'student', full_name: 'О. Номин', student_code: 'B21FA1003' },
  { key: 's4', email: 'bilguun.student@example.com', role: 'student', full_name: 'Н. Билгүүн', student_code: 'B21FA1004' },
  { key: 's5', email: 'khulan.student@example.com', role: 'student', full_name: 'С. Хулан', student_code: 'B21FA1005' },
  { key: 's6', email: 'erdene.student@example.com', role: 'student', full_name: 'Б. Эрдэнэбат', student_code: 'B21FA1006' },
  { key: 's7', email: 'solongo.student@example.com', role: 'student', full_name: 'Ж. Солонго', student_code: 'B21FA1007' },
]

async function findUserByEmail(email) {
  for (let page = 1; page < 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const u = data.users.find((x) => x.email === email)
    if (u) return u
    if (data.users.length < 200) return null
  }
  return null
}

const ids = {}
for (const u of USERS) {
  let user = await findUserByEmail(u.email)
  if (!user) {
    const data = must(
      await sb.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        app_metadata: { role: u.role },
        user_metadata: { full_name: u.full_name, student_code: u.student_code ?? '' },
      }),
      `Хэрэглэгч үүсгэх (${u.email})`,
    )
    user = data.user
    console.log(`+ хэрэглэгч ${u.email} (${u.role})`)
  } else {
    console.log(`= хэрэглэгч ${u.email} аль хэдийн байна`)
  }
  ids[u.key] = user.id
  must(
    await sb
      .from('profiles')
      .update({ full_name: u.full_name, role: u.role, position: u.position ?? null, student_code: u.student_code ?? null })
      .eq('id', user.id),
    'Profile шинэчлэх',
  )
}

const TOPICS = [
  {
    student: 's1', status: 'approved', supervisor: 't1', reviewer: 'r1', thesis_type: 'development',
    title: 'Тэнхимийн дипломын төслийн явцын удирдлагын систем',
    organization: 'СЭЗИС, МСМ-ийн тэнхим',
    description: 'Дипломын сэдэв батлах, удирдагч хуваарилах, үзлэгийн үнэлгээ бүртгэх үйл ажиллагааг цахимжуулах веб систем.',
    problem_statement: 'Үзлэгийн оноо, сэдвийн батламж Excel болон цаасаар хөтлөгддөг тул мэдээлэл тархмал, давхардалтай, тайлан гаргахад удаан байна.',
    objectives: 'Дипломын явцыг нэг цэгээс хянах, оноог автоматаар нэгтгэх, оюутан өөрийн явцыг бодит хугацаанд харах боломж бүрдүүлэх.',
    methodology: 'Agile Scrum, UML загварчлал, React + Supabase технологи, хэрэглэгчийн тест, heuristic үнэлгээ.',
    expected_results: 'Ажиллагаатай веб систем, хэрэглэгчийн гарын авлага, 5-аас доошгүй хэрэглэгчийн тестийн үр дүн.',
    evaluations: { 1: [2.5, 2, 2, 2.5], 2: [2, 2, 2, 1.5], 3: 'draft' },
  },
  {
    student: 's2', status: 'approved', supervisor: 't1', thesis_type: 'analysis_design',
    title: 'Жижиг дунд үйлдвэрийн агуулахын бүртгэлийн системийн шинжилгээ ба зохиомж',
    organization: '“Номин Трейд” ХХК',
    description: 'Агуулахын орлого, зарлага, үлдэгдлийн бүртгэлийн системийн шинжилгээ, зохиомж.',
    problem_statement: 'Барааны үлдэгдэл бодит байдалтай зөрдөг, тооллого хийхэд 3 хоног зарцуулдаг.',
    objectives: 'Агуулахын бизнес процессыг шинжилж, шаардлагыг тодорхойлон, системийн зохиомж боловсруулах.',
    methodology: 'Ярилцлага, ажиглалт, BPMN, UML, прототип.',
    expected_results: 'Шаардлагын баримт бичиг, UML диаграм, UX/UI прототип.',
    evaluations: { 1: [2, 2, 1.5, 2] },
  },
  {
    student: 's3', status: 'approved', supervisor: 't2', reviewer: 't3', thesis_type: 'development',
    title: 'Эмнэлгийн цаг захиалгын мобайл аппликейшн',
    organization: '“Эрүүл Ирээдүй” эмнэлэг',
    description: 'Өвчтөн эмчийн цагийг онлайнаар захиалах, сануулга авах мобайл апп.',
    problem_statement: 'Утсаар цаг захиалахад дугаар завгүй, дараалал үүсдэг.',
    objectives: 'Цаг захиалгын процессыг цахимжуулж, хүлээлгийн хугацааг бууруулах.',
    methodology: 'Design thinking, React Native, хэрэглэгчийн тест.',
    expected_results: 'Ажиллагаатай мобайл апп, админ самбар.',
    evaluations: { 1: [1.5, 1.5, 1, 1.5] },
  },
  {
    student: 's4', status: 'submitted', thesis_type: 'development',
    title: 'Их сургуулийн номын сангийн цахим зээлийн систем',
    organization: 'СЭЗИС-ийн номын сан',
    description: 'Номын зээл, буцаалт, захиалгыг онлайнаар хийх систем.',
    problem_statement: 'Номын зээлийн бүртгэл гар аргаар хийгддэг, хугацаа хэтрэлт хянагддаггүй.',
    objectives: 'Номын зээлийн бүртгэлийг автоматжуулах.',
    methodology: 'Waterfall, UML, Laravel.',
    expected_results: 'Номын сангийн веб систем.',
  },
  {
    student: 's5', status: 'submitted', thesis_type: 'research',
    title: 'Монголын банкуудын мобайл банкны хэрэглээнд нөлөөлөх хүчин зүйлсийн судалгаа',
    organization: '',
    description: 'TAM загварт суурилсан эмпирик судалгаа.',
    problem_statement: 'Мобайл банкны хэрэглээ насны бүлгүүдэд жигд бус байна.',
    objectives: 'Хэрэглээнд нөлөөлөх хүчин зүйлсийг тодорхойлох.',
    methodology: 'Асуулга (n≥300), регрессийн шинжилгээ.',
    expected_results: 'Судалгааны тайлан, санал зөвлөмж.',
  },
  {
    student: 's6', status: 'revision_requested', thesis_type: 'development',
    title: 'Ресторан захиалгын систем',
    organization: '',
    description: 'Ресторанд ширээ захиалах систем.',
    problem_statement: 'Тодорхойгүй.',
    objectives: 'Захиалга авах.',
    methodology: '',
    expected_results: 'Веб сайт.',
    decision_comment: 'Захиалагч байгууллага, асуудлын тодорхойлолт, арга зүйг тодорхой бичиж дахин илгээнэ үү.',
  },
  // s7 — сэдэв илгээгээгүй оюутан (хоцрогдсон оюутны жишээ)
]

const { data: inspections } = await sb.from('inspections').select('id, sort_order, inspection_criteria(id, max_score, sort_order)').order('sort_order')
if (!inspections?.length) throw new Error('Үзлэгийн тохиргоо олдсонгүй. Эхлээд migration ажиллуулна уу.')

// Үзлэгийн хугацааг өнөөдрөөс хамааруулан тохируулна (I үзлэг өнгөрсөн, II ойрын, III ирээдүйд)
const today = new Date()
const iso = (d) => d.toISOString().slice(0, 10)
const addDays = (n) => new Date(today.getTime() + n * 86400000)
const schedule = { 1: [-45, -14], 2: [-13, 7], 3: [8, 35] }
for (const i of inspections) {
  const s = schedule[i.sort_order]
  if (s) must(await sb.from('inspections').update({ start_date: iso(addDays(s[0])), due_date: iso(addDays(s[1])) }).eq('id', i.id), 'Үзлэгийн хугацаа')
}

for (const t of TOPICS) {
  const studentId = ids[t.student]
  const existing = must(await sb.from('thesis_projects').select('id').eq('student_id', studentId).maybeSingle(), 'Сэдэв шалгах')
  if (existing) {
    console.log(`= сэдэв (${t.student}) аль хэдийн байна`)
    continue
  }
  const { evaluations, supervisor, reviewer, student, decision_comment, status, ...fields } = t
  const project = must(
    await sb.from('thesis_projects').insert({ ...fields, student_id: studentId, status: 'submitted' }).select('id').single(),
    'Сэдэв үүсгэх',
  )
  if (status !== 'submitted') {
    must(
      await sb.from('topic_decisions').insert({ project_id: project.id, decision: status, comment: decision_comment ?? null, decided_by: ids.admin }),
      'Шийдвэр',
    )
    must(
      await sb
        .from('thesis_projects')
        .update({ status, admin_comment: decision_comment ?? null, decided_at: new Date().toISOString(), decided_by: ids.admin })
        .eq('id', project.id),
      'Төлөв шинэчлэх',
    )
  }
  if (supervisor) {
    must(await sb.from('thesis_projects').update({ supervisor_id: ids[supervisor] }).eq('id', project.id), 'Удирдагч оноох')
  }
  if (reviewer) {
    must(
      await sb.from('reviewer_assignments').insert({ project_id: project.id, reviewer_id: ids[reviewer], assigned_by: ids.admin, due_date: iso(addDays(30)) }),
      'Шүүмжлэгч оноох',
    )
  }
  for (const [order, scores] of Object.entries(evaluations ?? {})) {
    const insp = inspections.find((i) => i.sort_order === Number(order))
    if (!insp) continue
    const crits = [...insp.inspection_criteria].sort((a, b) => a.sort_order - b.sort_order)
    const isDraft = scores === 'draft'
    const ev = must(
      await sb
        .from('inspection_evaluations')
        .insert({
          project_id: project.id,
          inspection_id: insp.id,
          evaluator_id: ids[supervisor],
          status: isDraft ? 'draft' : 'submitted',
          feedback: isDraft ? 'Өгөгдлийн сангийн загварыг нормчлолын түвшинд дахин шалгах.' : 'Шаардлагыг хангасан. Ижил төстэй системийн харьцуулалтыг гүнзгийрүүлэх.',
        })
        .select('id')
        .single(),
      'Үнэлгээ',
    )
    const items = crits
      .map((c, k) => ({ evaluation_id: ev.id, criterion_id: c.id, score: isDraft ? (k < 2 ? 2 : null) : scores[k], comment: '' }))
      .filter((x) => x.score != null)
    must(await sb.from('inspection_evaluation_items').insert(items), 'Шалгуурын оноо')
  }
  console.log(`+ сэдэв (${student}) — ${status}`)
}

// Шүүмжлэгчийн ноорог шүүмж (s3 → t3)
const s3project = must(await sb.from('thesis_projects').select('id, reviewer_assignments(id)').eq('student_id', ids.s3).single(), 'Шүүмж')
const s3assign = s3project.reviewer_assignments?.[0]?.id ?? s3project.reviewer_assignments?.id
if (s3assign) {
  const has = must(await sb.from('reviewer_reviews').select('id').eq('assignment_id', s3assign).maybeSingle(), 'Шүүмж шалгах')
  if (!has) {
    must(
      await sb.from('reviewer_reviews').insert({
        assignment_id: s3assign,
        significance: 'Эмнэлгийн үйлчилгээний хүртээмжийг нэмэгдүүлэх ач холбогдолтой сэдэв.',
        analysis: 'Шаардлагын шинжилгээ сайн. Өгөгдлийн сангийн загварт нормчлол дутуу.',
        weaknesses: '',
        conclusion: '',
        score: null,
        status: 'draft',
      }),
      'Шүүмж үүсгэх',
    )
  }
}

console.log('\nDemo өгөгдөл амжилттай үүслээ. Нууц үг: .env доторх SEED_DEMO_PASSWORD.')
