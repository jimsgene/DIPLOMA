// UC1 өөр урсгал 2a: 5 удаа буруу оролдвол 15 минут түгжинэ.
// MVP-д санах ойд хадгална (сервер дахин эхлэхэд арилна) — олон серверт Redis эсвэл DB рүү шилжүүлнэ.
export interface LoginLimiter {
  isLocked(key: string): number // үлдсэн секунд, 0 = түгжээгүй
  fail(key: string): void
  reset(key: string): void
}

export function createLoginLimiter(maxAttempts = 5, lockMs = 15 * 60 * 1000, now = () => Date.now()): LoginLimiter {
  const state = new Map<string, { count: number; until: number }>()
  return {
    isLocked(key) {
      const s = state.get(key)
      if (!s || s.until <= now()) return 0
      return Math.ceil((s.until - now()) / 1000)
    },
    fail(key) {
      const s = state.get(key) ?? { count: 0, until: 0 }
      if (s.until && s.until <= now()) {
        s.count = 0
        s.until = 0
      }
      s.count += 1
      if (s.count >= maxAttempts) s.until = now() + lockMs
      state.set(key, s)
    },
    reset(key) {
      state.delete(key)
    },
  }
}
