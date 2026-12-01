# Хүлээлгэн өгөх тэмдэглэл (2026-12-01)

Төслийг үргэлжлүүлэх багийн гишүүнд зориулав. Стек: **React + Node/Express API + PostgreSQL** (багийн шийдвэр, 2026-12-01).

## Одоогийн байдал

| Хэсэг | Төлөв | Шалгалт |
|---|---|---|
| Өгөгдлийн сангийн schema (`db/schema.sql`, 18 хүснэгт, view, trigger) | Бэлэн | `npm run test:schema` — 46/46 (PGlite) |
| Express API суурь + UC1 (нэвтрэх, 5 эрх, хэрэглэгч удирдах) | Бэлэн | `npm run test:api` — 18/18, `npm run typecheck:api` |
| React frontend (`src/`) | **Хуучин Supabase хувилбар** — API-д холбогдоогүй | `npm run build` |
| `supabase/`, `scripts/seed.mjs`, `scripts/test-db.mjs` | Хуучин хувилбар; frontend шилжсэний дараа устгана | — |
| Бодит PostgreSQL сервер дээр | **Туршаагүй** (зөвхөн PGlite) | — |

## Ажиллуулах

```powershell
npm install
Copy-Item .env.example .env
```

`.env`-д `JWT_SECRET` (32+ тэмдэгт), `SEED_DEMO_PASSWORD` (8+ тэмдэгт)-ийг бөглөнө. `DATABASE_URL` хоосон бол локал PGlite ашиглана (PostgreSQL суулгах шаардлагагүй).

```powershell
npm run api:seed
npm run api:dev
npm run dev
```

Demo бүртгэлүүд: `secretary@example.com`, `head@example.com`, `advisor1..3@example.com`, `reviewer@example.com`, `student1..3@example.com` — нууц үг нь `.env` доторх `SEED_DEMO_PASSWORD`.

## Дараагийн ажил (дарааллаар)

1. **D2-09 — Frontend-ийг API-д холбох** (Г3)
   - `src/lib/supabase.ts`-ийн оронд `fetch` + `Authorization: Bearer` толгойтой API client бичих; токеныг `localStorage`-д хадгалах.
   - `src/auth/AuthProvider.tsx`: `supabase.auth` → `POST /api/auth/login`, `GET /api/auth/me`; 401 ирвэл гаргах.
   - Эрхийн нэрс шинэчлэгдсэн: `admin` → `head`/`secretary`, `teacher` → `advisor` (`src/lib/types.ts`, `labels.ts`, `AppLayout.tsx`, `App.tsx`-ийн route).
   - Хэрэглэгчийн хуудас (`src/pages/admin/UsersPage.tsx`) → `GET/POST/PATCH /api/users`.
   - Оюутны өөрөө бүртгүүлэх (`SignupPage`)-ийг хасна: хэрэглэгчийг нарийн бичиг үүсгэнэ (UC1).
2. **D3-03 — UC2–UC3 API**: сэдвийн сан, сонгох/санал болгох, `decide_project()`-ээр батлах, удирдагч оноох.
3. **D4-01, D4-02 — UC4–UC6, UC8 API**: файл upload (≤20 MB), рубрикаар үнэлэх, шүүмж, Excel тайлан (`v_project_totals`).

## Баримт бичиг (Claude Docs — эзэмшигч Share цэсээр хуваалцана)

- 4 өдрийн төлөвлөгөө ба даалгавар
- Бизнес процессын тодорхойлолт (As-Is / To-Be)
- Use case ба системийн шаардлага (FR-01…FR-25, NFR)
- Өгөгдлийн сангийн зохиомж (ER, data dictionary)

## Анхааруулга

- Тэнхимийн загвар файлуудад (OneDrive zip) оюутны нэр, дүн, регистр, банкны данс байгаа. **Repo, слайд, seed өгөгдөлд хэзээ ч бүү оруул.** Зөвхөн бүтцийг нь ашиглана.
- `.env` файлыг commit хийхгүй (`.gitignore`-д бий).
- Нэвтрэлтийн түгжээ (5 буруу оролдлого → 15 мин) санах ойд хадгалагддаг; сервер дахин эхлэхэд арилна.
