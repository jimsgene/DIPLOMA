-- =====================================================================
-- Migration 006 — Тэнхимийн бодит процесст нийцүүлэх (As-Is BPMN, нарийн бичгийн даргын ажлын дараалал)
--   * Төгсөлт бүрт (өвлийн / хаврын) эрхлэгч нэг багшийг нарийн бичгээр томилно
--   * Шүүмжийг төсөл бүрт удирдагч эсвэл томилсон шүүмжлэгч бичнэ (тэнхим сонгоно)
--   * Гадны комиссын гишүүний оноог нарийн бичиг оруулна (системд бүртгэлгүй)
--   * Ажлын төлөвлөгөө, удирдагчийн тодорхойлолт, урьдчилсан хамгаалалтын шийдвэр, хавтас хувь
--   * Дүнг нарийн бичиг тулгаж, эрхлэгч батална
--   * Хугацааны сануулга, илгээмжийн хэш (AI-г дахин ажиллуулахгүй), хурдан/гүнзгий AI шалгалт
-- =====================================================================

-- 1. Төгсөлтийн нарийн бичиг, дүнгийн төлөв
alter table academic_years add column secretary_id       bigint references users (id);
alter table academic_years add column review_days_before smallint not null default 3;
alter table academic_years add column grades_status      text not null default 'open';
alter table academic_years add column grades_checked_at  timestamptz;
alter table academic_years add column grades_checked_by  bigint references users (id);
alter table academic_years add column grades_approved_at timestamptz;
alter table academic_years add column grades_approved_by bigint references users (id);
alter table academic_years add constraint academic_years_grades_chk check (grades_status in ('open', 'checked', 'approved'));
alter table academic_years add constraint academic_years_review_days_chk check (review_days_before between 0 and 30);

create function trg_academic_years_secretary() returns trigger language plpgsql as $$
begin
  if new.secretary_id is not null
     and not exists (select 1 from users where id = new.secretary_id and role in ('advisor', 'head') and is_active) then
    raise exception 'Нарийн бичгээр зөвхөн идэвхтэй багшийг томилно' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger academic_years_secretary before insert or update of secretary_id on academic_years
  for each row execute function trg_academic_years_secretary();

-- 2. Төслийн процессын талбарууд
alter table projects add column pre_defense_result   text;
alter table projects add column pre_defense_note     text;
alter table projects add column pre_defense_decided_at timestamptz;
alter table projects add column hardcopy_received_at timestamptz;
alter table projects add column hardcopy_note        text;
alter table projects add column advisor_reference    text not null default '';
alter table projects add column advisor_reference_at timestamptz;
alter table projects add constraint projects_pre_defense_chk check (pre_defense_result is null or pre_defense_result in ('passed', 'failed'));

-- 3. Ажлын төлөвлөгөө (оюутан оруулна, удирдагч батална)
create table project_plans (
  project_id      bigint primary key references projects (id) on delete cascade,
  items           jsonb       not null default '[]',
  status          text        not null default 'draft',
  advisor_comment text,
  submitted_at    timestamptz,
  decided_at      timestamptz,
  updated_at      timestamptz not null default now(),
  constraint project_plans_status_chk check (status in ('draft', 'submitted', 'approved', 'returned'))
);
create trigger project_plans_updated_at before update on project_plans for each row execute function set_updated_at();

-- 4. Шүүмж: тэнхим зөвшөөрвөл удирдагч өөрөө бичиж болно
alter table reviews add column by_advisor boolean not null default false;

create or replace function trg_reviews_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status = 'submitted' and coalesce(app_role(), '') <> 'secretary' then
    raise exception 'Илгээсэн шүүмжийг засах боломжгүй' using errcode = '42501';
  end if;
  if not exists (select 1 from users where id = new.reviewer_id and role in ('reviewer', 'advisor', 'head') and is_active) then
    raise exception 'Шүүмжлэгчээр зөвхөн багш эсвэл шүүмжлэгч эрхтэй хэрэглэгчийг оноох боломжтой' using errcode = '23514';
  end if;
  if new.by_advisor then
    if not exists (select 1 from projects where id = new.project_id and advisor_id = new.reviewer_id) then
      raise exception 'Удирдагчийн шүүмж бол шүүмжлэгч нь төслийн удирдагч байна' using errcode = '23514';
    end if;
  elsif exists (select 1 from projects where id = new.project_id and advisor_id = new.reviewer_id) then
    raise exception 'Удирдагч өөрөө шүүмж бичих бол «удирдагч бичнэ» гэж сонгоно уу' using errcode = '23514';
  end if;
  if not exists (select 1 from projects where id = new.project_id and status = 'approved') then
    raise exception 'Батлагдаагүй төсөлд шүүмжлэгч оноохгүй' using errcode = '23514';
  end if;
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status = 'draft') then
    new.submitted_at := now();
  end if;
  return new;
end $$;

-- 5. Гадны комиссын гишүүний оноо (нарийн бичиг оруулна)
alter table evaluations add column external_evaluator text;
alter table evaluations drop constraint evaluations_uk;
create unique index evaluations_uk on evaluations (project_id, milestone_id, evaluator_id, coalesce(external_evaluator, ''));
alter table evaluations add constraint evaluations_external_chk check (external_evaluator is null or length(btrim(external_evaluator)) between 2 and 120);

create or replace function trg_evaluations_guard() returns trigger language plpgsql as $$
declare
  v_missing int;
begin
  if (select code from milestones where id = new.milestone_id) = 'review' then
    raise exception 'Шүүмжийг reviews хүснэгтэд бүртгэнэ' using errcode = '23514';
  end if;
  if not exists (select 1 from projects where id = new.project_id and status = 'approved') then
    raise exception 'Батлагдаагүй төсөлд үнэлгээ өгөхгүй' using errcode = '23514';
  end if;
  if (select code from milestones where id = new.milestone_id) = 'final_defense'
     and exists (select 1 from projects where id = new.project_id and pre_defense_result = 'failed') then
    raise exception 'Урьдчилсан хамгаалалтад тэнцээгүй тул төгсөлт хойшилсон' using errcode = '23514';
  end if;
  if new.external_evaluator is not null then
    if coalesce(app_role(), '') <> 'secretary' then
      raise exception 'Гадны гишүүний оноог зөвхөн нарийн бичиг оруулна' using errcode = '42501';
    end if;
  elsif not exists (select 1 from committee_members where milestone_id = new.milestone_id and user_id = new.evaluator_id)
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

-- Жинхэнэ хамгаалалтын материал: тэнцээгүй бол хүлээж авахгүй
create or replace function trg_submissions_guard() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from project_members where project_id = new.project_id and student_id = new.uploaded_by) then
    raise exception 'Зөвхөн төслийн гишүүн материал оруулна' using errcode = '42501';
  end if;
  if not exists (
    select 1 from milestones m join projects p on p.academic_year_id = m.academic_year_id
     where m.id = new.milestone_id and p.id = new.project_id and m.is_open) then
    raise exception 'Энэ үзлэгт материал оруулах хугацаа хаагдсан' using errcode = '42501';
  end if;
  if (select code from milestones where id = new.milestone_id) = 'final_defense'
     and exists (select 1 from projects where id = new.project_id and pre_defense_result = 'failed') then
    raise exception 'Урьдчилсан хамгаалалтад тэнцээгүй тул төгсөлт хойшилсон' using errcode = '23514';
  end if;
  return new;
end $$;

-- 6. Илгээмжийн хэш (ижил файлыг AI-аар дахин шалгахгүй), хурдан ба гүнзгий шалгалт
alter table submissions add column file_hash text;
create index submissions_hash_idx on submissions (file_hash) where file_hash is not null;
alter table ai_checks add column kind text not null default 'quick';
alter table ai_checks drop constraint ai_checks_submission_id_key;
alter table ai_checks add constraint ai_checks_uk unique (submission_id, kind);
alter table ai_checks add constraint ai_checks_kind_chk check (kind in ('quick', 'deep'));
alter table ai_checks add column requested_by bigint references users (id);

-- 7. Хугацааны сануулга нэг л удаа очно
create table reminder_log (
  milestone_id bigint      not null references milestones (id) on delete cascade,
  user_id      bigint      not null references users (id) on delete cascade,
  days_before  smallint    not null,
  sent_at      timestamptz not null default now(),
  primary key (milestone_id, user_id, days_before)
);

-- 8. Хуваарийн давхцал: нэг өрөөнд нэг цагт нэг л төсөл
create index schedule_slots_room_idx on schedule_slots (milestone_id, room, starts_at);

create trigger project_plans_audit after insert or update or delete on project_plans for each row execute function trg_audit();
