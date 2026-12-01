-- =====================================================================
-- ДТЯУС — Дипломын төслийн явцын удирдлагын систем
-- PostgreSQL 16 schema v1 (React + Node/Express + PostgreSQL)
--
-- API (Express) нь транзакц бүрийн эхэнд хэрэглэгчийг тодорхойлно:
--   select set_config('app.user_id', '<id>', true), set_config('app.role', '<role>', true);
-- Trigger-ууд эдгээрийг аудит болон хаагдсан үзлэгийн түгжээнд ашиглана.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Төрлүүд
-- ---------------------------------------------------------------------
create type user_role       as enum ('student', 'advisor', 'head', 'reviewer', 'secretary');
create type topic_status    as enum ('open', 'taken', 'closed');
create type project_status  as enum ('draft', 'submitted', 'revision_requested', 'rejected', 'approved');
create type decision_type   as enum ('approved', 'revision_requested', 'rejected');
create type milestone_code  as enum ('insp1', 'insp2', 'insp3', 'pre_defense', 'final_defense', 'review');
create type record_status   as enum ('draft', 'submitted');
create type committee_role  as enum ('chair', 'member', 'secretary');

-- ---------------------------------------------------------------------
-- 2. Туслах функцууд
-- ---------------------------------------------------------------------
create function app_user_id() returns bigint language sql stable as
  $$ select nullif(current_setting('app.user_id', true), '')::bigint $$;

create function app_role() returns text language sql stable as
  $$ select nullif(current_setting('app.role', true), '') $$;

create function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. Хэрэглэгч, хичээлийн жил, лавлах
-- ---------------------------------------------------------------------
create table users (
  id            bigint generated always as identity primary key,
  email         text        not null,
  password_hash text        not null,
  full_name     text        not null,
  role          user_role   not null,
  student_code  text,
  phone         text,
  position      text,          -- албан тушаал, эрдмийн зэрэг
  organization  text,          -- гадны шүүмжлэгч / комиссын гишүүний байгууллага
  is_active     boolean     not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint users_full_name_chk    check (length(btrim(full_name)) >= 2),
  constraint users_student_code_chk check (role <> 'student' or student_code is not null)
);
create unique index users_email_uk        on users (lower(email));
create unique index users_student_code_uk on users (upper(student_code)) where student_code is not null;

create table academic_years (
  id         bigint generated always as identity primary key,
  name       text     not null,                 -- '2025-2026'
  semester   smallint not null,                 -- 1 = намар, 2 = хавар
  start_date date     not null,
  end_date   date     not null,
  is_active  boolean  not null default false,
  created_at timestamptz not null default now(),
  constraint academic_years_uk        unique (name, semester),
  constraint academic_years_sem_chk   check (semester in (1, 2)),
  constraint academic_years_dates_chk check (start_date < end_date)
);
create unique index academic_years_one_active on academic_years (is_active) where is_active;

create table thesis_types (
  code        text     primary key,
  name        text     not null unique,
  min_members smallint not null default 1,
  max_members smallint not null,
  constraint thesis_types_members_chk check (min_members >= 1 and max_members >= min_members and max_members <= 3)
);

insert into thesis_types (code, name, min_members, max_members) values
  ('development',     'Бүтээгдэхүүн хөгжүүлэлт',         1, 3),
  ('analysis_design', 'Системийн шинжилгээ ба зохиомж',  1, 1),
  ('research',        'Судалгааны ажил',                 1, 1),
  ('innovation',      'Инновацийн судалгаа',             1, 2);

-- ---------------------------------------------------------------------
-- 4. Сэдэв, төсөл, гишүүд, шийдвэр
-- ---------------------------------------------------------------------
create table topics (
  id               bigint generated always as identity primary key,
  academic_year_id bigint       not null references academic_years (id),
  thesis_type      text         not null references thesis_types (code),
  title            text         not null,
  title_en         text,
  problem          text         not null default '',
  objective        text         not null default '',
  expected_result  text         not null default '',
  organization     text,
  proposed_by      bigint       not null references users (id),
  status           topic_status not null default 'open',
  created_at       timestamptz  not null default now(),
  updated_at       timestamptz  not null default now(),
  constraint topics_id_year_uk unique (id, academic_year_id),
  constraint topics_title_len check (length(btrim(title)) >= 5)
);
create index topics_year_status_idx on topics (academic_year_id, status);

create table projects (
  id               bigint generated always as identity primary key,
  topic_id         bigint         not null unique,
  academic_year_id bigint         not null,
  advisor_id       bigint         references users (id),
  status           project_status not null default 'draft',
  decision_comment text,
  submitted_at     timestamptz,
  decided_at       timestamptz,
  decided_by       bigint         references users (id),
  created_at       timestamptz    not null default now(),
  updated_at       timestamptz    not null default now(),
  constraint projects_id_year_uk unique (id, academic_year_id),
  constraint projects_topic_fk   foreign key (topic_id, academic_year_id) references topics (id, academic_year_id),
  constraint projects_advisor_chk check (advisor_id is null or status = 'approved')
);
create index projects_advisor_idx on projects (advisor_id);
create index projects_status_idx  on projects (academic_year_id, status);

create table project_members (
  project_id       bigint  not null,
  academic_year_id bigint  not null,
  student_id       bigint  not null references users (id),
  is_leader        boolean not null default false,
  joined_at        timestamptz not null default now(),
  primary key (project_id, student_id),
  constraint project_members_project_fk foreign key (project_id, academic_year_id)
    references projects (id, academic_year_id) on delete cascade,
  constraint project_members_one_per_year unique (student_id, academic_year_id)
);
create unique index project_members_one_leader on project_members (project_id) where is_leader;

create table topic_decisions (
  id         bigint generated always as identity primary key,
  project_id bigint        not null references projects (id) on delete cascade,
  decision   decision_type not null,
  comment    text,
  decided_by bigint        not null references users (id),
  created_at timestamptz   not null default now(),
  constraint topic_decisions_comment_chk check (decision = 'approved' or length(btrim(coalesce(comment, ''))) > 0)
);
create index topic_decisions_project_idx on topic_decisions (project_id);

-- ---------------------------------------------------------------------
-- 5. Milestone, шалгуур, рубрик, комисс, хуваарь
-- ---------------------------------------------------------------------
create table milestones (
  id               bigint generated always as identity primary key,
  academic_year_id bigint         not null references academic_years (id),
  code             milestone_code not null,
  name             text           not null,
  sort_order       smallint       not null,
  max_score        numeric(5, 2)  not null,
  start_date       date,
  due_date         date,
  room             text,
  is_open          boolean        not null default true,
  created_at       timestamptz    not null default now(),
  updated_at       timestamptz    not null default now(),
  constraint milestones_uk        unique (academic_year_id, code),
  constraint milestones_max_chk   check (max_score > 0 and max_score <= 100),
  constraint milestones_dates_chk check (start_date is null or due_date is null or start_date <= due_date)
);

create table criteria (
  id           bigint generated always as identity primary key,
  milestone_id bigint        not null references milestones (id) on delete cascade,
  thesis_type  text          not null references thesis_types (code),
  name         text          not null,
  max_score    numeric(5, 2) not null default 10,
  sort_order   smallint      not null,
  constraint criteria_uk      unique (milestone_id, thesis_type, sort_order),
  constraint criteria_max_chk check (max_score > 0)
);

create table rubric_levels (
  id           bigint generated always as identity primary key,
  criterion_id bigint        not null references criteria (id) on delete cascade,
  label        text          not null,          -- 'Маш сайн', 'Сайн', 'Дунд', 'Хангалтгүй'
  min_score    numeric(5, 2) not null,
  max_score    numeric(5, 2) not null,
  description  text          not null default '',
  constraint rubric_levels_uk        unique (criterion_id, label),
  constraint rubric_levels_range_chk check (min_score >= 0 and min_score <= max_score)
);

create table committee_members (
  milestone_id bigint         not null references milestones (id) on delete cascade,
  user_id      bigint         not null references users (id),
  role         committee_role not null default 'member',
  primary key (milestone_id, user_id)
);

create table schedule_slots (
  id           bigint generated always as identity primary key,
  milestone_id bigint      not null references milestones (id) on delete cascade,
  project_id   bigint      not null references projects (id) on delete cascade,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  room         text,
  constraint schedule_slots_uk       unique (milestone_id, project_id),
  constraint schedule_slots_time_chk check (starts_at < ends_at)
);

-- ---------------------------------------------------------------------
-- 6. Материал, үнэлгээ, шүүмж, протокол, аудит
-- ---------------------------------------------------------------------
create table submissions (
  id           bigint generated always as identity primary key,
  project_id   bigint      not null references projects (id) on delete cascade,
  milestone_id bigint      not null references milestones (id),
  uploaded_by  bigint      not null references users (id),
  file_name    text        not null,
  storage_key  text        not null unique,
  mime_type    text        not null,
  size_bytes   integer     not null,
  version      smallint    not null default 1,
  note         text,
  created_at   timestamptz not null default now(),
  constraint submissions_version_uk unique (project_id, milestone_id, version),
  constraint submissions_size_chk   check (size_bytes > 0 and size_bytes <= 20971520),
  constraint submissions_mime_chk   check (mime_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'))
);

create table evaluations (
  id           bigint generated always as identity primary key,
  project_id   bigint        not null references projects (id) on delete cascade,
  milestone_id bigint        not null references milestones (id) on delete cascade,
  evaluator_id bigint        not null references users (id),
  status       record_status not null default 'draft',
  feedback     text          not null default '',
  submitted_at timestamptz,
  created_at   timestamptz   not null default now(),
  updated_at   timestamptz   not null default now(),
  constraint evaluations_uk unique (project_id, milestone_id, evaluator_id)
);
create index evaluations_milestone_idx on evaluations (milestone_id);

create table evaluation_scores (
  evaluation_id bigint        not null references evaluations (id) on delete cascade,
  criterion_id  bigint        not null references criteria (id),
  score         numeric(5, 2) not null,
  comment       text          not null default '',
  primary key (evaluation_id, criterion_id),
  constraint evaluation_scores_nonneg check (score >= 0)
);

create table reviews (
  id            bigint generated always as identity primary key,
  project_id    bigint        not null unique references projects (id) on delete cascade,
  reviewer_id   bigint        not null references users (id),
  assigned_by   bigint        references users (id),
  due_date      date,
  significance  text          not null default '',
  analysis      text          not null default '',
  weaknesses    text          not null default '',
  conclusion    text          not null default '',
  score_percent numeric(5, 2),
  status        record_status not null default 'draft',
  submitted_at  timestamptz,
  created_at    timestamptz   not null default now(),
  updated_at    timestamptz   not null default now(),
  constraint reviews_percent_chk check (score_percent is null or score_percent between 0 and 100),
  constraint reviews_submit_chk  check (status = 'draft' or (score_percent is not null and length(btrim(conclusion)) > 0))
);
create index reviews_reviewer_idx on reviews (reviewer_id);

create table protocol_notes (
  id           bigint generated always as identity primary key,
  project_id   bigint      not null references projects (id) on delete cascade,
  milestone_id bigint      not null references milestones (id) on delete cascade,
  author_id    bigint      not null references users (id),
  note         text        not null,
  created_at   timestamptz not null default now()
);

create table audit_log (
  id         bigint generated always as identity primary key,
  actor_id   bigint      references users (id),
  table_name text        not null,
  row_key    text        not null,
  action     text        not null,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now(),
  constraint audit_log_action_chk check (action in ('INSERT', 'UPDATE', 'DELETE'))
);
create index audit_log_row_idx on audit_log (table_name, row_key);

-- ---------------------------------------------------------------------
-- 7. Trigger: бизнес дүрэм
-- ---------------------------------------------------------------------
create function trg_projects_guard() returns trigger language plpgsql as $$
begin
  if new.advisor_id is not null and (tg_op = 'INSERT' or new.advisor_id is distinct from old.advisor_id) then
    if not exists (select 1 from users where id = new.advisor_id and role in ('advisor', 'head') and is_active) then
      raise exception 'Удирдагчаар зөвхөн идэвхтэй багшийг оноох боломжтой' using errcode = '23514';
    end if;
  end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger projects_guard before insert or update on projects
  for each row execute function trg_projects_guard();

create function trg_project_members_guard() returns trigger language plpgsql as $$
declare
  v_max smallint;
  v_cnt int;
begin
  if not exists (select 1 from users where id = new.student_id and role = 'student') then
    raise exception 'Зөвхөн оюутан төслийн гишүүн байна' using errcode = '23514';
  end if;
  select tt.max_members into v_max
    from projects p join topics t on t.id = p.topic_id join thesis_types tt on tt.code = t.thesis_type
   where p.id = new.project_id;
  select count(*) into v_cnt from project_members where project_id = new.project_id and student_id <> new.student_id;
  if v_cnt + 1 > v_max then
    raise exception 'Энэ төрлийн төсөлд хамгийн ихдээ % гишүүн байна', v_max using errcode = '23514';
  end if;
  return new;
end $$;
create trigger project_members_guard before insert or update on project_members
  for each row execute function trg_project_members_guard();

create function trg_submissions_guard() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from project_members where project_id = new.project_id and student_id = new.uploaded_by) then
    raise exception 'Зөвхөн төслийн гишүүн материал оруулна' using errcode = '42501';
  end if;
  if not exists (
    select 1 from milestones m join projects p on p.academic_year_id = m.academic_year_id
     where m.id = new.milestone_id and p.id = new.project_id and m.is_open) then
    raise exception 'Энэ үзлэгт материал оруулах хугацаа хаагдсан' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger submissions_guard before insert on submissions
  for each row execute function trg_submissions_guard();

create function trg_evaluations_guard() returns trigger language plpgsql as $$
declare
  v_missing int;
begin
  if (select code from milestones where id = new.milestone_id) = 'review' then
    raise exception 'Шүүмжийг reviews хүснэгтэд бүртгэнэ' using errcode = '23514';
  end if;
  if not exists (select 1 from projects where id = new.project_id and status = 'approved') then
    raise exception 'Батлагдаагүй төсөлд үнэлгээ өгөхгүй' using errcode = '23514';
  end if;
  if not exists (select 1 from committee_members where milestone_id = new.milestone_id and user_id = new.evaluator_id)
     and not exists (select 1 from projects where id = new.project_id and advisor_id = new.evaluator_id) then
    raise exception 'Үнэлэгч энэ үзлэгийн комисст ороогүй байна' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status = 'submitted' and new.status = 'draft' and coalesce(app_role(), '') <> 'secretary' then
    raise exception 'Илгээсэн үнэлгээг ноорог болгох эрхгүй' using errcode = '42501';
  end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status = 'draft') then
    select count(*) into v_missing
      from criteria c
      join topics t on t.thesis_type = c.thesis_type
      join projects p on p.topic_id = t.id
     where p.id = new.project_id and c.milestone_id = new.milestone_id
       and not exists (select 1 from evaluation_scores s where s.evaluation_id = new.id and s.criterion_id = c.id);
    if v_missing > 0 then
      raise exception 'Илгээхийн өмнө бүх шалгуурт оноо өгнө үү (% дутуу)', v_missing using errcode = '23514';
    end if;
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger evaluations_guard before insert or update on evaluations
  for each row execute function trg_evaluations_guard();

create function trg_evaluation_scores_guard() returns trigger language plpgsql as $$
declare
  v_max       numeric;
  v_crit_ms   bigint;
  v_crit_type text;
  v_eval_ms   bigint;
  v_proj_type text;
  v_open      boolean;
begin
  select c.max_score, c.milestone_id, c.thesis_type into v_max, v_crit_ms, v_crit_type
    from criteria c where c.id = new.criterion_id;
  select e.milestone_id, t.thesis_type, m.is_open into v_eval_ms, v_proj_type, v_open
    from evaluations e
    join projects p on p.id = e.project_id
    join topics t on t.id = p.topic_id
    join milestones m on m.id = e.milestone_id
   where e.id = new.evaluation_id;
  if v_crit_ms <> v_eval_ms or v_crit_type <> v_proj_type then
    raise exception 'Шалгуур энэ үнэлгээнд хамаарахгүй' using errcode = '23514';
  end if;
  if new.score > v_max then
    raise exception 'Оноо шалгуурын дээд оноо (%)-оос хэтэрсэн', v_max using errcode = '23514';
  end if;
  if not v_open and coalesce(app_role(), '') <> 'secretary' then
    raise exception 'Үзлэг хаагдсан тул оноо өөрчлөх боломжгүй' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger evaluation_scores_guard before insert or update on evaluation_scores
  for each row execute function trg_evaluation_scores_guard();

create function trg_reviews_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status = 'submitted' and coalesce(app_role(), '') <> 'secretary' then
    raise exception 'Илгээсэн шүүмжийг засах боломжгүй' using errcode = '42501';
  end if;
  if not exists (select 1 from users where id = new.reviewer_id and role in ('reviewer', 'advisor', 'head') and is_active) then
    raise exception 'Шүүмжлэгчээр зөвхөн багш эсвэл шүүмжлэгч эрхтэй хэрэглэгчийг оноох боломжтой' using errcode = '23514';
  end if;
  if exists (select 1 from projects where id = new.project_id and advisor_id = new.reviewer_id) then
    raise exception 'Удирдагч өөрийн оюутны шүүмжлэгч байж болохгүй' using errcode = '23514';
  end if;
  if not exists (select 1 from projects where id = new.project_id and status = 'approved') then
    raise exception 'Батлагдаагүй төсөлд шүүмжлэгч оноохгүй' using errcode = '23514';
  end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status = 'draft') then
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger reviews_guard before insert or update on reviews
  for each row execute function trg_reviews_guard();

-- Сэдвийн шийдвэр: түүх хадгалж, төсөл ба сэдвийн төлөвийг нэг транзакцаар шинэчилнэ
create function decide_project(p_project bigint, p_decision decision_type, p_comment text, p_actor bigint)
returns projects language plpgsql as $$
declare
  v_row projects;
begin
  select * into v_row from projects where id = p_project for update;
  if not found then
    raise exception 'Төсөл олдсонгүй' using errcode = 'P0002';
  end if;
  if v_row.status <> 'submitted' then
    raise exception 'Зөвхөн хянуулахаар илгээсэн төсөлд шийдвэр гаргана' using errcode = '23514';
  end if;
  insert into topic_decisions (project_id, decision, comment, decided_by)
  values (p_project, p_decision, nullif(btrim(p_comment), ''), p_actor);
  update projects
     set status = p_decision::text::project_status,
         decision_comment = nullif(btrim(p_comment), ''),
         decided_at = now(),
         decided_by = p_actor
   where id = p_project
  returning * into v_row;
  if p_decision = 'approved' then
    update topics set status = 'taken' where id = v_row.topic_id;
  end if;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- 8. updated_at ба аудит
-- ---------------------------------------------------------------------
create trigger users_updated_at       before update on users       for each row execute function set_updated_at();
create trigger topics_updated_at      before update on topics      for each row execute function set_updated_at();
create trigger projects_updated_at    before update on projects    for each row execute function set_updated_at();
create trigger milestones_updated_at  before update on milestones  for each row execute function set_updated_at();
create trigger evaluations_updated_at before update on evaluations for each row execute function set_updated_at();
create trigger reviews_updated_at     before update on reviews     for each row execute function set_updated_at();

create function trg_audit() returns trigger language plpgsql as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into audit_log (actor_id, table_name, row_key, action, old_data, new_data)
  values (
    app_user_id(),
    tg_table_name,
    coalesce(v_row ->> 'id', concat_ws(':', v_row ->> 'evaluation_id', v_row ->> 'criterion_id')),
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) - 'password_hash' end,
    case when tg_op <> 'DELETE' then to_jsonb(new) - 'password_hash' end
  );
  return null;
end $$;

create trigger users_audit             after update of role, is_active on users  for each row execute function trg_audit();
create trigger projects_audit          after insert or update or delete on projects          for each row execute function trg_audit();
create trigger evaluations_audit       after insert or update or delete on evaluations       for each row execute function trg_audit();
create trigger evaluation_scores_audit after insert or update or delete on evaluation_scores for each row execute function trg_audit();
create trigger reviews_audit           after insert or update or delete on reviews           for each row execute function trg_audit();

-- ---------------------------------------------------------------------
-- 9. Онооны view
-- ---------------------------------------------------------------------
-- Үнэлэгч бүрийн илгээсэн нийлбэр ба тухайн төрлийн шалгууруудын дээд нийлбэр
create view v_evaluator_totals as
select e.id           as evaluation_id,
       e.project_id,
       e.milestone_id,
       e.evaluator_id,
       sum(s.score)   as total,
       (select sum(c.max_score)
          from criteria c
          join topics t on t.thesis_type = c.thesis_type
          join projects p on p.topic_id = t.id
         where p.id = e.project_id and c.milestone_id = e.milestone_id) as max_total
  from evaluations e
  join evaluation_scores s on s.evaluation_id = e.id
 where e.status = 'submitted'
 group by e.id;

-- Төсөл × milestone: үнэлэгчдийн хувийн дундажийг milestone-ийн дээд оноонд шилжүүлнэ.
-- Шүүмжийн milestone: шүүмжлэгчийн хувь × дээд оноо.
create view v_milestone_scores as
select p.id   as project_id,
       m.id   as milestone_id,
       m.code,
       m.name,
       m.sort_order,
       m.max_score,
       case when m.code = 'review' then
              (select round(r.score_percent / 100 * m.max_score, 2)
                 from reviews r where r.project_id = p.id and r.status = 'submitted')
            else
              (select round(avg(et.total / et.max_total) * m.max_score, 2)
                 from v_evaluator_totals et where et.project_id = p.id and et.milestone_id = m.id)
       end    as points,
       case when m.code = 'review' then
              (select count(*) from reviews r where r.project_id = p.id and r.status = 'submitted')
            else
              (select count(*) from v_evaluator_totals et where et.project_id = p.id and et.milestone_id = m.id)
       end::int as evaluator_count
  from projects p
  join milestones m on m.academic_year_id = p.academic_year_id;

create view v_project_totals as
select project_id,
       coalesce(sum(points), 0)::numeric(6, 2)        as total_points,
       sum(max_score)::numeric(6, 2)                  as max_points,
       count(*) filter (where points is null)::int    as missing_count
  from v_milestone_scores
 group by project_id;

-- Хичээлийн жилийн онооны бүтэц 100 байгаа эсэхийг шалгах
create view v_year_score_structure as
select academic_year_id, sum(max_score)::numeric(6, 2) as total_max, count(*)::int as milestone_count
  from milestones
 group by academic_year_id;
