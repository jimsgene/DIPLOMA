-- =====================================================================
-- Migration 015 — Байгууллагад илгээх сэдвийн сангийн нийтийн холбоос
--   Тэнхим холбоос үүсгэж байгууллагууд руу илгээнэ. Байгууллага нэвтрэлтгүйгээр
--   нээлттэй сэдвүүдийг харж, шинэ сэдэв санал болгоно. Санал «Хэлэлцүүлэгт» (proposed) орно.
-- =====================================================================
create table org_links (
  token            text primary key,
  academic_year_id bigint      not null references academic_years (id),
  created_by       bigint      not null references users (id),
  created_at       timestamptz not null default now(),
  revoked_at       timestamptz
);
create unique index org_links_one_active on org_links (academic_year_id) where revoked_at is null;

-- Байгууллагаас ирсэн саналын холбоо барих мэдээлэл (зөвхөн багш нар харна)
alter table topics add column org_contact text not null default '';
alter table topics add column org_link    text references org_links (token);
