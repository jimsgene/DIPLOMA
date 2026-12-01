-- =====================================================================
-- Migration 005 — Сэдвийн харагдах хүрээ, Excel-ээс оруулсан сонголт
--   staff_only       — зөвхөн багш, тэнхимийн эрхлэгч, нарийн бичиг харна (оюутан, шүүмжлэгч харахгүй)
--   selected_students — Excel-д бичигдсэн сонгосон оюутны нэр (оюутны бүртгэлтэй холбогдох хүртэл)
--   note             — Excel-ийн «Тайлбар» багана
-- =====================================================================
alter table topics add column staff_only        boolean not null default false;
alter table topics add column selected_students text    not null default '';
alter table topics add column note              text    not null default '';
create index topics_staff_only_idx on topics (academic_year_id) where staff_only;
