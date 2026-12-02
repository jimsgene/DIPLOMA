-- =====================================================================
-- Migration 009 — Microsoft 365 нэвтрэлт ба имэйл мэдэгдэл
--   * users.ms_oid: Microsoft Entra-ийн хэрэглэгчийн тогтмол ID (имэйл солигдсон ч таних)
--   * auth_states: нэвтрэлтийн state + PKCE verifier (10 минут), олон сервер дээр ч ажиллахаар өгөгдлийн санд
--   * auth_handoffs: Microsoft-оос буцсаны дараа токен авах нэг удаагийн код (60 секунд)
--   * email_outbox: имэйлийн дараалал (дахин оролдлоготой); мэдэгдэл үүсэхэд энд нэмэгдэнэ
-- =====================================================================
alter table users add column ms_oid text;
create unique index users_ms_oid_uk on users (ms_oid) where ms_oid is not null;

create table auth_states (
  state      text primary key,
  verifier   text        not null,
  created_at timestamptz not null default now()
);

create table auth_handoffs (
  code       text primary key,
  user_id    bigint      not null references users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table email_outbox (
  id         bigint generated always as identity primary key,
  user_id    bigint      references users (id) on delete set null,
  to_email   text        not null,
  kind       text        not null,
  subject    text        not null,
  body_html  text        not null,
  status     text        not null default 'pending',
  attempts   smallint    not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  constraint email_outbox_status_chk check (status in ('pending', 'sent', 'failed', 'skipped'))
);
create index email_outbox_pending_idx on email_outbox (created_at) where status = 'pending';
