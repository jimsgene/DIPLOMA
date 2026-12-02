// Локал UPLOAD_DIR дахь файлуудыг Azure Blob Storage руу нэг удаа хуулна (cloud руу шилжихэд).
//   npm run api:storage:upload            — хэдэн файл хуулагдахыг л тоолно (dry run)
//   npm run api:storage:upload -- --apply — бодитоор хуулна
// .env-д AZURE_STORAGE_CONNECTION_STRING (ба AZURE_STORAGE_CONTAINER) байх ёстой. Хуулсны дараа STORAGE_PROVIDER=azure болгоно.
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { loadConfig } from '../config.ts'
import { getStorage } from '../lib/storage.ts'

const apply = process.argv.includes('--apply')
const config = loadConfig()
if (!config.storage.azureConnectionString) {
  console.error('AZURE_STORAGE_CONNECTION_STRING тохируулаагүй байна (.env).')
  process.exit(1)
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const out: string[] = []
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walk(p)))
    else if (e.isFile()) out.push(p)
  }
  return out
}

const files = await walk(config.uploadDir)
console.log(`${config.uploadDir}: ${files.length} файл`)
if (!apply) {
  console.log('Dry run — хуулахын тулд: npm run api:storage:upload -- --apply')
  process.exit(0)
}
const azure = getStorage({ ...config, storage: { ...config.storage, provider: 'azure' } })
let done = 0
for (const f of files) {
  const key = relative(config.uploadDir, f).split(sep).join('/')
  await azure.put(key, await readFile(f))
  done++
  if (done % 20 === 0) console.log(`  ${done}/${files.length}`)
}
console.log(`Хуулсан: ${done} файл → контейнер «${config.storage.azureContainer}»`)
