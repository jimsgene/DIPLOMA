-- =====================================================================
-- ДТЯУС — Тэнхимийн дипломын төслийн явцын удирдлагын систем
-- Эхний migration: schema, constraint, trigger, RLS, анхны тохиргоо
-- =====================================================================

-- gen_random_uuid() нь PostgreSQL 13+ дээр суурилагдсан тул нэмэлт extension шаардлагагүй.

-- ---------------------------------------------------------------------
-- 1. Enum төрлүүд
-- ---------------------------------------------------------------------
create type public.app_role as enum ('admin', 'teacher', 'student', 'reviewer');

create type public.topic_status as enum (
  'draft',              -- ноорог
  'submitted',          -- хянуулахаар илгээсэн
  'revision_requested', -- засвар хүссэн
  'rejected',           -- татгалзсан
  'approved'            -- батлагдсан
);

create type public.thesis_type as enum (
  'development',     -- Системийн хөгжүүлэлт
  'analysis_design', -- Системийн шинжилгээ ба зохиомж
  'research',        -- Судалгааны ажил
  'innovation'       -- Инновацийн судалгаа
);

create type public.record_status as enum ('draft', 'submitted');

create type public.topic_decision as enum ('approved', 'rejected', 'revision_requested');

create type public.component_source as enum ('manual', 'review');

-- ---------------------------------------------------------------------
-- 2. Хүснэгтүүд
-- ---------------------------------------------------------------------

-- Хэрэглэгчийн profile (auth.users-тэй 1:1)
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  full_name    text not null default '',
  role         public.app_role not null default 'student',
  student_code text,
  phone        text,
  position     text, -- багшийн албан тушаал / эрдмийн зэрэг
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_student_code_unique unique (student_code)
);

-- Дипломын ажил (сэдэв + удирдагч). Нэг оюутанд нэг идэвхтэй диплом.
create table public.thesis_projects (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references public.profiles (id) on delete cascade,
  title             text not null,
  description       text not null default '',
  problem_statement text not null default '',
  objectives        text not null default '',
  methodology       text not null default '',
  expected_results  text not null default '',
  thesis_type       public.thesis_type not null default 'development',
  organization      text not null default '', -- захиалагч / судалгааны байгууллага
  academic_year     text not null default '2026-2027',
  status            public.topic_status not null default 'draft',
  admin_comment     text,
  submitted_at      timestamptz,
  decided_at        timestamptz,
  decided_by        uuid references public.profiles (id) on delete set null,
  supervisor_id     uuid references public.profiles (id) on delete set null,
  supervisor_assigned_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint thesis_projects_student_unique unique (student_id),
  constraint thesis_projects_title_not_blank check (length(btrim(title)) >= 5),
  constraint thesis_projects_supervisor_only_when_approved
    check (supervisor_id is null or status = 'approved')
);

-- Сэдвийн шийдвэрийн түүх (батлах / татгалзах / засвар хүсэх)
create table public.topic_decisions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.thesis_projects (id) on delete cascade,
  decision    public.topic_decision not null,
  comment     text,
  decided_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint topic_decisions_comment_required
    check (decision = 'approved' or length(btrim(coalesce(comment, ''))) > 0)
);

-- Үзлэг (I, II, III ...). Дээд оноо нь шалгууруудын нийлбэрээр тодорхойлогдоно.
create table public.inspections (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text not null default '',
  sort_order  int not null,
  start_date  date,
  due_date    date,
  is_open     boolean not null default true, -- үнэлгээ оруулах/засах боломжтой эсэх
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint inspections_sort_unique unique (sort_order),
  constraint inspections_dates check (start_date is null or due_date is null or start_date <= due_date)
);

create table public.inspection_criteria (
  id            uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  name          text not null,
  max_score     numeric(5, 2) not null,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint inspection_criteria_max_positive check (max_score > 0 and max_score <= 100)
);

-- Нэг дипломын нэг үзлэгийн үнэлгээ
create table public.inspection_evaluations (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.thesis_projects (id) on delete cascade,
  inspection_id uuid not null references public.inspections (id) on delete cascade,
  evaluator_id  uuid references public.profiles (id) on delete set null,
  feedback      text not null default '',
  total_score   numeric(6, 2) not null default 0,
  status        public.record_status not null default 'draft',
  evaluated_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint inspection_evaluations_unique unique (project_id, inspection_id),
  constraint inspection_evaluations_total_nonneg check (total_score >= 0)
);

-- Шалгуур тус бүрийн оноо
create table public.inspection_evaluation_items (
  id            uuid primary key default gen_random_uuid(),
  evaluation_id uuid not null references public.inspection_evaluations (id) on delete cascade,
  criterion_id  uuid not null references public.inspection_criteria (id) on delete cascade,
  score         numeric(5, 2) not null,
  comment       text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint inspection_evaluation_items_unique unique (evaluation_id, criterion_id),
  constraint inspection_evaluation_items_score_nonneg check (score >= 0)
);

-- Шүүмжлэгчийн хуваарилалт (нэг дипломд нэг шүүмжлэгч)
create table public.reviewer_assignments (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.thesis_projects (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  due_date    date,
  assigned_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint reviewer_assignments_project_unique unique (project_id)
);

-- Шүүмж (Хавсралт №2-ын бүтцээр)
create table public.reviewer_reviews (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.reviewer_assignments (id) on delete cascade,
  significance  text not null default '', -- сэдвийн шинэлэг тал, ач холбогдол
  analysis      text not null default '', -- бүлэг бүрийн агуулгын шинжилгээ
  weaknesses    text not null default '', -- анхааруулга
  conclusion    text not null default '', -- дүгнэлт
  score         numeric(5, 2),
  status        public.record_status not null default 'draft',
  submitted_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint reviewer_reviews_assignment_unique unique (assignment_id),
  constraint reviewer_reviews_score_nonneg check (score is null or score >= 0)
);

-- Үзлэгээс бусад онооны бүрэлдэхүүн (урьдчилсан/жинхэнэ хамгаалалт, шүүмж)
create table public.score_components (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  max_score   numeric(5, 2) not null,
  source      public.component_source not null default 'manual',
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint score_components_max_positive check (max_score > 0 and max_score <= 100)
);

-- Гараар оруулах бүрэлдэхүүний оноо (зөвхөн админ)
create table public.component_scores (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.thesis_projects (id) on delete cascade,
  component_id uuid not null references public.score_components (id) on delete cascade,
  score        numeric(5, 2) not null,
  comment      text not null default '',
  entered_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint component_scores_unique unique (project_id, component_id),
  constraint component_scores_nonneg check (score >= 0)
);

create index thesis_projects_status_idx on public.thesis_projects (status);
create index thesis_projects_supervisor_idx on public.thesis_projects (supervisor_id);
create index topic_decisions_project_idx on public.topic_decisions (project_id);
create index inspection_criteria_inspection_idx on public.inspection_criteria (inspection_id);
create index inspection_evaluations_project_idx on public.inspection_evaluations (project_id);
create index inspection_evaluation_items_eval_idx on public.inspection_evaluation_items (evaluation_id);
create index reviewer_assignments_reviewer_idx on public.reviewer_assignments (reviewer_id);
create index component_scores_project_idx on public.component_scores (project_id);

-- ---------------------------------------------------------------------
-- 3. Туслах функцууд (security definer — RLS давталтаас сэргийлнэ)
-- ---------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

create or replace function public.is_project_student(p_project uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.thesis_projects where id = p_project and student_id = auth.uid()) $$;

create or replace function public.is_project_supervisor(p_project uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.thesis_projects where id = p_project and supervisor_id = auth.uid()) $$;

create or replace function public.is_project_reviewer(p_project uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.reviewer_assignments where project_id = p_project and reviewer_id = auth.uid()) $$;

-- Тухайн хэрэглэгч дипломд ямар нэг байдлаар хамааралтай эсэх
create or replace function public.can_view_project(p_project uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
      or public.is_project_student(p_project)
      or public.is_project_supervisor(p_project)
      or public.is_project_reviewer(p_project)
$$;

-- Profile-ийг харах эрх: өөрөө, админ, эсвэл нэг дипломд хамааралтай хүмүүс
create or replace function public.can_view_profile(p_profile uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_profile = auth.uid()
      or public.is_admin()
      or exists (
        select 1 from public.thesis_projects tp
        left join public.reviewer_assignments ra on ra.project_id = tp.id
        where (tp.student_id = p_profile or tp.supervisor_id = p_profile or ra.reviewer_id = p_profile)
          and (tp.student_id = auth.uid() or tp.supervisor_id = auth.uid() or ra.reviewer_id = auth.uid())
      )
$$;

-- ---------------------------------------------------------------------
-- 4. Trigger-ууд
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','thesis_projects','inspections','inspection_criteria','inspection_evaluations',
    'inspection_evaluation_items','reviewer_assignments','reviewer_reviews','score_components','component_scores'
  ] loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- Шинэ auth хэрэглэгч үүсэхэд profile үүсгэнэ.
-- Role-ийг ЗӨВХӨН app_metadata-аас авна (хэрэглэгч өөрөө тохируулах боломжгүй).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_role public.app_role;
begin
  begin
    v_role := coalesce((new.raw_app_meta_data ->> 'role')::public.app_role, 'student');
  exception when others then
    v_role := 'student';
  end;
  insert into public.profiles (id, email, full_name, role, student_code)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    v_role,
    case when v_role = 'student' then nullif(new.raw_user_meta_data ->> 'student_code', '') end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Хэрэглэгч өөрийн role, имэйлийг өөрчлөхийг хориглоно (админаас бусад)
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Та өөрийн эрхийн түвшинг өөрчлөх эрхгүй.' using errcode = '42501';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Имэйл хаягийг өөрчлөх боломжгүй.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Оюутны сэдвийн ажлын урсгалыг хамгаална
create or replace function public.guard_thesis_project()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    -- админ: удирдагчийг зөвхөн багш эрхтэй хэрэглэгчээр оноох
    if new.supervisor_id is not null and (tg_op = 'INSERT' or new.supervisor_id is distinct from old.supervisor_id) then
      if not exists (select 1 from public.profiles where id = new.supervisor_id and role = 'teacher') then
        raise exception 'Удирдагчаар зөвхөн багш эрхтэй хэрэглэгчийг оноох боломжтой.';
      end if;
      new.supervisor_assigned_at := now();
    end if;
    if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
      new.submitted_at := now();
    end if;
    return new;
  end if;

  -- Оюутан
  if tg_op = 'INSERT' then
    if new.student_id <> auth.uid() then
      raise exception 'Зөвхөн өөрийн нэр дээр сэдэв үүсгэх боломжтой.' using errcode = '42501';
    end if;
    if new.status not in ('draft', 'submitted') then
      raise exception 'Сэдвийн төлөв буруу байна.' using errcode = '42501';
    end if;
    new.supervisor_id := null;
    new.supervisor_assigned_at := null;
    new.admin_comment := null;
    new.decided_at := null;
    new.decided_by := null;
  else
    if old.status not in ('draft', 'revision_requested', 'rejected') then
      raise exception 'Энэ төлөвт байгаа сэдвийг засах боломжгүй.' using errcode = '42501';
    end if;
    if new.status not in ('draft', 'submitted') then
      raise exception 'Сэдвийн төлөв буруу байна.' using errcode = '42501';
    end if;
    if new.student_id is distinct from old.student_id
       or new.supervisor_id is distinct from old.supervisor_id
       or new.admin_comment is distinct from old.admin_comment
       or new.decided_at is distinct from old.decided_at
       or new.decided_by is distinct from old.decided_by then
      raise exception 'Энэ талбарыг өөрчлөх эрхгүй.' using errcode = '42501';
    end if;
  end if;

  if new.status = 'submitted' then
    new.submitted_at := now();
  end if;
  return new;
end $$;

create trigger thesis_projects_guard before insert or update on public.thesis_projects
  for each row execute function public.guard_thesis_project();

-- Шүүмжлэгчээр багш эсвэл шүүмжлэгч эрхтэй, тухайн оюутны удирдагч биш хүнийг оноох
create or replace function public.guard_reviewer_assignment()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = new.reviewer_id and role in ('teacher', 'reviewer')) then
    raise exception 'Шүүмжлэгчээр зөвхөн багш эсвэл шүүмжлэгч эрхтэй хэрэглэгчийг оноох боломжтой.';
  end if;
  if exists (select 1 from public.thesis_projects where id = new.project_id and supervisor_id = new.reviewer_id) then
    raise exception 'Удирдагч багш өөрийн оюутны шүүмжлэгч байж болохгүй.';
  end if;
  if not exists (select 1 from public.thesis_projects where id = new.project_id and status = 'approved') then
    raise exception 'Зөвхөн батлагдсан сэдэвтэй дипломд шүүмжлэгч оноох боломжтой.';
  end if;
  return new;
end $$;

create trigger reviewer_assignments_guard before insert or update on public.reviewer_assignments
  for each row execute function public.guard_reviewer_assignment();

-- Шалгуурын оноо дээд оноонос хэтрэхгүй
create or replace function public.validate_evaluation_item()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_max numeric;
  v_crit_inspection uuid;
  v_eval_inspection uuid;
begin
  select max_score, inspection_id into v_max, v_crit_inspection
  from public.inspection_criteria where id = new.criterion_id;
  select inspection_id into v_eval_inspection
  from public.inspection_evaluations where id = new.evaluation_id;
  if v_crit_inspection is distinct from v_eval_inspection then
    raise exception 'Шалгуур тухайн үзлэгт хамаарахгүй байна.';
  end if;
  if new.score > v_max then
    raise exception 'Оноо шалгуурын дээд оноо (%)-оос хэтэрсэн байна.', v_max;
  end if;
  return new;
end $$;

create trigger inspection_evaluation_items_validate before insert or update on public.inspection_evaluation_items
  for each row execute function public.validate_evaluation_item();

-- Шалгуурын оноонуудын нийлбэрийг автоматаар тооцоолно
create or replace function public.recalc_evaluation_total()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_eval uuid := coalesce(new.evaluation_id, old.evaluation_id);
begin
  update public.inspection_evaluations
     set total_score = coalesce((select sum(score) from public.inspection_evaluation_items where evaluation_id = v_eval), 0)
   where id = v_eval;
  return null;
end $$;

create trigger inspection_evaluation_items_total after insert or update or delete on public.inspection_evaluation_items
  for each row execute function public.recalc_evaluation_total();

-- Үзлэгийн үнэлгээ: хаалттай үзлэгт багш засвар хийхгүй, батлагдаагүй дипломд үнэлгээ өгөхгүй
create or replace function public.guard_inspection_evaluation()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.thesis_projects where id = new.project_id and status = 'approved') then
    raise exception 'Сэдэв батлагдаагүй дипломд үзлэгийн үнэлгээ өгөх боломжгүй.';
  end if;
  if auth.uid() is not null and not public.is_admin() then
    if not exists (select 1 from public.inspections where id = new.inspection_id and is_open) then
      raise exception 'Энэ үзлэг хаагдсан тул үнэлгээ оруулах, засах боломжгүй.' using errcode = '42501';
    end if;
    new.evaluator_id := auth.uid();
  end if;
  if new.status = 'submitted' then
    new.evaluated_at := now();
  end if;
  return new;
end $$;

create trigger inspection_evaluations_guard before insert or update of project_id, inspection_id, evaluator_id, feedback, status on public.inspection_evaluations
  for each row execute function public.guard_inspection_evaluation();

-- Шүүмж: илгээсний дараа зөвхөн админ засна, оноо дээд хэмжээнээс хэтрэхгүй
create or replace function public.guard_reviewer_review()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_max numeric;
begin
  if tg_op = 'UPDATE' and old.status = 'submitted' and auth.uid() is not null and not public.is_admin() then
    raise exception 'Илгээсэн шүүмжийг засах боломжгүй. Тэнхимд хандана уу.' using errcode = '42501';
  end if;
  select max_score into v_max from public.score_components where source = 'review' order by sort_order limit 1;
  if new.score is not null and v_max is not null and new.score > v_max then
    raise exception 'Шүүмжийн оноо дээд оноо (%)-оос хэтэрсэн байна.', v_max;
  end if;
  if new.status = 'submitted' then
    if new.score is null then
      raise exception 'Шүүмж илгээхийн өмнө оноо оруулна уу.';
    end if;
    if length(btrim(new.conclusion)) = 0 then
      raise exception 'Шүүмж илгээхийн өмнө дүгнэлт бичнэ үү.';
    end if;
    if tg_op = 'INSERT' or old.status is distinct from 'submitted' then
      new.submitted_at := now();
    end if;
  end if;
  return new;
end $$;

create trigger reviewer_reviews_guard before insert or update on public.reviewer_reviews
  for each row execute function public.guard_reviewer_review();

-- Гараар оруулах оноо дээд хэмжээнээс хэтрэхгүй
create or replace function public.validate_component_score()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_max numeric; v_source public.component_source;
begin
  select max_score, source into v_max, v_source from public.score_components where id = new.component_id;
  if v_source <> 'manual' then
    raise exception 'Энэ бүрэлдэхүүний оноо шүүмжээс автоматаар тооцогдоно.';
  end if;
  if new.score > v_max then
    raise exception 'Оноо дээд оноо (%)-оос хэтэрсэн байна.', v_max;
  end if;
  new.entered_by := coalesce(auth.uid(), new.entered_by);
  return new;
end $$;

create trigger component_scores_validate before insert or update on public.component_scores
  for each row execute function public.validate_component_score();

-- ---------------------------------------------------------------------
-- 5. RPC функцууд (security invoker — RLS бүрэн үйлчилнэ)
-- ---------------------------------------------------------------------

-- Админ сэдвийн шийдвэр гаргах (түүх хадгална)
create or replace function public.decide_topic(p_project uuid, p_decision public.topic_decision, p_comment text default null)
returns public.thesis_projects
language plpgsql security invoker set search_path = public
as $$
declare v_row public.thesis_projects;
begin
  if not public.is_admin() then
    raise exception 'Зөвхөн тэнхимийн администратор сэдэв батлах эрхтэй.' using errcode = '42501';
  end if;
  if p_decision <> 'approved' and length(btrim(coalesce(p_comment, ''))) = 0 then
    raise exception 'Татгалзах эсвэл засвар хүсэх үед тайлбар заавал бичнэ.';
  end if;
  select * into v_row from public.thesis_projects where id = p_project for update;
  if not found then
    raise exception 'Дипломын ажил олдсонгүй.';
  end if;
  if v_row.status <> 'submitted' then
    raise exception 'Зөвхөн хянуулахаар илгээсэн сэдэвт шийдвэр гаргана.';
  end if;

  insert into public.topic_decisions (project_id, decision, comment, decided_by)
  values (p_project, p_decision, nullif(btrim(p_comment), ''), auth.uid());

  update public.thesis_projects
     set status = p_decision::text::public.topic_status,
         admin_comment = nullif(btrim(p_comment), ''),
         decided_at = now(),
         decided_by = auth.uid()
   where id = p_project
  returning * into v_row;
  return v_row;
end $$;

-- Үзлэгийн үнэлгээг шалгуур тус бүрийн оноотой нь нэг гүйлгээгээр хадгална.
-- p_items: [{"criterion_id": "...", "score": 2.5, "comment": "..."}]
create or replace function public.save_inspection_evaluation(
  p_project uuid,
  p_inspection uuid,
  p_feedback text,
  p_status public.record_status,
  p_items jsonb
)
returns public.inspection_evaluations
language plpgsql security invoker set search_path = public
as $$
declare
  v_eval public.inspection_evaluations;
  v_item jsonb;
  v_missing int;
begin
  if not (public.is_admin() or public.is_project_supervisor(p_project)) then
    raise exception 'Зөвхөн хуваарилагдсан удирдагч багш үнэлгээ оруулах эрхтэй.' using errcode = '42501';
  end if;

  if p_status = 'submitted' then
    select count(*) into v_missing
    from public.inspection_criteria c
    where c.inspection_id = p_inspection
      and not exists (
        select 1 from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
        where (e ->> 'criterion_id')::uuid = c.id and (e ->> 'score') is not null
      );
    if v_missing > 0 then
      raise exception 'Илгээхийн өмнө бүх шалгуурт оноо өгнө үү (% шалгуур дутуу).', v_missing;
    end if;
  end if;

  insert into public.inspection_evaluations (project_id, inspection_id, evaluator_id, feedback, status)
  values (p_project, p_inspection, auth.uid(), coalesce(p_feedback, ''), p_status)
  on conflict (project_id, inspection_id)
  do update set feedback = excluded.feedback, status = excluded.status, evaluator_id = excluded.evaluator_id
  returning * into v_eval;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if (v_item ->> 'score') is null then
      delete from public.inspection_evaluation_items
       where evaluation_id = v_eval.id and criterion_id = (v_item ->> 'criterion_id')::uuid;
    else
      insert into public.inspection_evaluation_items (evaluation_id, criterion_id, score, comment)
      values (v_eval.id, (v_item ->> 'criterion_id')::uuid, (v_item ->> 'score')::numeric, coalesce(v_item ->> 'comment', ''))
      on conflict (evaluation_id, criterion_id)
      do update set score = excluded.score, comment = excluded.comment;
    end if;
  end loop;

  select * into v_eval from public.inspection_evaluations where id = v_eval.id;
  return v_eval;
end $$;

-- ---------------------------------------------------------------------
-- 6. Онооны нэгдсэн view (security_invoker — RLS үйлчилнэ)
-- ---------------------------------------------------------------------
create or replace view public.thesis_score_summary
with (security_invoker = true)
as
with insp as (
  select i.id, coalesce(sum(c.max_score), 0) as max_score
  from public.inspections i
  left join public.inspection_criteria c on c.inspection_id = i.id
  group by i.id
),
comp as (
  select coalesce(sum(max_score), 0) as max_score from public.score_components
)
select
  tp.id as project_id,
  tp.student_id,
  tp.supervisor_id,
  (select count(*) from insp)::int as inspection_count,
  (select count(*) from public.inspection_evaluations e
     where e.project_id = tp.id and e.status = 'submitted')::int as submitted_inspection_count,
  coalesce((select sum(e.total_score) from public.inspection_evaluations e
     where e.project_id = tp.id and e.status = 'submitted'), 0)::numeric(6,2) as inspection_score,
  (select coalesce(sum(max_score), 0) from insp)::numeric(6,2) as inspection_max,
  coalesce((select rr.score from public.reviewer_reviews rr
     join public.reviewer_assignments ra on ra.id = rr.assignment_id
     where ra.project_id = tp.id and rr.status = 'submitted'), 0)::numeric(6,2) as review_score,
  coalesce((select sum(cs.score) from public.component_scores cs where cs.project_id = tp.id), 0)::numeric(6,2) as component_score,
  ((select coalesce(sum(max_score), 0) from insp) + (select max_score from comp))::numeric(6,2) as total_max,
  (
    coalesce((select sum(e.total_score) from public.inspection_evaluations e
       where e.project_id = tp.id and e.status = 'submitted'), 0)
    + coalesce((select rr.score from public.reviewer_reviews rr
       join public.reviewer_assignments ra on ra.id = rr.assignment_id
       where ra.project_id = tp.id and rr.status = 'submitted'), 0)
    + coalesce((select sum(cs.score) from public.component_scores cs where cs.project_id = tp.id), 0)
  )::numeric(6,2) as total_score
from public.thesis_projects tp;

-- ---------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.thesis_projects enable row level security;
alter table public.topic_decisions enable row level security;
alter table public.inspections enable row level security;
alter table public.inspection_criteria enable row level security;
alter table public.inspection_evaluations enable row level security;
alter table public.inspection_evaluation_items enable row level security;
alter table public.reviewer_assignments enable row level security;
alter table public.reviewer_reviews enable row level security;
alter table public.score_components enable row level security;
alter table public.component_scores enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (public.can_view_profile(id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- thesis_projects
create policy thesis_select on public.thesis_projects for select to authenticated
  using (public.is_admin() or student_id = auth.uid() or supervisor_id = auth.uid() or public.is_project_reviewer(id));
create policy thesis_student_insert on public.thesis_projects for insert to authenticated
  with check (student_id = auth.uid() and public.current_app_role() = 'student');
create policy thesis_student_update on public.thesis_projects for update to authenticated
  using (student_id = auth.uid() and status in ('draft', 'revision_requested', 'rejected'))
  with check (student_id = auth.uid());
create policy thesis_admin_all on public.thesis_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- topic_decisions
create policy topic_decisions_select on public.topic_decisions for select to authenticated
  using (public.is_admin() or public.is_project_student(project_id) or public.is_project_supervisor(project_id));
create policy topic_decisions_admin_insert on public.topic_decisions for insert to authenticated
  with check (public.is_admin());

-- inspections, criteria, score_components: бүх нэвтэрсэн хэрэглэгч харна, админ удирдана
create policy inspections_select on public.inspections for select to authenticated using (true);
create policy inspections_admin on public.inspections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy criteria_select on public.inspection_criteria for select to authenticated using (true);
create policy criteria_admin on public.inspection_criteria for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy components_select on public.score_components for select to authenticated using (true);
create policy components_admin on public.score_components for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- inspection_evaluations
create policy evaluations_select on public.inspection_evaluations for select to authenticated
  using (
    public.is_admin()
    or public.is_project_supervisor(project_id)
    or (public.is_project_student(project_id) and status = 'submitted')
    or (public.is_project_reviewer(project_id) and status = 'submitted')
  );
create policy evaluations_write on public.inspection_evaluations for insert to authenticated
  with check (public.is_admin() or public.is_project_supervisor(project_id));
create policy evaluations_update on public.inspection_evaluations for update to authenticated
  using (public.is_admin() or public.is_project_supervisor(project_id))
  with check (public.is_admin() or public.is_project_supervisor(project_id));
create policy evaluations_admin_delete on public.inspection_evaluations for delete to authenticated
  using (public.is_admin());

-- inspection_evaluation_items
create policy eval_items_select on public.inspection_evaluation_items for select to authenticated
  using (exists (select 1 from public.inspection_evaluations e where e.id = evaluation_id));
create policy eval_items_write on public.inspection_evaluation_items for all to authenticated
  using (exists (select 1 from public.inspection_evaluations e
                 join public.inspections i on i.id = e.inspection_id
                 where e.id = evaluation_id
                   and (public.is_admin() or (public.is_project_supervisor(e.project_id) and i.is_open))))
  with check (exists (select 1 from public.inspection_evaluations e
                 join public.inspections i on i.id = e.inspection_id
                 where e.id = evaluation_id
                   and (public.is_admin() or (public.is_project_supervisor(e.project_id) and i.is_open))));

-- reviewer_assignments
create policy reviewer_assignments_select on public.reviewer_assignments for select to authenticated
  using (public.is_admin() or reviewer_id = auth.uid() or public.is_project_student(project_id) or public.is_project_supervisor(project_id));
create policy reviewer_assignments_admin on public.reviewer_assignments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- reviewer_reviews
create policy reviewer_reviews_select on public.reviewer_reviews for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.reviewer_assignments ra where ra.id = assignment_id and ra.reviewer_id = auth.uid())
    or (status = 'submitted' and exists (
          select 1 from public.reviewer_assignments ra where ra.id = assignment_id
          and (public.is_project_student(ra.project_id) or public.is_project_supervisor(ra.project_id))))
  );
create policy reviewer_reviews_insert on public.reviewer_reviews for insert to authenticated
  with check (exists (select 1 from public.reviewer_assignments ra where ra.id = assignment_id and ra.reviewer_id = auth.uid()));
create policy reviewer_reviews_update on public.reviewer_reviews for update to authenticated
  using (exists (select 1 from public.reviewer_assignments ra where ra.id = assignment_id and ra.reviewer_id = auth.uid()))
  with check (exists (select 1 from public.reviewer_assignments ra where ra.id = assignment_id and ra.reviewer_id = auth.uid()));
create policy reviewer_reviews_admin on public.reviewer_reviews for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- component_scores
create policy component_scores_select on public.component_scores for select to authenticated
  using (public.can_view_project(project_id));
create policy component_scores_admin on public.component_scores for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 8. Эрх (grant)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.thesis_score_summary to authenticated;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.decide_topic(uuid, public.topic_decision, text) to authenticated;
grant execute on function public.save_inspection_evaluation(uuid, uuid, text, public.record_status, jsonb) to authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_project_student(uuid) to authenticated;
grant execute on function public.is_project_supervisor(uuid) to authenticated;
grant execute on function public.is_project_reviewer(uuid) to authenticated;
grant execute on function public.can_view_project(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Анхны тохиргоо: тэнхимийн хүснэгтийн дагуу (Системийн хөгжүүлэлт төрөл)
-- ---------------------------------------------------------------------
with i as (
  insert into public.inspections (name, description, sort_order, start_date, due_date, is_open) values
    ('I үзлэг',  'Судалгааны объектыг тодорхойлж, системийн урьдчилсан судалгаа, ТЭЗҮ үндэслэл, байгууллагын шинжилгээ хийсэн байдал', 1, null, null, true),
    ('II үзлэг', 'Мэдээллийн системийн шинжилгээ хийж, системийг хөгжүүлэх төслийн баримт бичиг боловсруулсан байдал', 2, null, null, true),
    ('III үзлэг','Системийн зохиомж, програм хангамжийн архитектур ба прототип, кодчилол', 3, null, null, true)
  returning id, sort_order
)
insert into public.inspection_criteria (inspection_id, name, max_score, sort_order)
select i.id, c.name, c.max_score, c.ord
from i
join (values
  (1, 'Төслийн хамрах хүрээ ба асуудлын шинжилгээ', 2.5, 1),
  (1, 'Байгууллагын шинжилгээ', 2.5, 2),
  (1, 'Хэрэгжих боломжийн судалгаа', 2.5, 3),
  (1, 'Ижил төстэй системийн судалгаа', 2.5, 4),
  (2, 'Системийн шинжилгээ', 2.5, 1),
  (2, 'Use Case, Context диаграм ба функциональ шаардлага', 2.5, 2),
  (2, 'Функциональ бус шаардлага', 2.5, 3),
  (2, 'Бичиг баримт боловсруулалт', 2.5, 4),
  (3, 'Өгөгдлийн сангийн загвар', 2.5, 1),
  (3, 'UX/UI ба heuristic үнэлгээ', 2.5, 2),
  (3, 'Прототип (үндсэн үйл ажиллагаа бүрэн ажиллагаатай)', 2.5, 3),
  (3, 'Системийн зохиомжийн шинжилгээ', 2.5, 4)
) as c(sort_order, name, max_score, ord) on c.sort_order = i.sort_order;

insert into public.score_components (name, max_score, source, sort_order) values
  ('Урьдчилсан хамгаалалт', 30, 'manual', 1),
  ('Жинхэнэ хамгаалалт', 30, 'manual', 2),
  ('Шүүмжийн үнэлгээ', 10, 'review', 3);
