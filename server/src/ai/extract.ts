// Илгээсэн материалаас (PDF, DOCX, PPTX) текст гаргана — локал шалгалт болон DOCX/PPTX-ийг AI-д өгөхөд.
import { extractText as pdfText } from 'unpdf'
import mammoth from 'mammoth'
import JSZip from 'jszip'

export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const

const XML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const decodeXml = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => XML_ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

async function pptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer)
  const slides = Object.keys(zip.files)
    .map((name) => ({ name, n: Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(name)?.[1]) }))
    .filter((s) => Number.isFinite(s.n))
    .sort((a, b) => a.n - b.n)
  const parts: string[] = []
  for (const s of slides) {
    const xml = await zip.file(s.name)!.async('string')
    const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXml(m[1]))
    parts.push(`--- Слайд ${s.n} ---\n${runs.join(' ')}`)
  }
  return parts.join('\n')
}

export async function extractText(buffer: Buffer, mime: string): Promise<{ text: string; pages: number | null }> {
  if (mime === MIME.pdf) {
    const { text, totalPages } = await pdfText(new Uint8Array(buffer), { mergePages: true })
    return { text, pages: totalPages }
  }
  if (mime === MIME.docx) {
    const { value } = await mammoth.extractRawText({ buffer })
    return { text: value, pages: null }
  }
  if (mime === MIME.pptx) return { text: await pptxText(buffer), pages: null }
  throw new Error(`Дэмжихгүй файлын төрөл: ${mime}`)
}

/** Файлын эхний байтаар төрлийг шалгана (өргөтгөлийг хуурамчаар өөрчилсөн файлыг хүлээж авахгүй). */
export function sniffMime(buffer: Buffer, fileName: string, opts: { allowXlsx?: boolean } = {}): string | null {
  const ext = fileName.toLowerCase().split('.').pop()
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return ext === 'pdf' ? MIME.pdf : null
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  if (isZip && ext === 'docx') return MIME.docx
  if (isZip && ext === 'pptx') return MIME.pptx
  if (isZip && ext === 'xlsx' && opts.allowXlsx) return MIME.xlsx
  return null
}
