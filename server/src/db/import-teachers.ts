// Тэнхимийн багш нарын мэдээллийг (ism-teachers.zip эсвэл задалсан хавтас) өгөгдлийн санд оруулна.
// Ажиллуулах: npm run api:import:teachers -- "C:\path\ism-teachers.zip"
//
// * Имэйлээр давхардлыг шалгана: байгаа бол профайлыг шинэчилж, эрх ба нууц үгийг хөндөхгүй.
// * Шинэ бүртгэлд санамсаргүй, хэнд ч мэдэгдэхгүй нууц үг өгнө — нарийн бичиг «Хэрэглэгчид» хэсгээс
//   «Нууц үг шинэчлэх»-ээр анхны нууц үгийг тохируулж, багшид өөрөө хүргэнэ.
// * Хувийн мэдээллийг repo-д хадгалахгүй; зураг UPLOAD_DIR/avatars-д (git-д орохгүй) хуулагдана.
import { randomBytes } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { z } from 'zod'
import { loadConfig } from '../config.ts'
import { getStorage } from '../lib/storage.ts'
import { hashPassword } from '../auth/tokens.ts'
import { connect, migrate } from './connect.ts'

const source = process.argv[2]
if (!source || !existsSync(source)) {
  console.error('Хэрэглээ: npm run api:import:teachers -- <ism-teachers.zip эсвэл хавтас>')
  process.exit(1)
}

const teacherSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  order: z.number().int(),
  name: z.string().min(2).max(120),
  position: z.string().nullable().optional(),
  degree: z.string().nullable().optional(),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  office: z.string().nullable().optional(),
  photo: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  courses: z.array(z.string()).nullable().optional(),
  research: z.array(z.string()).nullable().optional(),
})

// Zip эсвэл хавтаснаас файл уншигч
async function opener(path: string): Promise<(name: string) => Promise<Buffer | null>> {
  if (statSync(path).isDirectory()) {
    return async (name) => (existsSync(join(path, name)) ? readFile(join(path, name)) : null)
  }
  const zip = await JSZip.loadAsync(await readFile(path))
  const prefix = Object.keys(zip.files).find((f) => f.endsWith('teachers.json'))?.replace(/teachers\.json$/, '') ?? ''
  return async (name) => {
    const f = zip.file(prefix + name)
    return f ? Buffer.from(await f.async('uint8array')) : null
  }
}

const read = await opener(source)
const raw = await read('teachers.json')
if (!raw) {
  console.error('teachers.json олдсонгүй.')
  process.exit(1)
}
const parsed = JSON.parse(raw.toString('utf8'))
const teachers = z.array(teacherSchema).parse(Array.isArray(parsed) ? parsed : parsed.teachers)

const config = loadConfig()
const db = await connect(config)
await migrate(db)
const storage = getStorage(config)

let created = 0
let updated = 0
let photos = 0
for (const t of teachers.sort((a, b) => a.order - b.order)) {
  let photoKey: string | null = null
  if (t.photo) {
    const img = await read(t.photo)
    // Зөвхөн JPEG/PNG (эхний байтаар шалгана)
    const isJpeg = img && img[0] === 0xff && img[1] === 0xd8
    const isPng = img && img.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    if (img && (isJpeg || isPng) && img.length < 5 * 1024 * 1024) {
      photoKey = `avatars/${t.id}.${isPng ? 'png' : 'jpg'}`
      await storage.put(photoKey, img, isPng ? 'image/png' : 'image/jpeg')
      photos++
    }
  }
  const role = t.order === 1 ? 'head' : 'advisor'
  const position = t.position ?? null
  const unusable = await hashPassword(randomBytes(24).toString('base64url'), config.bcryptCost)
  const res = await db.tx({ userId: null, role: 'secretary' }, (q) =>
    q.query<{ inserted: boolean }>(
      `insert into users (email, password_hash, full_name, role, position, degree, office, bio, research, courses, photo_key, organization)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'СЭЗИС, МСМ-ийн тэнхим')
       on conflict ((lower(email))) do update set
         full_name = excluded.full_name, position = excluded.position, degree = excluded.degree, office = excluded.office,
         bio = excluded.bio, research = excluded.research, courses = excluded.courses,
         photo_key = coalesce(excluded.photo_key, users.photo_key), organization = excluded.organization
       returning (xmax = 0) as inserted`,
      [t.email, unusable, t.name, role, position, t.degree ?? null, t.office ?? null, t.bio ?? null, t.research ?? [], t.courses ?? [], photoKey],
    ),
  )
  if (res.rows[0].inserted) created++
  else updated++
}

console.log(`Багш нар: ${created} шинээр нэмэгдсэн, ${updated} шинэчлэгдсэн, ${photos} зураг.`)
if (created) console.log('Шинэ бүртгэлийн нууц үгийг «Хэрэглэгчид» хэсгээс «Нууц үг шинэчлэх»-ээр тохируулна уу.')
await db.close()
