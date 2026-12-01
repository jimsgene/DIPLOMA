// Demo өгөгдлийг цэвэрлэнэ (seed.ts-ийн @example.com бүртгэлүүдэд хамаарах контент).
//   npm run api:clean-demo            — юу устахыг л тоолж харуулна (dry run)
//   npm run api:clean-demo -- --apply — бодитоор устгана
//
// Устгана: demo сэдэв (staff_only биш), demo төсөл ба түүний илгээмж, AI шалгалт, үнэлгээ, сэтгэгдэл,
//          файлууд; demo пост; demo оюутны бүртгэл; demo хэрэглэгчийн мэдэгдэл, комиссын гишүүнчлэл.
// Үлдээнэ: хэрэглэгчийн мөрүүд (аудитын түүх тэдгээрийг заадаг) — оронд нь идэвхгүй болгоно;
//          secretary@example.com — жинхэнэ нарийн бичиг бүртгэгдэх хүртэл системийг удирдах цорын ганц бүртгэл;
//          үзлэг, шалгуур, Excel-ээс оруулсан сэдэв, жинхэнэ багш, оюутны бүртгэл.
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { loadConfig } from '../config.ts'
import { connect } from './connect.ts'

const apply = process.argv.includes('--apply')
const KEEP_ACTIVE = 'secretary@example.com'
const config = loadConfig()
const db = await connect(config)

const result = await db.tx({ userId: null, role: 'secretary' }, async (q) => {
  const demo = (await q.query<{ id: number; email: string }>(`select id, email from users where lower(email) like '%@example.com'`)).rows
  const ids = demo.map((u) => u.id)
  const topics = (await q.query<{ id: number }>(`select id from topics where proposed_by = any($1::bigint[]) and not staff_only`, [ids])).rows.map((r) => r.id)
  const projects = (
    await q.query<{ id: number }>(
      `select distinct p.id from projects p
        where p.topic_id = any($1::bigint[])
           or exists (select 1 from project_members m where m.project_id = p.id and m.student_id = any($2::bigint[]))`,
      [topics, ids],
    )
  ).rows.map((r) => r.id)
  const files = (
    await q.query<{ storage_key: string }>(
      `select storage_key from submissions where project_id = any($1::bigint[])
       union all select f.storage_key from post_attachments f join posts p on p.id = f.post_id where p.author_id = any($2::bigint[])`,
      [projects, ids],
    )
  ).rows.map((r) => r.storage_key)
  const count = async (sql: string, params: unknown[]) => (await q.query<{ n: number }>(sql, params)).rows[0].n
  const summary = {
    'Demo хэрэглэгч (идэвхгүй болно)': demo.filter((u) => u.email.toLowerCase() !== KEEP_ACTIVE).length,
    'Demo сэдэв': topics.length,
    'Demo төсөл': projects.length,
    'Илгээмж (файл)': await count(`select count(*)::int n from submissions where project_id = any($1::bigint[])`, [projects]),
    'Үнэлгээ': await count(`select count(*)::int n from evaluations where project_id = any($1::bigint[])`, [projects]),
    'Пост': await count(`select count(*)::int n from posts where author_id = any($1::bigint[])`, [ids]),
    'Төгсөгчийн бүртгэл': await count(`select count(*)::int n from registrations where student_id = any($1::bigint[])`, [ids]),
    'Сэдвийн сэтгэгдэл': await count(`select count(*)::int n from topic_comments where topic_id = any($1::bigint[]) or author_id = any($2::bigint[])`, [topics, ids]),
  }
  if (apply) {
    // Устгах постуудтай холбоотой мэдэгдлийг бүх хэрэглэгчээс хасна
    const posts = (await q.query<{ id: number }>(`select id from posts where author_id = any($1::bigint[])`, [ids])).rows.map((r) => r.id)
    const links = [...posts.map((id) => `/channel#post-${id}`), ...projects.flatMap((id) => [`/projects/${id}`]), ...topics.map((id) => `/topics/${id}`)]
    await q.query(
      `delete from notifications where user_id = any($1::bigint[]) or link = any($2::text[]) or link like any($3::text[])`,
      [ids, links, projects.map((id) => `/work/${id}/%`)],
    )
    await q.query(`delete from posts where author_id = any($1::bigint[])`, [ids])
    await q.query(`delete from post_comments where author_id = any($1::bigint[])`, [ids])
    await q.query(`delete from post_reactions where user_id = any($1::bigint[])`, [ids])
    await q.query(`delete from projects where id = any($1::bigint[])`, [projects])
    await q.query(`delete from topic_comments where topic_id = any($1::bigint[]) or author_id = any($2::bigint[])`, [topics, ids])
    await q.query(`delete from topics where id = any($1::bigint[])`, [topics])
    await q.query(`delete from registrations where student_id = any($1::bigint[])`, [ids])
    await q.query(`delete from committee_members where user_id = any($1::bigint[])`, [ids])
    await q.query(`update users set is_active = false where id = any($1::bigint[]) and lower(email) <> $2`, [ids, KEEP_ACTIVE])
  }
  return { summary, files }
})

if (apply) {
  for (const key of result.files) await rm(join(config.uploadDir, key), { force: true })
}
console.log(apply ? 'Устгасан:' : 'Устгагдах (dry run — устгахын тулд --apply):')
for (const [k, v] of Object.entries(result.summary)) console.log(`  ${k}: ${v}`)
console.log(`  Дискнээс устах файл: ${result.files.length}`)
console.log(`  Идэвхтэй үлдэх: ${KEEP_ACTIVE}`)
await db.close()
