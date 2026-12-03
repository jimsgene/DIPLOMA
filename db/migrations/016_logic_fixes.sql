-- =====================================================================
-- Migration 016 — Логикийн засвар
--   1. Шүүмж оноогүй (score_percent NULL) бол тэр үе шат «үнэлэгдсэн» гэж тооцогдохгүй
--      (өмнө нь оноогүй шүүмж нийт дүнгээс хасагдаж, эцсийн дүн дутуу оноогоор гарч болж байсан)
--   2. Нарийн бичиг дүнг тулгасны дараа үнэлгээ, шүүмж өөрчлөгдвөл тулгалт хүчингүй болж «open» руу буцна
--      (эрхлэгч тулгаагүй тоог батлахаас сэргийлнэ). Эрхлэгчийн Δ тохируулга тулгалтыг хүчингүй болгохгүй.
-- =====================================================================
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
       case when (case when m.code = 'review' then rv.n else ev.n end) = 0
              or (case when m.code = 'review' then rv.points else ev.points end) is null then 'none'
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
     where r.project_id = p.id and r.status = 'submitted' and r.score_percent is not null
  ) rv on true;

create or replace function trg_grades_lock() returns trigger language plpgsql as $$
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
    if tg_table_name <> 'grade_adjustments' then
      update academic_years y
         set grades_status = 'open', grades_checked_at = null, grades_checked_by = null
        from projects p
       where p.id = v_project and y.id = p.academic_year_id and y.grades_status = 'checked';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;
