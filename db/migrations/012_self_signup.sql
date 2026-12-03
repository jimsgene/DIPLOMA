-- Оюутны өөрийн бүртгэл ба анхны нэвтрэлтийн өөрийн үнэлгээ (self-assessment).
-- Шаардлагын суурь: «Дипломын төсөл бичиж, хамгаалах удирдамж» (МСМ, 2020), 1-р хэсэг:
--   минимум 116 кредит, ҮГД 2.0 ба түүнээс дээш, Нэгдсэн (улсын) шалгалт 75-аас дээш оноо.
-- Хариулт нь оюутныг системээс хаахгүй: шаардлага хангаагүй зүйлийг flags-д тэмдэглэж нарийн бичигт харуулна.

alter table users add column self_registered boolean not null default false;

-- Холбоос (өмнөх) хичээлийн жагсаалт: МСМ-ийн тэнхимийн хичээлүүдээс (online.ufe.edu.mn),
-- дипломын шалгуурт (шинжилгээ, зохиомж, өгөгдлийн сан, UX, төслийн менежмент) шууд хамаарах нь.
-- Нарийн бичиг төгсөлт бүрт тохиргооноос засна.
alter table academic_years add column prerequisite_courses text[] not null default array[
  'ISM221 Мэдээллийн системийн үндэс',
  'DBM121 Өгөгдлийн сангийн үндэс',
  'DBM221 Өгөгдлийн сангийн удирдлага',
  'ISA331 Системийн шинжилгээ ба зохиомж',
  'ISA333 Системийн объект хандлагат зохиомж',
  'CGR220 Хэрэглэгчийн туршлагын дизайны үндэс',
  'ISA334 Мэдээллийн системийн төслийн менежмент',
  'ISP324 Мэдээллийн системийн төсөл',
  'ISPI332 Мэргэжлийн дадлага'
]::text[];

create table self_assessments (
  id               bigint generated always as identity primary key,
  academic_year_id bigint        not null references academic_years (id),
  student_id       bigint        not null references users (id) on delete cascade,
  gpa              numeric(3, 2) not null,
  credits          smallint      not null,
  exam_score       smallint,                          -- null: Нэгдсэн шалгалтаа хараахан өгөөгүй
  courses_taken    text[]        not null default '{}',
  courses_missing  text[]        not null default '{}',
  flags            text[]        not null default '{}', -- gpa | credits | exam | courses
  created_at       timestamptz   not null default now(),
  updated_at       timestamptz   not null default now(),
  constraint self_assessments_uk          unique (academic_year_id, student_id),
  constraint self_assessments_gpa_chk     check (gpa between 0 and 4),
  constraint self_assessments_credits_chk check (credits between 0 and 400),
  constraint self_assessments_exam_chk    check (exam_score is null or exam_score between 0 and 100)
);
create trigger self_assessments_updated_at before update on self_assessments for each row execute function set_updated_at();
create trigger self_assessments_audit after insert or update or delete on self_assessments for each row execute function trg_audit();
