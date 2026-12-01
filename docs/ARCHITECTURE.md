# Архитектур ба хөгжүүлэлтийн төлөвлөгөө

## 1. Ерөнхий бүтэц

```mermaid
flowchart LR
  U[Хэрэглэгч<br/>хөтөч] -->|HTTPS| FE[React SPA<br/>Vercel]
  FE -->|supabase-js<br/>JWT| API[Supabase<br/>PostgREST + Auth]
  API --> DB[(PostgreSQL<br/>RLS + trigger)]
```

- Frontend нь бизнес дүрмийг давхар шалгадаг (form validation) боловч **эцсийн хамгаалалт DB-д** байна: RLS policy, `before insert/update` trigger, `decide_topic` ба `save_inspection_evaluation` RPC.
- RPC-ууд `security invoker` тул дуудсан хэрэглэгчийн RLS бүрэн үйлчилнэ; RLS-ийн давталтаас сэргийлэхийн тулд `is_admin()`, `is_project_supervisor()` зэрэг туслах функцууд `security definer`.

## 2. Өгөгдлийн сангийн загвар (ERD)

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1 (trigger)"
  profiles ||--o| thesis_projects : "student_id (unique)"
  profiles ||--o{ thesis_projects : "supervisor_id"
  thesis_projects ||--o{ topic_decisions : "шийдвэрийн түүх"
  thesis_projects ||--o| reviewer_assignments : "project_id (unique)"
  profiles ||--o{ reviewer_assignments : "reviewer_id"
  reviewer_assignments ||--o| reviewer_reviews : "assignment_id (unique)"
  inspections ||--o{ inspection_criteria : ""
  thesis_projects ||--o{ inspection_evaluations : ""
  inspections ||--o{ inspection_evaluations : ""
  inspection_evaluations ||--o{ inspection_evaluation_items : ""
  inspection_criteria ||--o{ inspection_evaluation_items : ""
  score_components ||--o{ component_scores : ""
  thesis_projects ||--o{ component_scores : ""

  profiles { uuid id PK; text email; text full_name; app_role role; text student_code UK }
  thesis_projects { uuid id PK; uuid student_id FK; text title; topic_status status; uuid supervisor_id FK; text admin_comment }
  topic_decisions { uuid id PK; uuid project_id FK; topic_decision decision; text comment }
  inspections { uuid id PK; text name; int sort_order UK; date start_date; date due_date; bool is_open }
  inspection_criteria { uuid id PK; uuid inspection_id FK; text name; numeric max_score }
  inspection_evaluations { uuid id PK; uuid project_id FK; uuid inspection_id FK; uuid evaluator_id FK; numeric total_score; record_status status }
  inspection_evaluation_items { uuid id PK; uuid evaluation_id FK; uuid criterion_id FK; numeric score; text comment }
  reviewer_assignments { uuid id PK; uuid project_id FK; uuid reviewer_id FK; date due_date }
  reviewer_reviews { uuid id PK; uuid assignment_id FK; text conclusion; numeric score; record_status status }
  score_components { uuid id PK; text name; numeric max_score; component_source source }
  component_scores { uuid id PK; uuid project_id FK; uuid component_id FK; numeric score }
```

Мастер зааварт дурдсан `students`, `teachers`, `thesis_topics`, `supervisor_assignments` хүснэгтийг тусад нь үүсгээгүй: оюутан/багш нь `profiles.role`-оор, сэдэв нь `thesis_projects`-д, удирдагч нь `thesis_projects.supervisor_id`-аар илэрхийлэгдэнэ (нэг дипломд нэг удирдагч). Сэдвийн шийдвэрийн түүх `topic_decisions`-д хадгалагдана. `thesis_score_summary` нь `security_invoker` view.

### Сэдвийн төлөвийн шилжилт

```mermaid
stateDiagram-v2
  [*] --> draft: оюутан ноорог
  [*] --> submitted: оюутан илгээх
  draft --> submitted: оюутан илгээх
  submitted --> approved: админ батлах
  submitted --> revision_requested: админ засвар хүсэх (тайлбар заавал)
  submitted --> rejected: админ татгалзах (тайлбар заавал)
  revision_requested --> submitted: оюутан засаж дахин илгээх
  rejected --> submitted: оюутан засаж дахин илгээх
  approved --> [*]
```

## 3. Route

| Route | Эрх | Хуудас |
|---|---|---|
| `/login`, `/signup` | Нийтийн | Нэвтрэх, оюутны бүртгэл |
| `/profile` | Бүгд | Хэрэглэгчийн профайл |
| `/student` · `/student/topic` · `/student/thesis` | Оюутан | Хянах самбар · Сэдэв санал болгох · Миний диплом (явц, оноо, шүүмж) |
| `/admin` · `/admin/topics` · `/admin/theses` · `/admin/theses/:id` | Админ | Хянах самбар · Сэдэв батлах · Дипломын ажлууд (хуваарилалт) · Дэлгэрэнгүй |
| `/admin/inspections` · `/admin/report` · `/admin/users` | Админ | Үзлэг удирдах · Онооны тайлан · Хэрэглэгчид |
| `/teacher` · `/teacher/students` | Багш | Хянах самбар (хийх үнэлгээ) · Удирдаж буй оюутнууд |
| `/teacher/theses/:id` · `/teacher/theses/:id/inspections/:inspectionId` | Багш, админ | Дипломын дэлгэрэнгүй · Үзлэгийн үнэлгээний form |
| `/review` · `/review/:assignmentId` | Шүүмжлэгч, багш, админ | Шүүмжлэх диплом · Шүүмжийн form |

## 4. Багийн ажлын хуваарилалт (файлын эзэмшил)

Зэрэг засварлах зөрчлөөс сэргийлэхийн тулд файлыг эзэмшигчээр хуваарилна.

| Гишүүн | Үүрэг | Эзэмших файл |
|---|---|---|
| **A — Backend/DB** | Schema, RLS, trigger, RPC, seed, DB тест | `supabase/**`, `scripts/**`, `src/lib/api.ts`, `src/lib/types.ts` |
| **B — Frontend/UX** | Design system, layout, оюутан ба багшийн UI | `src/components/**`, `src/index.css`, `src/pages/student/**`, `src/pages/teacher/**` |
| **C — Integration/QA** | Админ, шүүмжлэгчийн UI, тест, баримт бичиг, demo | `src/pages/admin/**`, `src/pages/reviewer/**`, `src/pages/shared/**`, `docs/**`, `README.md` |

`src/App.tsx`, `src/lib/labels.ts` зэрэг нийтлэг файлд өөрчлөлт хийхээс өмнө багтаа мэдэгдэнэ.

## 5. 3 хоногийн төлөвлөгөө ба Definition of Done

| Өдөр | Ажил | Төлөв | Definition of Done |
|---|---|---|---|
| 1 | Schema, RLS, auth, layout, сэдэв CRUD, батлах, удирдагч хуваарилах | Код бэлэн | Login → сэдэв илгээх → батлах → удирдагч хуваарилах бодит Supabase дээр ажиллана |
| 2 | I–III үзлэг, шалгуур, validation, шүүмж, автомат оноо, тайлан, filter | Код бэлэн | Багш үнэлгээ илгээхэд оюутанд оноо харагдана; тайлан шүүгдэнэ; CSV татагдана |
| 3 | E2E тест, 5+ хэрэглэгчийн тест, heuristic үнэлгээ, UI сайжруулалт, deploy, demo | **Багийн хийх ажил** | `docs/USER_TEST.md`, `docs/HEURISTIC_EVALUATION.md` бодит үр дүнгээр бөглөгдсөн; Vercel дээр ажиллана |

Эрэмбэ: ажиллах функц → үндсэн шаардлага → өгөгдлийн бүрэн бүтэн байдал → usability → UI → тест → баримт бичиг.
