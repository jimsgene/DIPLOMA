-- =====================================================================
-- Migration 014 — Үзлэгийн оноо: үнэлсэн комиссын гишүүдийн дундаж шууд тоологдоно
--   Өмнө нь квороос цөөн үнэлгээтэй үе шатыг «Дутуу» (partial) гэж нийт дүнгээс хасдаг байсан.
--   Одоо нэг ч үнэлгээ ирсэн бол тэдгээрийн дундаж нь оноо болж, нийт ба эцсийн дүнд орно.
--   quorum багана мэдээллийн зорилгоор үлдэнэ.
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
       case when (case when m.code = 'review' then rv.n else ev.n end) = 0 then 'none'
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
