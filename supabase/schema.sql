-- Townland: database setup for recording games (see BACKEND.md).
--
-- Run the whole file in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- It is safe to run again: it creates what is missing and replaces the functions.
--
-- What the browser can do afterwards, signed in anonymously:
--   submit_play(day, guesses, final)   save its own finished game; scores are worked out here
--   day_answers(day)                   how many players gave each final answer, once it has played that day
--   select from plays                  read back its own rows only
-- It cannot read places or final_answers (they hold the answers), or anyone else's plays.

create extension if not exists postgis with schema extensions;

-- ---- Content: a copy of days.json and counties.json, written by `npm run sync` ----------
create table if not exists public.counties (
  name text primary key,                                  -- as in counties.json ("Derry/Londonderry")
  geom extensions.geometry(MultiPolygon, 4326) not null
);

create table if not exists public.places (
  day    date     not null,
  round  smallint not null check (round between 1 and 5),
  name   text     not null,
  kind   text,
  county text     not null references public.counties (name),
  la     double precision not null,
  lo     double precision not null,
  r      double precision,                                 -- full-marks radius in km, when not the usual 5
  primary key (day, round)
);

create table if not exists public.final_answers (
  day    date     not null,
  answer text     not null,                                -- one accepted spelling, lower case, no accents
  label  text     not null,                                -- what the game shows for it
  points smallint not null,                                -- the estimate in days.json, until real counts take over
  primary key (day, answer)
);

-- ---- Plays: one finished game per player per day -------------------------------------
create table if not exists public.plays (
  user_id      uuid        not null references auth.users (id) on delete cascade,
  day          date        not null,
  guesses      jsonb       not null,                       -- [{lo, la, hint, km, score, right_county}] in round order; lo2, la2, km2 too after a second guess
  scores       smallint[]  not null,
  final_answer text,
  final_label  text,
  final_score  smallint    not null default 0,
  total        smallint    not null,
  late         boolean     not null default false,         -- played after the day was over (a catch-up game)
  created_at   timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists plays_day on public.plays (day);

alter table public.counties      enable row level security;
alter table public.places        enable row level security;
alter table public.final_answers enable row level security;
alter table public.plays         enable row level security;

-- A player reads only their own games. Nobody inserts or updates directly: submit_play does it.
drop policy if exists "read own plays" on public.plays;
create policy "read own plays" on public.plays for select to authenticated using (user_id = (select auth.uid()));

grant usage on schema public to anon, authenticated, service_role;
revoke all on public.counties, public.places, public.final_answers, public.plays from anon, authenticated;
grant select on public.plays to authenticated;
grant all on public.counties, public.places, public.final_answers, public.plays to service_role;

-- ---- submit_play: score a finished game and save it ------------------------------------
-- The same rules as the page (index.html): e = exp(-max(0, km - r)/35), with r = 5 km unless
-- the place sets its own; 100*e by distance, or 50 + 50*e inside the right county; a hint
-- halves it. Rounds 4 and 5 take a second guess (lo2, la2) when the first scores under 75: it
-- scores three-quarters of its worth and the better of the two counts (TWO_FROM, RETRY_UNDER and
-- SECOND in the page). The first game a player sends for a day is the one that counts.
create or replace function public.submit_play(p_day date, p_guesses jsonb, p_final text default null)
returns public.plays
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_user   uuid := auth.uid();
  v_today  date := (now() at time zone 'Europe/Dublin')::date;
  v_row    public.plays;
  v_place  public.places;
  v_g      jsonb;
  v_lo     double precision;
  v_la     double precision;
  v_hint   boolean;
  v_km     double precision;
  v_e      double precision;
  v_right  boolean;
  v_s      integer;
  v_lo2    double precision;
  v_la2    double precision;
  v_km2    double precision;
  v_right2 boolean;
  v_s2     integer;
  v_one    jsonb;
  v_scores smallint[] := '{}';
  v_out    jsonb := '[]'::jsonb;
  v_final  text := nullif(left(lower(btrim(coalesce(p_final, ''))), 60), '');
  v_label  text;
  v_fs     integer := 0;
begin
  if v_user is null then raise exception 'not signed in'; end if;

  select * into v_row from public.plays where user_id = v_user and day = p_day;
  if found then return v_row; end if;

  if p_day > v_today + 1 then raise exception 'that day has not started'; end if;
  if jsonb_typeof(p_guesses) is distinct from 'array' or jsonb_array_length(p_guesses) <> 5 then raise exception 'five guesses are needed'; end if;
  if (select count(*) from public.places where day = p_day) <> 5 then raise exception 'no game is stored for that day'; end if;

  for v_place in select * from public.places where day = p_day order by round loop
    v_g    := p_guesses -> (v_place.round - 1);
    v_lo   := (v_g ->> 'lo')::double precision;
    v_la   := (v_g ->> 'la')::double precision;
    v_hint := coalesce((v_g ->> 'hint')::boolean, false);
    if v_lo is null or v_la is null or v_lo not between -180 and 180 or v_la not between -90 and 90 then raise exception 'guess % is not a point on the map', v_place.round; end if;

    v_km := 12742 * asin(least(1, sqrt(
      power(sin(radians(v_place.la - v_la) / 2), 2) +
      cos(radians(v_la)) * cos(radians(v_place.la)) * power(sin(radians(v_place.lo - v_lo) / 2), 2))));
    v_e := exp(-greatest(0, v_km - coalesce(v_place.r, 5)) / 35);
    v_right := exists (
      select 1 from public.counties c
      where c.name = v_place.county and st_contains(c.geom, st_setsrid(st_makepoint(v_lo, v_la), 4326)));
    v_s := round((case when v_right then 50 + 50 * v_e else 100 * v_e end)::numeric);
    v_one := jsonb_build_object('lo', v_lo, 'la', v_la, 'hint', v_hint, 'km', round(v_km::numeric, 1));

    -- The second guess, where the page would have offered one.
    v_lo2 := (v_g ->> 'lo2')::double precision;
    v_la2 := (v_g ->> 'la2')::double precision;
    if v_place.round >= 4 and v_s < 75 and v_lo2 is not null and v_la2 is not null then
      if v_lo2 not between -180 and 180 or v_la2 not between -90 and 90 then raise exception 'guess % is not a point on the map', v_place.round; end if;
      v_km2 := 12742 * asin(least(1, sqrt(
        power(sin(radians(v_place.la - v_la2) / 2), 2) +
        cos(radians(v_la2)) * cos(radians(v_place.la)) * power(sin(radians(v_place.lo - v_lo2) / 2), 2))));
      v_e := exp(-greatest(0, v_km2 - coalesce(v_place.r, 5)) / 35);
      v_right2 := exists (
        select 1 from public.counties c
        where c.name = v_place.county and st_contains(c.geom, st_setsrid(st_makepoint(v_lo2, v_la2), 4326)));
      v_s2 := round((0.75 * (case when v_right2 then 50 + 50 * v_e else 100 * v_e end))::numeric);
      if v_s2 >= v_s then v_s := v_s2; v_right := v_right2; end if;
      v_one := v_one || jsonb_build_object('lo2', v_lo2, 'la2', v_la2, 'km2', round(v_km2::numeric, 1));
    end if;
    if v_hint then v_s := round(v_s::numeric / 2); end if;

    v_scores := v_scores || v_s::smallint;
    v_out := v_out || (v_one || jsonb_build_object('score', v_s, 'right_county', v_right));
  end loop;

  if v_final is not null then
    select label, points into v_label, v_fs from public.final_answers where day = p_day and answer = v_final;
    v_fs := coalesce(v_fs, 0);
  end if;

  insert into public.plays (user_id, day, guesses, scores, final_answer, final_label, final_score, total, late)
  values (v_user, p_day, v_out, v_scores, v_final, v_label, v_fs,
          (select sum(s) from unnest(v_scores) s) + v_fs, p_day < v_today - 1)
  on conflict (user_id, day) do nothing;

  select * into v_row from public.plays where user_id = v_user and day = p_day;
  return v_row;
end $$;

-- ---- day_answers: how common each final answer was -------------------------------------
-- Only for a player who has finished that day, so it can't be used to look answers up first.
create or replace function public.day_answers(p_day date)
returns table (label text, players bigint)
language sql stable security definer set search_path = public
as $$
  select coalesce(p.final_label, '(something else)'), count(*)
  from public.plays p
  where p.day = p_day and not p.late
    and exists (select 1 from public.plays mine where mine.user_id = auth.uid() and mine.day = p_day)
  group by 1 order by 2 desc
$$;

-- ---- admin_sync: load the content. Called by `npm run sync` with the secret key only ----
create or replace function public.admin_sync(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if p ? 'counties' then
    insert into public.counties (name, geom)
    select c ->> 'name', st_multi(st_setsrid(st_geomfromgeojson((c -> 'geometry')::text), 4326))
    from jsonb_array_elements(p -> 'counties') c
    on conflict (name) do update set geom = excluded.geom;
  end if;
  if p ? 'places' then
    delete from public.places where day in (select distinct (x ->> 'day')::date from jsonb_array_elements(p -> 'places') x);
    insert into public.places (day, round, name, kind, county, la, lo, r)
    select (x ->> 'day')::date, (x ->> 'round')::smallint, x ->> 'name', x ->> 'kind', x ->> 'county',
           (x ->> 'la')::double precision, (x ->> 'lo')::double precision, (x ->> 'r')::double precision
    from jsonb_array_elements(p -> 'places') x;
  end if;
  if p ? 'final_answers' then
    delete from public.final_answers where day in (select distinct (x ->> 'day')::date from jsonb_array_elements(p -> 'final_answers') x);
    insert into public.final_answers (day, answer, label, points)
    select (x ->> 'day')::date, x ->> 'answer', x ->> 'label', (x ->> 'points')::smallint
    from jsonb_array_elements(p -> 'final_answers') x
    on conflict (day, answer) do nothing;
  end if;
  return jsonb_build_object(
    'counties', (select count(*) from public.counties),
    'days', (select count(distinct day) from public.places),
    'places', (select count(*) from public.places),
    'final_answers', (select count(*) from public.final_answers));
end $$;

revoke execute on function public.submit_play(date, jsonb, text) from public, anon;
revoke execute on function public.day_answers(date)              from public, anon;
revoke execute on function public.admin_sync(jsonb)              from public, anon, authenticated;
grant  execute on function public.submit_play(date, jsonb, text) to authenticated;
grant  execute on function public.day_answers(date)              to authenticated;
grant  execute on function public.admin_sync(jsonb)              to service_role;
