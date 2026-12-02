-- =====================================================================
-- Migration 008 — Гүнзгий AI шалгалтын хүсэлтийн бүртгэл (оюутны хязгаар, зардлын хяналт)
-- Зөвхөн амжилттай дууссан (эсвэл кэшээс авсан) гүнзгий шалгалт тоологдоно; тохиргоо дутуугаас унасан нь тоологдохгүй.
-- =====================================================================
create table ai_requests (
  id            bigint generated always as identity primary key,
  submission_id bigint      not null references submissions (id) on delete cascade,
  kind          text        not null,
  requested_by  bigint      references users (id) on delete set null,
  cached        boolean     not null default false,
  created_at    timestamptz not null default now(),
  constraint ai_requests_kind_chk check (kind in ('quick', 'deep'))
);
create index ai_requests_submission_idx on ai_requests (submission_id);
