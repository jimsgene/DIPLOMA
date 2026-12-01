# ДТЯУС — Тэнхимийн дипломын төслийн явцын удирдлагын систем

**Department Thesis Progress Management System (DTPMS)** — СЭЗИС-ийн МСМ-ийн тэнхимийн дипломын ажлын сэдэв батлах, удирдагч ба шүүмжлэгч хуваарилах, I–III үзлэгийн үнэлгээ бүртгэх, оноо нэгтгэх, тайлан гаргах веб систем (MVP).

> **Шилжилтийн үе (2026-12-01):** баг стекээ **React + Node/Express API + PostgreSQL** болгож шийдсэн. Шинэ backend `server/`, schema `db/schema.sql`-д байна. Доорх «Supabase»-тэй хэсгүүд нь хуучин хувилбарынх бөгөөд frontend-ийг API-д шилжүүлсний дараа (D2-09) хасагдана.

## Шинэ backend (Express + PostgreSQL)

| Зүйл | Байршил |
|---|---|
| Schema (18 хүснэгт, view, trigger) | `db/schema.sql` |
| Schema тест (46) | `npm run test:schema` |
| API код | `server/src/` (`app.ts`, `routes/`, `auth/`, `db/`) |
| API тест (UC1, 18) | `npm run test:api` |
| Type check | `npm run typecheck:api` |

PostgreSQL суулгаагүй бол API нь локал **PGlite**-г (`server/.data/pglite`) автоматаар ашиглана. Бодит PostgreSQL-д `.env`-д `DATABASE_URL`-г бөглөнө.

```powershell
Copy-Item .env.example .env
```

`.env`-д `JWT_SECRET` (32+ тэмдэгт) болон `SEED_DEMO_PASSWORD`-ийг бөглөөд:

```powershell
npm run api:seed
```

```powershell
npm run api:dev
```

API `http://localhost:4000`-д ажиллана; Vite dev server `/api` хүсэлтийг тийш дамжуулна.

| Method | Хаяг | Эрх | Тайлбар |
|---|---|---|---|
| GET | `/api/health` | — | Ажиллаж буй эсэх |
| POST | `/api/auth/login` | — | `{email, password}` → `{token, user}`; 5 буруу оролдлогод 15 мин түгжинэ |
| GET | `/api/auth/me` | Нэвтэрсэн | Өөрийн мэдээлэл |
| POST | `/api/auth/password` | Нэвтэрсэн | `{current_password, new_password}` |
| GET | `/api/users?role=&q=&active=` | secretary, head | Хэрэглэгчийн жагсаалт |
| POST | `/api/users` | secretary, head | Хэрэглэгч үүсгэх |
| PATCH | `/api/users/:id` | secretary, head | Мэдээлэл, эрх, идэвхтэй эсэх (өөрийн эрхийг өөрчлөхгүй) |
| POST | `/api/users/:id/reset-password` | secretary, head | Нууц үг шинэчлэх |

Токеныг `Authorization: Bearer <token>` толгойгоор илгээнэ. Хэрэглэгчийн эрх өөрчлөгдөх эсвэл идэвхгүй болоход хуучин токен шууд хүчингүй болно. Алдааны хариу: `{ error: { code, message, fields? } }` (монгол мессежтэй).

## Технологи

| Давхарга | Сонголт |
|---|---|
| Frontend | React 19 + Vite + TypeScript |
| UI | Tailwind CSS v4, өөрийн жижиг component систем (`src/components/ui.tsx`), Lucide icons |
| Routing | React Router |
| Backend / DB / Auth | Supabase (PostgreSQL + Auth) |
| Аюулгүй байдал | Supabase RLS, `security definer` туслах функц, trigger-ээр хамгаалсан workflow |
| DB тест | PGlite (локал WASM Postgres) — `npm run test:db` |
| Deployment | Vercel (`vercel.json` SPA rewrite) |

## Хурдан эхлэх

### 1. Supabase төсөл үүсгэх

1. <https://supabase.com> дээр шинэ төсөл үүсгэнэ.
2. **SQL Editor** → `supabase/migrations/20261201000000_init.sql` файлын агуулгыг бүтнээр нь хуулж ажиллуулна. Энэ нь хүснэгт, constraint, trigger, RLS policy болон тэнхимийн үнэлгээний анхны тохиргоог (I–III үзлэг × 4 шалгуур, хамгаалалт, шүүмж = нийт 100 оноо) үүсгэнэ.
3. **Authentication → Providers → Email**: demo/туршилтын үед *Confirm email*-ийг унтрааж болно (эс бөгөөс оюутан бүртгүүлсний дараа имэйлээ баталгаажуулах шаардлагатай).
4. **Project Settings → API** хэсгээс `Project URL`, `anon public` түлхүүр, `service_role` түлхүүрийг авна.

### 2. Орчны хувьсагч

```powershell
Copy-Item .env.example .env
```

`.env` файлыг бөглөнө:

| Хувьсагч | Хаана ашиглагдах | Тайлбар |
|---|---|---|
| `VITE_SUPABASE_URL` | frontend, seed | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | frontend | `anon public` түлхүүр |
| `SUPABASE_SERVICE_ROLE_KEY` | **зөвхөн seed скрипт** | Frontend-д, Vercel-д, Git-д хэзээ ч бүү оруул |
| `SEED_DEMO_PASSWORD` | seed скрипт | Demo хэрэглэгчдийн нийтлэг нууц үг (8+ тэмдэгт) |

### 3. Суулгах, demo өгөгдөл, ажиллуулах

```powershell
npm install
```

```powershell
npm run seed
```

```powershell
npm run dev
```

`npm run seed` нь 1 админ, 3 багш, 1 гадны шүүмжлэгч, 7 оюутан болон янз бүрийн төлөвтэй (батлагдсан, хянагдаж буй, засвар хүссэн, сэдэвгүй) дипломын ажил, үзлэгийн оноо, шүүмжлэгчийн хуваарилалтыг үүсгэнэ. Дахин ажиллуулахад давхардуулахгүй.

### Demo бүртгэлүүд

Бүх demo хэрэглэгчийн нууц үг нь `.env` доторх `SEED_DEMO_PASSWORD`.

| Эрх | Имэйл | Тайлбар |
|---|---|---|
| Администратор | `admin@example.com` | Тэнхимийн арга зүйч |
| Багш | `bold.teacher@example.com` | 2 оюутан удирддаг (Ану, Тэмүүлэн) |
| Багш | `saraa.teacher@example.com` | 1 оюутан удирддаг (Номин) |
| Багш | `ganaa.teacher@example.com` | Номины дипломын шүүмжлэгч |
| Шүүмжлэгч | `reviewer@example.com` | Анугийн дипломын шүүмжлэгч |
| Оюутан | `anu.student@example.com` | Батлагдсан, I–II үзлэг үнэлэгдсэн |
| Оюутан | `bilguun.student@example.com` | Сэдэв хянагдаж буй |
| Оюутан | `erdene.student@example.com` | Засвар хүссэн сэдэвтэй |
| Оюутан | `solongo.student@example.com` | Сэдэв илгээгээгүй |

> Бодит ашиглалтад шилжихдээ demo хэрэглэгчдийг устгаж, нууц үгийг солино.

## Тест

```powershell
npm run test:db
```

Migration-ийг локал PGlite дээр ажиллуулж, **64** шалгалтаар эрхийн хяналт ба бизнес дүрмийг шалгана. Үүнд: нэвтрээгүй хэрэглэгч өгөгдөл унших боломжгүй, оюутан өөрийн role-ийг өөрчлөх / бусдын дипломыг харах / өөртөө оноо өгөх боломжгүй, хуваарилагдаагүй багш үнэлгээ оруулах боломжгүй, хаагдсан үзлэгт засвар хийх боломжгүй, шалгуурын дээд онооноос хэтрэхгүй, шүүмж илгээсний дараа түгжигдэх, онооны автомат нэгтгэл зөв тооцогдох.

```powershell
npm run build
```

TypeScript type check + production build.

## Эрхийн түвшин

| Эрх | Боломж |
|---|---|
| **Админ** | Сэдэв батлах / татгалзах / засвар хүсэх, удирдагч ба шүүмжлэгч хуваарилах, үзлэгийн хугацаа, шалгуур, дээд оноо тохируулах, үзлэг нээх/хаах, хамгаалалтын оноо оруулах, тайлан, хэрэглэгчийн эрх өөрчлөх |
| **Багш / удирдагч** | Зөвхөн өөрт хуваарилагдсан оюутныг харах, нээлттэй үзлэгт шалгуур тус бүрээр оноо, тайлбар оруулах (ноорог/илгээх), шүүмжлэгчээр хуваарилагдсан бол шүүмж бичих |
| **Оюутан** | Сэдэв санал болгох, засвар хүссэн/татгалзсан үед засаж дахин илгээх, удирдагч, шүүмжлэгч, үзлэгийн хугацаа, илгээгдсэн оноо, тайлбар, шүүмжийг харах |
| **Шүүмжлэгч** | Зөвхөн өөрт хуваарилагдсан дипломыг харах, шүүмж (Хавсралт №2 бүтцээр) ба оноо оруулах, илгээх |

Эрхийг зөвхөн frontend дээр нуугаагүй — бүх хамгаалалт PostgreSQL-ийн RLS policy болон trigger түвшинд хэрэгжсэн. Шинэ хэрэглэгчийн role-ийг зөвхөн `app_metadata`-аас (service role) эсвэл админ өөрчилнө; хэрэглэгч өөрөө өөрчлөх оролдлогыг trigger хориглоно.

## Архитектур

Дэлгэрэнгүйг [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)-с (ERD, route, файлын эзэмшил) харна уу.

```
src/
  auth/            AuthProvider, хамгаалагдсан route
  components/      ui.tsx (Button, Card, Dialog, Table…), AppLayout, thesis.tsx (оноо, үзлэгийн карт), toast
  lib/             api.ts (Supabase query), types.ts, labels.ts (монгол нэршил), progress.ts (эрсдэлийн тооцоо)
  pages/
    student/       Хянах самбар, Сэдэв санал болгох, Миний диплом
    admin/         Хянах самбар, Сэдэв батлах, Дипломын ажлууд, Үзлэг удирдах, Онооны тайлан, Хэрэглэгчид
    teacher/       Хянах самбар, Удирдаж буй оюутнууд, Үзлэгийн үнэлгээний form
    reviewer/      Шүүмжлэх диплом, Шүүмжийн form
    shared/        Дипломын дэлгэрэнгүй (админ/багш/шүүмжлэгч)
supabase/migrations/   Schema + RLS + анхны тохиргоо
scripts/           seed.mjs, test-db.mjs
docs/              Архитектур, demo script, хэрэглэгчийн тест, heuristic үнэлгээний загвар
```

## Vercel-д байршуулах

1. Repository-г GitHub руу push хийнэ.
2. Vercel → *New Project* → repository-г сонгоно. Framework: **Vite** (автоматаар танина).
3. *Environment Variables*: зөвхөн `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. (`SUPABASE_SERVICE_ROLE_KEY`-г **оруулахгүй**.)
4. Deploy. Supabase → *Authentication → URL Configuration* хэсэгт Vercel-ийн домэйныг *Site URL* болгож тохируулна.

## Онооны тооцоо

- Үзлэг бүрийн оноо = шалгуурын онооны нийлбэр (DB trigger автоматаар тооцно).
- Нийт оноо = илгээгдсэн үзлэгүүд + илгээгдсэн шүүмжийн оноо + админы оруулсан хамгаалалтын оноо (`thesis_score_summary` view).
- Шалгуур, дээд оноо, үзлэгийн тоо, хугацааг **Үзлэг удирдах** хуудаснаас өөрчилнө; кодонд хатуу тогтоогоогүй.
- Анхны тохиргоо нь тэнхимийн "Системийн хөгжүүлэлт төрлийн дипломын төсөл" хүснэгтийн дагуу: I, II, III үзлэг тус бүр 10, урьдчилсан хамгаалалт 30, жинхэнэ хамгаалалт 30, шүүмж 10 = 100.

## Мэдэгдэж буй хязгаарлалт (MVP)

- Админ шинэ хэрэглэгчийг UI-аас шууд үүсгэх боломжгүй (service role шаардлагатай). Багш, шүүмжлэгч `/signup`-аар бүртгүүлж, админ эрхийг нь өөрчилнө. Эсвэл Supabase Dashboard → *Authentication → Add user*.
- Мэдэгдэл (имэйл/notification) хэрэгжээгүй.
- Файл хавсаргах (дипломын PDF) хэрэгжээгүй.
- Нэг оюутан нэг дипломын ажилтай байна (`thesis_projects.student_id` unique).
