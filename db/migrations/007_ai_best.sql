-- =====================================================================
-- Migration 007 — Илгээмж бүрийн «хамгийн сайн» AI шалгалт
-- Гүнзгий (Claude) шалгалт амжилттай бол түүнийг, үгүй бол скриптийн (хурдан) шалгалтыг харуулна.
-- =====================================================================
create view v_ai_best as
select distinct on (submission_id)
       submission_id, id, kind, status, engine, model, overall_percent, summary, items, error, completed_at
  from ai_checks
 order by submission_id, (kind = 'deep' and status = 'done') desc, (kind = 'quick') desc;
