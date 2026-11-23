-- Area-level minimum photo count, plus a per-job snapshot of both that
-- minimum and each standard's photo-required flag onto cleaning_standards
-- -- the same snapshot pattern already used there for title/description/
-- area, so a later change to an area template or the catalog doesn't
-- reshape a job's checklist that's already in progress.
alter table public.area_templates
  add column min_photo_count integer not null default 2
    check (min_photo_count >= 0);

alter table public.cleaning_standards
  add column photo_required boolean not null default true,
  add column min_photo_count integer not null default 0
    check (min_photo_count >= 0),
  add column completed_without_photo boolean not null default false;

-- New standards now default to NOT requiring a photo; existing rows'
-- explicit values are untouched by this default change.
alter table public.standards_catalog
  alter column photo_required set default false;
