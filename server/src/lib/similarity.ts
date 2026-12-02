// Сэдвийн давхцлыг илрүүлэх (BPMN дэд процесс 5: «Сэдэв давхцсан уу?»). Токен зарцуулахгүй, скриптээр.
// Нийтлэг үгсийг хасаж, үгийн үндсийн (эхний 5 үсэг) олонлогийн Jaccard төстэй байдлыг тооцно.

const COMMON = new Set([
  // 5 үсгээр тайрсан хэлбэр ч мөн хасагдана (систе, удирд …)

  'систем', 'системийн', 'удирдлагын', 'удирдлага', 'бүртгэлийн', 'бүртгэл', 'вэб', 'веб', 'хөгжүүлэлт', 'хөгжүүлэх',
  'шинжилгээ', 'шинжилгээний', 'зохиомж', 'суурилсан', 'туслах', 'мэдээллийн', 'судалгаа', 'судалгааны', 'болон', 'ба',
  'хийх', 'платформ', 'аппликейшн', 'програм', 'дээр', 'оновчтой', 'байгууллагын',
])

const COMMON_STEMS = new Set([...COMMON].map((w) => w.slice(0, 5)))

export function titleStems(title: string): Set<string> {
  const out = new Set<string>()
  for (const w of title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (w.length < 3 || COMMON.has(w) || COMMON_STEMS.has(w.slice(0, 5))) continue
    // Монгол нөхцөл дагаврыг арилгахын тулд эхний 5 үсгийг үндэс гэж үзнэ (захиалга, захиалгын → захиа)
    out.add(w.slice(0, 5))
  }
  return out
}

export function titleSimilarity(a: string, b: string): number {
  const x = titleStems(a)
  const y = titleStems(b)
  if (!x.size || !y.size) return 0
  let inter = 0
  for (const s of x) if (y.has(s)) inter++
  return inter / (x.size + y.size - inter)
}

export const SIMILAR_THRESHOLD = 0.5

export function findSimilar<T extends { id: number; title: string }>(title: string, others: T[], exceptId?: number) {
  return others
    .filter((o) => o.id !== exceptId)
    .map((o) => ({ id: o.id, title: o.title, score: Math.round(titleSimilarity(title, o.title) * 100) / 100 }))
    .filter((o) => o.score >= SIMILAR_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
}
