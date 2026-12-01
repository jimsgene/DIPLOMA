-- =====================================================================
-- Migration 002 — Teams / Excel / Forms-ийг орлох урсгал
--   * Төгсөгчийн бүртгэл (Google Forms-ийн оронд)
--   * Багш нарын сэдэв боловсруулах, хэлэлцүүлэг (proposed → open)
--   * Үзлэг бүрийн даалгаврын заавар, шалгуурын тайлбар (AI шалгалтын суурь)
--   * Илгээсэн материалын AI нийцлийн шалгалт
--   * Материал дээрх feedback (сэтгэгдэл), мэдэгдэл
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Сэдэв: багш нар дотроо хэлэлцэх төлөв, Excel-ийн «санал болгож буй чиглэл» багана
-- ---------------------------------------------------------------------
alter type topic_status add value if not exists 'proposed' before 'open';

alter table topics add column direction    text not null default '';
alter table topics add column published_at timestamptz;

create table topic_comments (
  id         bigint generated always as identity primary key,
  topic_id   bigint      not null references topics (id) on delete cascade,
  author_id  bigint      not null references users (id),
  body       text        not null,
  created_at timestamptz not null default now(),
  constraint topic_comments_body_chk check (length(btrim(body)) between 1 and 4000)
);
create index topic_comments_topic_idx on topic_comments (topic_id, created_at);

-- ---------------------------------------------------------------------
-- 2. Төгсөгчийн бүртгэл
-- ---------------------------------------------------------------------
alter table academic_years add column registration_open boolean not null default true;

create table registrations (
  id                   bigint generated always as identity primary key,
  academic_year_id     bigint      not null references academic_years (id),
  student_id           bigint      not null references users (id),
  phone                text        not null,
  thesis_type          text        references thesis_types (code),
  organization         text        not null default '',   -- дадлага хийсэн / судлах байгууллага
  interests            text        not null default '',   -- сонирхож буй чиглэл
  skills               text        not null default '',   -- эзэмшсэн технологи, ур чадвар
  team_note            text        not null default '',   -- хамт хийх оюутнуудын код
  preferred_advisor_id bigint      references users (id),
  status               text        not null default 'submitted',
  staff_note           text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint registrations_uk         unique (academic_year_id, student_id),
  constraint registrations_status_chk check (status in ('submitted', 'confirmed', 'returned')),
  constraint registrations_phone_chk  check (length(btrim(phone)) >= 6)
);
create trigger registrations_updated_at before update on registrations for each row execute function set_updated_at();

create function trg_registrations_guard() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from users where id = new.student_id and role = 'student') then
    raise exception 'Зөвхөн оюутан бүртгүүлнэ' using errcode = '23514';
  end if;
  if new.preferred_advisor_id is not null
     and not exists (select 1 from users where id = new.preferred_advisor_id and role in ('advisor', 'head') and is_active) then
    raise exception 'Сонгосон удирдагч багш олдсонгүй' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger registrations_guard before insert or update on registrations
  for each row execute function trg_registrations_guard();

-- ---------------------------------------------------------------------
-- 3. Даалгаврын заавар ба шалгуурын тайлбар
-- ---------------------------------------------------------------------
alter table milestones add column instructions text not null default '';
alter table criteria   add column description  text not null default '';

-- ---------------------------------------------------------------------
-- 4. AI нийцлийн шалгалт (илгээмж бүрт нэг, дахин ажиллуулахад шинэчилнэ)
-- ---------------------------------------------------------------------
create table ai_checks (
  id              bigint generated always as identity primary key,
  submission_id   bigint        not null unique references submissions (id) on delete cascade,
  status          text          not null default 'pending',
  engine          text          not null,              -- 'claude' | 'heuristic'
  model           text,
  overall_percent numeric(5, 2),
  summary         text          not null default '',
  items           jsonb         not null default '[]', -- [{criterion_id, name, percent, verdict, evidence, suggestion}]
  error           text,
  created_at      timestamptz   not null default now(),
  completed_at    timestamptz,
  constraint ai_checks_status_chk  check (status in ('pending', 'running', 'done', 'failed')),
  constraint ai_checks_engine_chk  check (engine in ('claude', 'heuristic')),
  constraint ai_checks_percent_chk check (overall_percent is null or overall_percent between 0 and 100)
);

-- ---------------------------------------------------------------------
-- 5. Материал дээрх feedback (Teams-ийн сэтгэгдэл шиг)
-- ---------------------------------------------------------------------
create table submission_comments (
  id            bigint generated always as identity primary key,
  submission_id bigint      not null references submissions (id) on delete cascade,
  author_id     bigint      not null references users (id),
  body          text        not null,
  page          smallint,
  created_at    timestamptz not null default now(),
  constraint submission_comments_body_chk check (length(btrim(body)) between 1 and 4000),
  constraint submission_comments_page_chk check (page is null or page > 0)
);
create index submission_comments_sub_idx on submission_comments (submission_id, created_at);

-- ---------------------------------------------------------------------
-- 6. Мэдэгдэл
-- ---------------------------------------------------------------------
create table notifications (
  id         bigint generated always as identity primary key,
  user_id    bigint      not null references users (id) on delete cascade,
  kind       text        not null,
  title      text        not null,
  body       text        not null default '',
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- 7. Төсөл харах эрх (API-ийн бүх жагсаалт, дэлгэрэнгүйд ашиглана)
-- ---------------------------------------------------------------------
create function can_view_project(p_project bigint, p_user bigint, p_role text) returns boolean
language sql stable as $$
  select p_role in ('head', 'secretary')
      or exists (select 1 from projects p where p.id = p_project and p.advisor_id = p_user)
      or exists (select 1 from project_members m where m.project_id = p_project and m.student_id = p_user)
      or exists (select 1 from reviews r where r.project_id = p_project and r.reviewer_id = p_user)
      or exists (select 1 from projects p join topics t on t.id = p.topic_id
                  where p.id = p_project and t.proposed_by = p_user)
      or exists (select 1 from projects p
                   join milestones ms on ms.academic_year_id = p.academic_year_id
                   join committee_members c on c.milestone_id = ms.id
                  where p.id = p_project and p.status = 'approved' and c.user_id = p_user)
$$;

-- Шинэ хүснэгтүүдийн аудит (дүн, шалгалтын түүх Excel-ийн оронд хадгалагдана)
create trigger registrations_audit after insert or update or delete on registrations for each row execute function trg_audit();
create trigger submissions_audit   after insert or delete on submissions             for each row execute function trg_audit();
