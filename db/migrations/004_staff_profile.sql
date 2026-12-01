-- =====================================================================
-- Migration 004 — Багшийн профайл (тэнхимийн багш нарын лавлах, удирдагч сонгоход)
-- Хувийн мэдээллийг өгөгдлийн санд л хадгална; repo, seed-д оруулахгүй (server/src/db/import-teachers.ts).
-- =====================================================================
alter table users add column degree    text;
alter table users add column office    text;
alter table users add column bio       text;
alter table users add column research  text[] not null default '{}';
alter table users add column courses   text[] not null default '{}';
alter table users add column photo_key text;
