-- =====================================================================
-- Migration 013 — Microsoft 365-аар нэвтрэхэд Outlook руу илгээх нэг удаагийн код (OTP)
--   * login_otps: 6 оронтой кодын hash (10 минут, 5 оролдлого). Кодыг өөрийг нь хадгалахгүй.
-- =====================================================================
create table login_otps (
  challenge  text primary key,
  user_id    bigint      not null references users (id) on delete cascade,
  code_hash  text        not null,
  attempts   smallint    not null default 0,
  created_at timestamptz not null default now()
);
create index login_otps_user_idx on login_otps (user_id);
