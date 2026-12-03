-- =====================================================================
-- Migration 010 — Системийн шаардлага v2 (SRS 2.0)-д нийцүүлэх
--   * A-1, FR-UNE-07: үе шат бүрийн квор q(k); «Дутуу» төлөв нийт дүнд орохгүй; үнэлгээчдийн зөрүү
--   * A-3, FR-TOH-06: үсгэн дүнгийн 12 шатлал, θ, δ, Δmax, ачааллын хязгаар, цагийн тооцооны хувь — улирлын тохиргоонд
--   * FR-TOH-02, AC-04: идэвхжүүлэхэд Σ W = 100
--   * FR-DUN-03: дүнгийн тохируулга Δ (шалтгаантай, Δmax-аас хэтрэхгүй, аудиттай)
--   * FR-UNE-02, RT-12: оноо 0.5-ын алхамтай
--   * NFR-15, AC-20: батлагдсан дүнд хамаарах үнэлгээ, шүүмж, тохируулга засагдахгүй
--   * FR-BEL-01: хуулбарлалтын (Turnitin) шалгалт, ижил төстэй байдлын %
--   * FR-USR-02, NFR-07: нэвтрэх оролдлогын түгжээ өгөгдлийн санд
--   * FR-USR-03: нууц үг сэргээх 30 минутын холбоос
-- =====================================================================

-- 1. Квор (NULL = анхдагч: эцсийн хамгаалалт 3, шүүмж 1, бусад 2 — SRS Т-03)
alter table milestones add column quorum smallint;
alter table milestones add constraint milestones_quorum_chk check (quorum is null or quorum between 1 and 10);

create function milestone_quorum(p_code milestone_code, p_quorum smallint) returns int language sql immutable as $$
  select coalesce(p_quorum, case p_code when 'final_defense' then 3 when 'review' then 1 else 2 end)::int
$$;

-- 2. Улирлын дүнгийн тохиргоо
alter table academic_years add column admit_threshold  numeric(4, 3) not null default 0.600;
alter table academic_years add column divergence_delta numeric(4, 3) not null default 0.300;
alter table academic_years add column adjust_max       numeric(4, 1) not null default 0;
alter table academic_years add column advisor_load_max smallint      not null default 8;
alter table academic_years add column letter_scale     jsonb         not null default
  '[{"min":95,"letter":"A"},{"min":90,"letter":"A-"},{"min":87,"letter":"B+"},{"min":83,"letter":"B"},{"min":80,"letter":"B-"},{"min":77,"letter":"C+"},{"min":73,"letter":"C"},{"min":70,"letter":"C-"},{"min":67,"letter":"D+"},{"min":63,"letter":"D"},{"min":60,"letter":"D-"},{"min":0,"letter":"F"}]';
alter table academic_years add column workload_rates   jsonb         not null default
  '{"topic_discussion":0.9,"inspection":0.8,"pre_defense":1.2,"final_committee":1.5,"review":0.2,"chair":1.0,"secretary":2.0,"advisor":1.0}';
alter table academic_years add constraint academic_years_threshold_chk check (admit_threshold between 0 and 1);
alter table academic_years add constraint academic_years_delta_chk     check (divergence_delta between 0 and 1);
alter table academic_years add constraint academic_years_adjust_chk    check (adjust_max between 0 and 20);
alter table academic_years add constraint academic_years_load_chk      check (advisor_load_max between 1 and 30);

-- Шатлалаас үсэг: min-ээс их буюу тэнцүү хамгийн өндөр шат
create function letter_for(score numeric, scale jsonb) returns text language sql immutable as $$
  select e ->> 'letter'
    from jsonb_array_elements(scale) e
   where score is not null and (e ->> 'min')::numeric <= score
   order by (e ->> 'min')::numeric desc
   limit 1
$$;

-- 3. Идэвхжүүлэхэд жингийн нийлбэр 100
create function trg_year_weights() returns trigger language plpgsql as $$
declare
  v_sum numeric;
  v_n   int;
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    select coalesce(sum(max_score), 0), count(*) into v_sum, v_n from milestones where academic_year_id = new.id;
    if v_n > 0 and v_sum <> 100 then
      raise exception 'Жингийн нийлбэр 100 байх ёстой (одоо %)', trim_scale(v_sum) using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger academic_years_weights before insert or update of is_active on academic_years
  for each row execute function trg_year_weights();

-- 4. Оноо 0.5-ын алхамтай
alter table evaluation_scores add constraint evaluation_scores_step_chk check (score * 2 = floor(score * 2));

-- 5. Дүнгийн тохируулга
create table grade_adjustments (
  id         bigint generated always as identity primary key,
  project_id bigint        not null references projects (id) on delete cascade,
  student_id bigint        not null references users (id),
  delta      numeric(4, 1) not null,
  reason     text          not null,
  created_by bigint        references users (id),
  created_at timestamptz   not null default now(),
  updated_at timestamptz   not null default now(),
  constraint grade_adjustments_uk         unique (project_id, student_id),
  constraint grade_adjustments_delta_chk  check (delta <> 0),
  constraint grade_adjustments_reason_chk check (length(btrim(reason)) >= 5)
);

create function trg_grade_adjustments_guard() returns trigger language plpgsql as $$
declare
  v_max numeric;
begin
  if not exists (select 1 from project_members where project_id = new.project_id and student_id = new.student_id) then
    raise exception 'Оюутан энэ төслийн гишүүн биш' using errcode = '23514';
  end if;
  select y.adjust_max into v_max from projects p join academic_years y on y.id = p.academic_year_id where p.id = new.project_id;
  if v_max = 0 then
    raise exception 'Дүнгийн тохируулга идэвхгүй (тохиргоонд Δmax = 0)' using errcode = '23514';
  end if;
  if abs(new.delta) > v_max then
    raise exception 'Тохируулга ±% онооноос хэтрэхгүй', trim_scale(v_max) using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger grade_adjustments_guard before insert or update on grade_adjustments
  for each row execute function trg_grade_adjustments_guard();
create trigger grade_adjustments_audit after insert or update or delete on grade_adjustments
  for each row execute function trg_audit();

-- 6. Батлагдсан дүн түгжигдэнэ (эрхлэгч «Дахин нээх» хийсний дараа л засна)
create function assert_grades_open(p_project_id bigint) returns void language plpgsql as $$
begin
  if exists (select 1 from projects p join academic_years y on y.id = p.academic_year_id
              where p.id = p_project_id and y.grades_status = 'approved') then
    raise exception 'Дүн батлагдсан тул засах боломжгүй. Эрхлэгч түгжээг тайлна.' using errcode = '42501';
  end if;
end $$;

create function trg_grades_lock() returns trigger language plpgsql as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_project bigint;
begin
  if tg_table_name = 'evaluation_scores' then
    select project_id into v_project from evaluations where id = (v_row ->> 'evaluation_id')::bigint;
  else
    v_project := (v_row ->> 'project_id')::bigint;
  end if;
  if v_project is not null then
    perform assert_grades_open(v_project);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
create trigger evaluations_grades_lock       before insert or update or delete on evaluations       for each row execute function trg_grades_lock();
create trigger evaluation_scores_grades_lock before insert or update or delete on evaluation_scores for each row execute function trg_grades_lock();
create trigger reviews_grades_lock           before insert or update or delete on reviews           for each row execute function trg_grades_lock();
create trigger grade_adjustments_grades_lock before insert or update or delete on grade_adjustments for each row execute function trg_grades_lock();

-- 7. Үе шатны оноо: квор, төлөв, үнэлгээчдийн зөрүү (A-1). Эхний баганууд өмнөхтэй ижил.
create or replace view v_milestone_scores as
select p.id   as project_id,
       m.id   as milestone_id,
       m.code,
       m.name,
       m.sort_order,
       m.max_score,
       case when m.code = 'review' then rv.points else ev.points end as points,
       (case when m.code = 'review' then rv.n else ev.n end)::int as evaluator_count,
       milestone_quorum(m.code, m.quorum) as quorum,
       case when (case when m.code = 'review' then rv.n else ev.n end) = 0 then 'none'
            when (case when m.code = 'review' then rv.n else ev.n end) < milestone_quorum(m.code, m.quorum) then 'partial'
            else 'ok' end as status,
       case when m.code = 'review' then null else ev.spread end as spread
  from projects p
  join milestones m on m.academic_year_id = p.academic_year_id
  left join lateral (
    select round(avg(et.total / et.max_total) * m.max_score, 2) as points,
           count(*) as n,
           max(et.total / et.max_total) - min(et.total / et.max_total) as spread
      from v_evaluator_totals et
     where et.project_id = p.id and et.milestone_id = m.id
  ) ev on true
  left join lateral (
    select max(round(r.score_percent / 100 * m.max_score, 2)) as points, count(*) as n
      from reviews r
     where r.project_id = p.id and r.status = 'submitted'
  ) rv on true;

-- Нийт: зөвхөн квор хангасан үе шат; дутуу/үнэлгээгүйг missing_count-д тоолно
create or replace view v_project_totals as
select project_id,
       coalesce(sum(points) filter (where status = 'ok'), 0)::numeric(6, 2) as total_points,
       sum(max_score)::numeric(6, 2)                                       as max_points,
       count(*) filter (where status <> 'ok')::int                         as missing_count
  from v_milestone_scores
 group by project_id;

-- Оюутан тус бүрийн эцсийн дүн (A-3): G = round_half_up(T + Δ), L = шатлал[G]; бүх үе шат бүрэн үед л
create view v_student_grades as
select pm.student_id,
       p.id                 as project_id,
       p.academic_year_id,
       pt.total_points,
       pt.missing_count,
       coalesce(ga.delta, 0) as delta,
       ga.reason            as delta_reason,
       case when p.pre_defense_result = 'failed' then null
            when pt.missing_count = 0 then round(pt.total_points + coalesce(ga.delta, 0))::int end as final_score,
       case when p.pre_defense_result = 'failed' then null
            when pt.missing_count = 0 then letter_for(round(pt.total_points + coalesce(ga.delta, 0)), y.letter_scale) end as letter,
       p.pre_defense_result = 'failed' as postponed
  from project_members pm
  join projects p        on p.id = pm.project_id and p.status = 'approved'
  join academic_years y  on y.id = p.academic_year_id
  left join v_project_totals pt  on pt.project_id = p.id
  left join grade_adjustments ga on ga.project_id = p.id and ga.student_id = pm.student_id;

-- 8a. Урьдчилсан хамгаалалтын системийн санал (A-4) — шийдвэртэй хамт аудитад хадгалагдана (AC-14)
alter table projects add column pre_defense_suggestion text;
alter table projects add constraint projects_pre_suggestion_chk check (pre_defense_suggestion is null or pre_defense_suggestion in ('passed', 'failed'));

-- 8. Хуулбарлалтын шалгалт (Turnitin)
alter table projects add column plagiarism_checked_at timestamptz;
alter table projects add column plagiarism_checked_by bigint references users (id);
alter table projects add column similarity_pct        numeric(5, 2);
alter table projects add constraint projects_similarity_chk check (similarity_pct is null or similarity_pct between 0 and 100);

-- 9. Нэвтрэх оролдлогын түгжээ (сервер дахин эхэлсэн ч хадгалагдана)
create table login_attempts (
  email           text primary key,
  failures        smallint    not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until    timestamptz
);

-- 10. Нууц үг сэргээх (зөвхөн токены хэшийг хадгална)
create table password_resets (
  token_hash text primary key,
  user_id    bigint      not null references users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index password_resets_user_idx on password_resets (user_id);
