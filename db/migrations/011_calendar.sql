-- Хуанли: үзлэгийн хугацаа, хуваарь, шүүмж, төлөвлөгөө зэрэг огноотой ажлууд API-аас автоматаар гарна.
-- Энэ хүснэгтэд зөвхөн хэрэглэгчийн өөрөө нэмсэн үйл явдлыг (Moodle-ийн «New event» шиг) хадгална.
--   personal — зөвхөн өөрт нь харагдана (хэн ч нэмж болно)
--   project  — тухайн төслийн оюутан, удирдагчид харагдана (удирдагч эсвэл эрхлэгч/нарийн бичиг нэмнэ)
--   staff    — бүх багшид харагдана (эрхлэгч/нарийн бичиг нэмнэ)
--   all      — тэнхимийн бүх хэрэглэгчид харагдана (эрхлэгч/нарийн бичиг нэмнэ)
create table calendar_events (
  id          bigint generated always as identity primary key,
  title       text        not null,
  description text        not null default '',
  location    text,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  all_day     boolean     not null default false,
  audience    text        not null default 'personal',
  project_id  bigint      references projects (id) on delete cascade,
  created_by  bigint      not null references users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint calendar_events_title_chk    check (length(btrim(title)) between 2 and 200),
  constraint calendar_events_time_chk     check (ends_at is null or ends_at >= starts_at),
  constraint calendar_events_audience_chk check (audience in ('personal', 'project', 'staff', 'all')),
  constraint calendar_events_project_chk  check ((audience = 'project') = (project_id is not null))
);
create index calendar_events_starts_idx  on calendar_events (starts_at);
create index calendar_events_creator_idx on calendar_events (created_by);
create index calendar_events_project_idx on calendar_events (project_id) where project_id is not null;
create trigger calendar_events_updated_at before update on calendar_events for each row execute function set_updated_at();
create trigger calendar_events_audit after insert or update or delete on calendar_events for each row execute function trg_audit();
