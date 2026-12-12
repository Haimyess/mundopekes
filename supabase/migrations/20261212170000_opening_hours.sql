begin;

create table if not exists public.calendar_days (
  date date not null,
  kind text not null check (kind in ('chag', 'erev_chag', 'chol_hamoed', 'school_vacation')),
  label_i18n jsonb not null default '{}'::jsonb check (jsonb_typeof(label_i18n) = 'object'),
  created_at timestamptz not null default now(),
  primary key (date, kind)
);

comment on table public.calendar_days is
  'Per-day Israeli calendar types (holiday, holiday eve, Chol HaMoed, school vacation) used to resolve opening_hours. Asia/Jerusalem local dates. Unlike occasions, one row per day and kind.';

alter table public.calendar_days enable row level security;

drop policy if exists "calendar_days: select público" on public.calendar_days;
create policy "calendar_days: select público"
  on public.calendar_days for select
  to anon, authenticated
  using (true);

drop policy if exists "calendar_days: insert admin" on public.calendar_days;
create policy "calendar_days: insert admin"
  on public.calendar_days for insert
  to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "calendar_days: update admin" on public.calendar_days;
create policy "calendar_days: update admin"
  on public.calendar_days for update
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "calendar_days: delete admin" on public.calendar_days;
create policy "calendar_days: delete admin"
  on public.calendar_days for delete
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

alter table public.activities
  add column if not exists opening_hours jsonb not null default '{"version":1,"mode":"unknown","seasons":[],"dayTypes":{},"exceptions":[],"notesI18n":{},"verifiedAt":null,"sourceUrl":null}'::jsonb;

alter table public.suggestions
  add column if not exists opening_hours jsonb not null default '{"version":1,"mode":"unknown","seasons":[],"dayTypes":{},"exceptions":[],"notesI18n":{},"verifiedAt":null,"sourceUrl":null}'::jsonb;

comment on column public.activities.opening_hours is
  'Structured opening hours validated by openingHoursSchema (@mundopekes/schemas). Source of truth over metadata.schedule_structured and the deprecated open_weekends column.';

alter table public.activities drop constraint if exists activities_opening_hours_shape;
alter table public.activities add constraint activities_opening_hours_shape check (
  jsonb_typeof(opening_hours) = 'object'
  and opening_hours ->> 'mode' in ('regular', 'by_appointment', 'temporarily_closed', 'unknown')
);

alter table public.suggestions drop constraint if exists suggestions_opening_hours_shape;
alter table public.suggestions add constraint suggestions_opening_hours_shape check (
  jsonb_typeof(opening_hours) = 'object'
  and opening_hours ->> 'mode' in ('regular', 'by_appointment', 'temporarily_closed', 'unknown')
);

create or replace function pg_temp.legacy_day_slots(p_day jsonb)
returns jsonb
language sql
immutable
as $$
  select case
    when coalesce((p_day ->> 'open')::boolean, false)
      and p_day ->> 'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and p_day ->> 'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and p_day ->> 'start' <> p_day ->> 'end'
    then jsonb_build_array(jsonb_build_object('open', p_day ->> 'start', 'close', p_day ->> 'end', 'audience', 'public'))
    else '[]'::jsonb
  end
$$;

create or replace function pg_temp.legacy_to_opening_hours(p_legacy jsonb)
returns jsonb
language sql
immutable
as $$
  with weekly as (
    select jsonb_build_object(
      'sun', pg_temp.legacy_day_slots(p_legacy -> 'sunday'),
      'mon', pg_temp.legacy_day_slots(p_legacy -> 'monday'),
      'tue', pg_temp.legacy_day_slots(p_legacy -> 'tuesday'),
      'wed', pg_temp.legacy_day_slots(p_legacy -> 'wednesday'),
      'thu', pg_temp.legacy_day_slots(p_legacy -> 'thursday'),
      'fri', pg_temp.legacy_day_slots(p_legacy -> 'friday'),
      'sat', pg_temp.legacy_day_slots(p_legacy -> 'saturday')
    ) as value
  )
  select case
    when exists (select 1 from weekly, jsonb_each(weekly.value) as day where jsonb_array_length(day.value) > 0)
    then jsonb_build_object(
      'version', 1,
      'mode', 'regular',
      'seasons', jsonb_build_array(jsonb_build_object('from', '01-01', 'to', '12-31', 'weekly', (select value from weekly))),
      'dayTypes', '{}'::jsonb,
      'exceptions', '[]'::jsonb,
      'notesI18n', '{}'::jsonb,
      'verifiedAt', null,
      'sourceUrl', null
    )
    else null
  end
$$;

update public.activities
set opening_hours = pg_temp.legacy_to_opening_hours(metadata -> 'schedule_structured')
where jsonb_typeof(metadata -> 'schedule_structured') = 'object'
  and not coalesce((metadata ->> 'hours_unknown')::boolean, false)
  and opening_hours ->> 'mode' = 'unknown'
  and pg_temp.legacy_to_opening_hours(metadata -> 'schedule_structured') is not null;

update public.suggestions
set opening_hours = pg_temp.legacy_to_opening_hours(metadata -> 'schedule_structured')
where jsonb_typeof(metadata -> 'schedule_structured') = 'object'
  and not coalesce((metadata ->> 'hours_unknown')::boolean, false)
  and opening_hours ->> 'mode' = 'unknown'
  and pg_temp.legacy_to_opening_hours(metadata -> 'schedule_structured') is not null;

insert into public.calendar_days (date, kind, label_i18n) values
  ('2026-12-06', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-07', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-08', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-09', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-10', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-11', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2026-12-12', 'school_vacation', '{"es":"Janucá","en":"Hanukkah","he":"חנוכה","ru":"Ханука"}'),
  ('2027-03-23', 'school_vacation', '{"es":"Purim","en":"Purim","he":"פורים","ru":"Пурим"}'),
  ('2027-03-24', 'school_vacation', '{"es":"Shushan Purim","en":"Shushan Purim","he":"שושן פורים","ru":"Шушан Пурим"}'),
  ('2027-04-13', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-14', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-15', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-16', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-17', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-18', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-19', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-20', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-21', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-21', 'erev_chag', '{"es":"Víspera de Pésaj","en":"Passover Eve","he":"ערב פסח","ru":"Канун Песаха"}'),
  ('2027-04-22', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-22', 'chag', '{"es":"Pésaj","en":"Passover","he":"פסח","ru":"Песах"}'),
  ('2027-04-23', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-23', 'chol_hamoed', '{"es":"Jol HaMoed Pésaj","en":"Chol HaMoed Passover","he":"חול המועד פסח","ru":"Холь а-моэд Песах"}'),
  ('2027-04-24', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-24', 'chol_hamoed', '{"es":"Jol HaMoed Pésaj","en":"Chol HaMoed Passover","he":"חול המועד פסח","ru":"Холь а-моэд Песах"}'),
  ('2027-04-25', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-25', 'chol_hamoed', '{"es":"Jol HaMoed Pésaj","en":"Chol HaMoed Passover","he":"חול המועד פסח","ru":"Холь а-моэд Песах"}'),
  ('2027-04-26', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-26', 'chol_hamoed', '{"es":"Jol HaMoed Pésaj","en":"Chol HaMoed Passover","he":"חול המועד פסח","ru":"Холь а-моэд Песах"}'),
  ('2027-04-27', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-27', 'chol_hamoed', '{"es":"Jol HaMoed Pésaj","en":"Chol HaMoed Passover","he":"חול המועד פסח","ru":"Холь а-моэд Песах"}'),
  ('2027-04-27', 'erev_chag', '{"es":"Víspera del 7.º día de Pésaj","en":"Eve of 7th day of Passover","he":"ערב שביעי של פסח","ru":"Канун седьмого дня Песаха"}'),
  ('2027-04-28', 'school_vacation', '{"es":"Vacaciones de Pésaj","en":"Passover break","he":"חופשת פסח","ru":"Каникулы Песах"}'),
  ('2027-04-28', 'chag', '{"es":"7.º día de Pésaj","en":"7th day of Passover","he":"שביעי של פסח","ru":"Седьмой день Песаха"}'),
  ('2027-05-12', 'school_vacation', '{"es":"Día de la Independencia","en":"Independence Day","he":"יום העצמאות","ru":"День независимости"}'),
  ('2027-06-10', 'school_vacation', '{"es":"Vacaciones de Shavuot","en":"Shavuot break","he":"חופשת שבועות","ru":"Каникулы Шавуот"}'),
  ('2027-06-10', 'erev_chag', '{"es":"Víspera de Shavuot","en":"Shavuot Eve","he":"ערב שבועות","ru":"Канун Шавуота"}'),
  ('2027-06-11', 'school_vacation', '{"es":"Vacaciones de Shavuot","en":"Shavuot break","he":"חופשת שבועות","ru":"Каникулы Шавуот"}'),
  ('2027-06-11', 'chag', '{"es":"Shavuot","en":"Shavuot","he":"שבועות","ru":"Шавуот"}')
on conflict (date, kind) do update set label_i18n = excluded.label_i18n;

commit;
