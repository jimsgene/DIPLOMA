-- =====================================================================
-- Migration 003 — Үндсэн суваг (Teams channel / Facebook group-ийн оронд)
--   * Зөвхөн багш, тэнхим пост оруулна: мэдэгдэл эсвэл үзлэгт холбосон даалгавар
--   * Пост бүрт хавсралт файл, сэтгэгдэл (оюутан ч бичнэ), «таалагдлаа» тэмдэг
--   * Даалгаврын постон дээрх оюутны файл нь submissions хүснэгтэд орж AI-аар шалгагдана
-- =====================================================================

create table posts (
  id               bigint generated always as identity primary key,
  academic_year_id bigint      not null references academic_years (id),
  author_id        bigint      not null references users (id),
  kind             text        not null default 'announcement',
  title            text        not null,
  body             text        not null default '',
  milestone_id     bigint      references milestones (id) on delete set null,
  pinned           boolean     not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint posts_kind_chk       check (kind in ('announcement', 'assignment')),
  constraint posts_title_chk      check (length(btrim(title)) between 2 and 200),
  constraint posts_body_chk       check (length(body) <= 10000),
  constraint posts_assignment_chk check (kind <> 'assignment' or milestone_id is not null)
);
create index posts_year_idx on posts (academic_year_id, pinned desc, created_at desc);
create trigger posts_updated_at before update on posts for each row execute function set_updated_at();

create function trg_posts_guard() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from users where id = new.author_id and role in ('advisor', 'head', 'secretary') and is_active) then
    raise exception 'Зөвхөн багш, тэнхим пост оруулна' using errcode = '42501';
  end if;
  if new.milestone_id is not null and not exists (
    select 1 from milestones where id = new.milestone_id and academic_year_id = new.academic_year_id and code <> 'review') then
    raise exception 'Даалгаврыг энэ улирлын үзлэгт холбоно' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger posts_guard before insert or update on posts for each row execute function trg_posts_guard();

create table post_attachments (
  id          bigint generated always as identity primary key,
  post_id     bigint      not null references posts (id) on delete cascade,
  file_name   text        not null,
  storage_key text        not null unique,
  mime_type   text        not null,
  size_bytes  integer     not null,
  created_at  timestamptz not null default now(),
  constraint post_attachments_size_chk check (size_bytes > 0 and size_bytes <= 20971520)
);
create index post_attachments_post_idx on post_attachments (post_id);

create table post_comments (
  id         bigint generated always as identity primary key,
  post_id    bigint      not null references posts (id) on delete cascade,
  author_id  bigint      not null references users (id),
  body       text        not null,
  created_at timestamptz not null default now(),
  constraint post_comments_body_chk check (length(btrim(body)) between 1 and 4000)
);
create index post_comments_post_idx on post_comments (post_id, created_at);

create table post_reactions (
  post_id    bigint      not null references posts (id) on delete cascade,
  user_id    bigint      not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create trigger posts_audit after insert or update or delete on posts for each row execute function trg_audit();
